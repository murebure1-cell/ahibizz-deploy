import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  creditsOfPrice,
  isSponsoredDays,
  isSponsoredKind,
  type SponsoredDays,
  type SponsoredKind,
  type SponsoredPrices,
  sponsoredDays,
  sponsoredImageMaxBytes,
  sponsoredKinds,
} from "../../lib/sponsored";
import { AccountAccessError } from "../auth/accounts";
import type { BillingMode } from "../billing/config";
import { publicBusinessWhere } from "../directory/read-service";
import { normalizeRasterImage } from "../media/normalize-image";

/**
 * "Sponzorisano" bought with Ahi krediti (migration 0085): the owner's screen, switching a place
 * on, and the administration's decision on a banner picture. Credits are taken when a place is
 * switched on, in the same transaction as its promotion_order row; a banner waits (pending) for
 * the administration and is shown only once approved. A rejected or otherwise cancelled banner
 * that never stood gets its credits back from the database itself (trigger
 * promotion_credit_return), once.
 */
type Query = Pick<PoolClient, "query">;

/** A refusal the screen explains with a figure: how much is missing, or until when it is full. */
export class SponsoredRefusal extends AccountAccessError {
  constructor(
    status: number,
    code: string,
    readonly detail: { missing?: number; until?: string | null } = {},
  ) {
    super(status, code);
  }
}
function refuse(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** The prices in credits, read from promotion_price; null when a row is missing or not whole. */
export async function readSponsoredPrices(client: {
  query(text: string): Promise<{ rows: unknown[] }>;
}): Promise<SponsoredPrices | null> {
  const rows = (
    await client.query("SELECT kind, duration_days, amount_bam_minor FROM promotion_price")
  ).rows as { kind: string; duration_days: number; amount_bam_minor: number }[];
  const prices = {} as SponsoredPrices;
  for (const kind of sponsoredKinds) {
    prices[kind] = {} as Record<SponsoredDays, number>;
    for (const days of sponsoredDays) {
      const row = rows.find((entry) => entry.kind === kind && entry.duration_days === days);
      const credits = row ? creditsOfPrice(row.amount_bam_minor) : null;
      if (!credits) return null;
      prices[kind][days] = credits;
    }
  }
  return prices;
}

async function balanceOf(client: Query, userId: string, mode: BillingMode): Promise<number> {
  const { rows } = await client.query<{ balance: number }>(
    "SELECT COALESCE(sum(delta),0)::integer AS balance FROM credit_ledger WHERE user_id=$1 AND mode=$2",
    [userId, mode],
  );
  return rows[0]?.balance ?? 0;
}

export type SponsoredBusiness = {
  id: string;
  title: string;
  city: string | null;
  category: string | null;
};
export type SponsoredPlace = {
  kind: SponsoredKind;
  state: "active" | "pending" | "off";
  endsAt: string | null;
  /** The city or the category the place stands in, as the owner reads it. */
  scope: string | null;
};
export type SponsoredState = {
  balance: number;
  /** The founder spends without a balance; the screens show ∞. */
  unlimited?: true;
  businesses: SponsoredBusiness[];
  business: SponsoredBusiness | null;
  prices: SponsoredPrices;
  places: SponsoredPlace[];
  /** The cities a banner can stand in: those of published businesses of the same country. */
  cities: string[];
};

type BusinessRow = SponsoredBusiness & {
  cityKey: string | null;
  categoryId: string;
  countryCode: string | null;
};
const businessColumns = `b.id, b.title, btrim(b.city) AS city, lower(btrim(b.city)) AS "cityKey",
  b.category_id AS "categoryId", b.country_code AS "countryCode",
  (SELECT c.name FROM directory_category c WHERE c.id=b.category_id) AS category`;
const ownBusinessWhere = "b.owner_user_id=$1 AND b.deleted_at IS NULL AND b.status='published'";

// The key is PostgreSQL's lower(btrim(city)), as 0054's trigger and the home compare it.
async function bannerCities(
  client: Query,
  countryCode: string | null,
): Promise<{ name: string; key: string }[]> {
  const { rows } = await client.query<{ name: string; key: string }>(
    `SELECT min(btrim(b.city)) AS name, lower(btrim(b.city)) AS key
       FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id
      WHERE ${publicBusinessWhere} AND btrim(coalesce(b.city,''))<>''
        AND b.country_code IS NOT DISTINCT FROM $1
      GROUP BY lower(btrim(b.city)) ORDER BY count(*) DESC, 1 LIMIT 200`,
    [countryCode],
  );
  return rows;
}

/** What the owner's screen shows for one of the owner's published businesses. */
export async function readSponsoredState(
  client: Query,
  mode: BillingMode,
  userId: string,
  businessId: string | null,
  now: Date,
): Promise<SponsoredState | null> {
  const prices = await readSponsoredPrices(client);
  if (!prices) return null;
  const { rows } = await client.query<BusinessRow>(
    `SELECT ${businessColumns} FROM directory_business b WHERE ${ownBusinessWhere}
      ORDER BY b.published_at DESC NULLS LAST, b.id LIMIT 50`,
    [userId],
  );
  const shown = rows.find((row) => row.id === businessId) ?? rows[0] ?? null;
  const strip = ({ id, title, city, category }: BusinessRow): SponsoredBusiness => ({
    id,
    title,
    city,
    category,
  });
  let places: SponsoredPlace[] = sponsoredKinds.map((kind) => ({
    kind,
    state: "off",
    endsAt: null,
    scope: null,
  }));
  let cities: { name: string; key: string }[] = [];
  if (shown) {
    cities = await bannerCities(client, shown.countryCode);
    const orders = await client.query<{
      kind: SponsoredKind;
      status: "pending" | "active";
      ends_at: Date;
      scope_key: string;
    }>(
      `SELECT DISTINCT ON (kind) kind, status, ends_at, scope_key FROM promotion_order
        WHERE business_id=$1 AND owner_id=$2 AND (status='pending' OR (status='active' AND ends_at>$3))
        ORDER BY kind, created_at DESC`,
      [shown.id, userId, now],
    );
    places = places.map((place) => {
      const order = orders.rows.find((row) => row.kind === place.kind);
      if (!order) return place;
      const scope =
        place.kind === "category"
          ? shown.category
          : place.kind === "nearby"
            ? shown.city
            : place.kind === "banner"
              ? (cities.find((city) => city.key === order.scope_key)?.name ?? order.scope_key)
              : null;
      return {
        kind: place.kind,
        state: order.status,
        endsAt: order.status === "active" ? order.ends_at.toISOString() : null,
        scope,
      };
    });
  }
  return {
    balance: await balanceOf(client, userId, mode),
    businesses: rows.map(strip),
    business: shown ? strip(shown) : null,
    prices,
    places,
    cities: cities.map((city) => city.name),
  };
}

export type SwitchOnInput = {
  requestId: string;
  businessId: string;
  kind: SponsoredKind;
  days: SponsoredDays;
  /** The banner's city; nothing else is chosen by the owner. */
  city: string | null;
  /** The banner's picture as uploaded. */
  image: Uint8Array | null;
};

/** The form the screen sends; anything else is refused before the database is asked. */
export async function switchOnInput(form: FormData): Promise<SwitchOnInput> {
  const allowed = ["requestId", "businessId", "kind", "days", "city", "image"];
  for (const key of form.keys()) if (!allowed.includes(key)) refuse(400, "INVALID_INPUT");
  const text = (key: string) => {
    const values = form.getAll(key);
    if (values.length > 1) refuse(400, "INVALID_INPUT");
    const value = values[0];
    return typeof value === "string" ? value : null;
  };
  const requestId = text("requestId") ?? "";
  const businessId = text("businessId") ?? "";
  const kind = text("kind");
  const days = Number(text("days"));
  if (
    !uuidPattern.test(requestId) ||
    !uuidPattern.test(businessId) ||
    !isSponsoredKind(kind) ||
    !isSponsoredDays(days)
  )
    refuse(400, "INVALID_INPUT");
  const city = text("city")?.trim() ?? "";
  const files = form.getAll("image");
  const file = files[0];
  if (kind === "banner") {
    // Only a city of the list is accepted (bannerCities, in switchOnPlace).
    if (!city || city.length > 100) refuse(400, "INVALID_INPUT");
    if (files.length !== 1 || typeof file === "string" || !file) refuse(400, "IMAGE_REQUIRED");
    if (file.size > sponsoredImageMaxBytes) refuse(413, "MEDIA_TOO_LARGE");
  } else if (city || files.length) refuse(400, "INVALID_INPUT");
  const image =
    kind === "banner" && file && typeof file !== "string"
      ? new Uint8Array(await file.arrayBuffer())
      : null;
  return {
    requestId: requestId.toLowerCase(),
    businessId: businessId.toLowerCase(),
    kind,
    days,
    city: kind === "banner" ? city : null,
    image,
  };
}

/** A banner picture: decoded, cut to at most 1600 × 1200 and stored as WebP of at most 1 MB. */
export async function sponsoredImage(bytes: Uint8Array) {
  if (!bytes.byteLength) refuse(400, "MEDIA_INVALID");
  if (bytes.byteLength > sponsoredImageMaxBytes) refuse(413, "MEDIA_TOO_LARGE");
  try {
    return await normalizeRasterImage(bytes, {
      width: 1600,
      height: 1200,
      fit: "inside",
      withoutEnlargement: true,
    });
  } catch {
    refuse(400, "MEDIA_INVALID");
  }
}

export type SwitchedOn = { orderId: string; status: "pending" | "active"; balance: number };

/**
 * Switches one place on. The caller runs it inside one transaction after locking the account's
 * row (the session check), so the balance read here is the one the spend is measured against.
 * The same request id answers with the order it already made, and takes nothing more.
 */
export async function switchOnPlace(
  client: Query,
  mode: BillingMode,
  userId: string,
  input: SwitchOnInput,
  picture: { bytes: Buffer; width: number; height: number } | null,
  now: Date,
  /** The founder: no balance is needed and a banner needs no approval (his wish, 2026-12-07). */
  unlimited = false,
): Promise<SwitchedOn> {
  const replay = await client.query<{ id: string; status: string }>(
    "SELECT id, status FROM promotion_order WHERE owner_id=$1 AND request_id=$2",
    [userId, input.requestId],
  );
  if (replay.rows[0]) {
    const { id, status } = replay.rows[0];
    if (status !== "pending" && status !== "active") refuse(409, "ORDER_CLOSED");
    return { orderId: id, status, balance: await balanceOf(client, userId, mode) };
  }
  if ((input.kind === "banner") !== (picture !== null)) refuse(400, "IMAGE_REQUIRED");
  const business = (
    await client.query<BusinessRow>(
      `SELECT ${businessColumns} FROM directory_business b WHERE ${ownBusinessWhere} AND b.id=$2
        FOR SHARE OF b`,
      [userId, input.businessId],
    )
  ).rows[0];
  if (!business) refuse(404, "BUSINESS_NOT_FOUND");
  let scopeKey: string;
  if (input.kind === "home") scopeKey = "*";
  else if (input.kind === "category") scopeKey = business.categoryId;
  else if (input.kind === "nearby") {
    if (!business.cityKey) refuse(409, "CITY_REQUIRED");
    scopeKey = business.cityKey;
  } else {
    const cities = await bannerCities(client, business.countryCode);
    const wanted = (
      await client.query<{ key: string }>("SELECT lower(btrim($1::text)) AS key", [input.city])
    ).rows[0]?.key;
    const city = cities.find((entry) => entry.key === wanted);
    if (!city) refuse(400, "CITY_UNKNOWN");
    scopeKey = city.key;
  }
  const price = (
    await client.query<{ amount_bam_minor: number }>(
      "SELECT amount_bam_minor FROM promotion_price WHERE kind=$1 AND duration_days=$2",
      [input.kind, input.days],
    )
  ).rows[0];
  const credits = price ? creditsOfPrice(price.amount_bam_minor) : null;
  if (!price || !credits) refuse(503, "PRICE_UNAVAILABLE");
  const running = await client.query(
    `SELECT 1 FROM promotion_order WHERE business_id=$1 AND kind=$2
        AND (status='pending' OR (status='active' AND ends_at>$3))`,
    [business.id, input.kind, now],
  );
  if (running.rowCount) refuse(409, "ALREADY_ON");
  const balance = await balanceOf(client, userId, mode);
  if (!unlimited && balance < credits)
    throw new SponsoredRefusal(409, "NOT_ENOUGH_CREDITS", { missing: credits - balance });
  await client.query(
    "INSERT INTO promotion_scope (kind, scope_key) VALUES ($1,$2) ON CONFLICT (kind, scope_key) DO NOTHING",
    [input.kind, scopeKey],
  );
  const scope = (
    await client.query<{ id: string }>(
      "SELECT id FROM promotion_scope WHERE kind=$1 AND scope_key=$2 FOR UPDATE",
      [input.kind, scopeKey],
    )
  ).rows[0];
  if (!scope) refuse(503, "SCOPE_UNAVAILABLE");
  const capacity = input.kind === "home" ? 6 : input.kind === "banner" ? 1 : 3;
  const taken = (
    await client.query<{ taken: number; until: Date | null }>(
      `SELECT count(*)::integer AS taken, min(ends_at) AS until FROM promotion_order
        WHERE scope_id=$1 AND status IN ('pending','active') AND starts_at<=$2 AND ends_at>$2`,
      [scope.id, now],
    )
  ).rows[0];
  if (taken && taken.taken >= capacity)
    throw new SponsoredRefusal(409, "PLACE_TAKEN", { until: taken.until?.toISOString() ?? null });
  const id = randomUUID();
  const status = input.kind === "banner" && !unlimited ? "pending" : "active";
  try {
    await client.query(
      `INSERT INTO promotion_order (id, business_id, owner_id, kind, scope_id, scope_key,
         duration_days, starts_at, ends_at, amount_bam_minor, amount_eur_minor, payment_reference,
         status, confirmed_by, confirmed_at, manual, paid_credits, credit_mode, request_id)
       VALUES ($1,$2,$3::text,$4,$5,$6,$7::integer,$8::timestamptz,
         $8::timestamptz + $7::integer * interval '24 hours',
         $9::integer, round($9::integer::numeric*100000/195583), $10, $11::text,
         CASE WHEN $11::text='active' THEN $3::text END,
         CASE WHEN $11::text='active' THEN $8::timestamptz END,
         false, $12, $13, $14)`,
      [
        id,
        business.id,
        userId,
        input.kind,
        scope.id,
        scopeKey,
        input.days,
        now,
        price.amount_bam_minor,
        `AHI-${id.replaceAll("-", "")}`,
        status,
        credits,
        mode,
        input.requestId,
      ],
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("promotion_capacity_full")) throw new SponsoredRefusal(409, "PLACE_TAKEN");
    if (message.includes("promotion_business_unavailable")) refuse(409, "BUSINESS_NOT_FOUND");
    throw error;
  }
  await client.query(
    `INSERT INTO credit_ledger (user_id, mode, kind, delta, entry_key, promotion_order_id)
     VALUES ($1,$2,'spend',$3,$4,$5)`,
    [userId, mode, -credits, `spend:promotion:${id}`, id],
  );
  if (picture)
    await client.query(
      `INSERT INTO promotion_banner_image (order_id, mime, bytes, width, height)
       VALUES ($1,'image/webp',$2,$3,$4)`,
      [id, picture.bytes, picture.width, picture.height],
    );
  return { orderId: id, status, balance: balance - credits };
}

export type PendingBanner = {
  id: string;
  businessId: string;
  businessTitle: string;
  ownerName: string;
  city: string;
  days: number;
  credits: number;
  width: number;
  height: number;
  createdAt: string;
};

/** Credit-paid banners waiting for the administration, the oldest first. */
export async function listPendingBanners(client: Query): Promise<PendingBanner[]> {
  const { rows } = await client.query<Omit<PendingBanner, "createdAt"> & { createdAt: Date }>(
    `SELECT p.id, b.id AS "businessId", b.title AS "businessTitle", u.name AS "ownerName",
            initcap(p.scope_key) AS city, p.duration_days AS days, p.paid_credits AS credits,
            i.width, i.height, p.created_at AS "createdAt"
       FROM promotion_order p
       JOIN directory_business b ON b.id=p.business_id
       JOIN auth_user u ON u.id=p.owner_id
       JOIN promotion_banner_image i ON i.order_id=p.id
      WHERE p.kind='banner' AND p.status='pending' AND p.paid_credits IS NOT NULL
      ORDER BY p.created_at, p.id LIMIT 100`,
  );
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

/**
 * Sponzorisano's three lists (owner, 2026-12-11, "DA"): the banners waiting, those the
 * administration approved and those it rejected, read from promotion_order as it stands; no new
 * column. Approved: confirmed by someone other than its owner (a banner of the administration or
 * the founder never waited and is not listed). Rejected: cancelled before it was ever shown and
 * without its picture, which only the administration's rejection (and an erasure) removes; a
 * waiting banner cancelled because its business left publication keeps its picture and is not
 * counted as rejected.
 */
export const bannerStates = ["pending", "approved", "rejected"] as const;
export type BannerState = (typeof bannerStates)[number];
export type BannerCounts = Record<BannerState, number>;
export const decidedBannerPageSize = 30;
export type DecidedBanner = {
  id: string;
  businessId: string;
  businessTitle: string;
  /** None once the owner's account is erased. */
  ownerName: string | null;
  city: string;
  days: number;
  credits: number;
  /** The picture's size; a rejected banner has no picture any more. */
  width: number | null;
  height: number | null;
  createdAt: string;
  /** When the administration approved it; none for a rejected one. */
  approvedAt: string | null;
  endsAt: string | null;
  /** On the home page right now. */
  showing: boolean;
};
const creditBanner = "p.kind='banner' AND p.paid_credits IS NOT NULL";
const decidedWhere: Record<Exclude<BannerState, "pending">, string> = {
  approved: "p.confirmed_at IS NOT NULL AND p.confirmed_by IS DISTINCT FROM p.owner_id",
  rejected:
    "p.status='cancelled' AND p.confirmed_at IS NULL AND NOT EXISTS (SELECT 1 FROM promotion_banner_image x WHERE x.order_id=p.id)",
};
const decidedOrder: Record<Exclude<BannerState, "pending">, string> = {
  approved: "p.confirmed_at DESC, p.id DESC",
  rejected: "p.created_at DESC, p.id DESC",
};

/** How many banners each list holds, counted apart from the page. */
export async function countBanners(client: Query): Promise<BannerCounts> {
  const { rows } = await client.query<BannerCounts>(
    `SELECT count(*) FILTER (WHERE p.status='pending'
              AND EXISTS (SELECT 1 FROM promotion_banner_image x WHERE x.order_id=p.id))::integer AS pending,
            count(*) FILTER (WHERE ${decidedWhere.approved})::integer AS approved,
            count(*) FILTER (WHERE ${decidedWhere.rejected})::integer AS rejected
       FROM promotion_order p WHERE ${creditBanner}`,
  );
  return rows[0] ?? { pending: 0, approved: 0, rejected: 0 };
}

/** One page of the approved (newest approval first) or rejected (newest first) banners. */
export async function listDecidedBanners(
  client: Query,
  state: Exclude<BannerState, "pending">,
  page: number,
): Promise<{ banners: DecidedBanner[]; hasMore: boolean }> {
  if (!Number.isSafeInteger(page) || page < 0 || page > 9999) refuse(400, "INVALID_INPUT");
  const { rows } = await client.query<
    Omit<DecidedBanner, "createdAt" | "approvedAt" | "endsAt"> & {
      createdAt: Date;
      approvedAt: Date | null;
      endsAt: Date | null;
    }
  >(
    `SELECT p.id, b.id AS "businessId", b.title AS "businessTitle",
            CASE WHEN u.erased_at IS NULL THEN u.name END AS "ownerName",
            initcap(p.scope_key) AS city, p.duration_days AS days, p.paid_credits AS credits,
            i.width, i.height, p.created_at AS "createdAt", p.confirmed_at AS "approvedAt",
            CASE WHEN p.confirmed_at IS NOT NULL THEN p.ends_at END AS "endsAt",
            (p.status='active' AND p.starts_at<=clock_timestamp() AND p.ends_at>clock_timestamp()) AS showing
       FROM promotion_order p
       JOIN directory_business b ON b.id=p.business_id
       JOIN auth_user u ON u.id=p.owner_id
       LEFT JOIN promotion_banner_image i ON i.order_id=p.id
      WHERE ${creditBanner} AND ${decidedWhere[state]}
      ORDER BY ${decidedOrder[state]} LIMIT $1 OFFSET $2`,
    [decidedBannerPageSize + 1, page * decidedBannerPageSize],
  );
  return {
    hasMore: rows.length > decidedBannerPageSize,
    banners: rows.slice(0, decidedBannerPageSize).map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      approvedAt: row.approvedAt?.toISOString() ?? null,
      endsAt: row.endsAt?.toISOString() ?? null,
    })),
  };
}

/**
 * The administration's decision on a waiting banner. Approval starts its paid days now;
 * rejection cancels it, removes the picture and (trigger promotion_credit_return) gives the
 * credits back. A banner already decided is refused.
 */
export async function decideBanner(
  client: Query,
  operatorId: string,
  orderId: unknown,
  approve: boolean,
  now: Date,
): Promise<void> {
  if (typeof orderId !== "string" || !uuidPattern.test(orderId)) refuse(400, "INVALID_INPUT");
  const where = "id=$1 AND kind='banner' AND status='pending' AND paid_credits IS NOT NULL";
  let result: { rowCount: number | null };
  try {
    result = approve
      ? await client.query(
          `UPDATE promotion_order SET status='active', confirmed_by=$2, confirmed_at=$3::timestamptz,
             starts_at=$3::timestamptz, ends_at=$3::timestamptz + duration_days * interval '24 hours'
           WHERE ${where}`,
          [orderId.toLowerCase(), operatorId, now],
        )
      : await client.query(`UPDATE promotion_order SET status='cancelled' WHERE ${where}`, [
          orderId.toLowerCase(),
        ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("promotion_capacity_full")) refuse(409, "PLACE_TAKEN");
    if (message.includes("promotion_business_unavailable")) refuse(409, "BUSINESS_NOT_FOUND");
    throw error;
  }
  if (!result.rowCount) refuse(404, "BANNER_NOT_FOUND");
  if (!approve)
    await client.query("DELETE FROM promotion_banner_image WHERE order_id=$1", [
      orderId.toLowerCase(),
    ]);
}
