import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  creditsOfPrice,
  hasReach,
  isSponsoredDays,
  isSponsoredKind,
  isSponsoredReach,
  type SponsoredDays,
  type SponsoredKind,
  type SponsoredPrices,
  type SponsoredReach,
  type SponsoredReachPrices,
  sponsoredDays,
  sponsoredImageMaxBytes,
  sponsoredKinds,
  sponsoredReaches,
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

/** The country and world prices beside the city's (0131); null when a row is missing or not whole. */
export async function readSponsoredReachPrices(
  client: { query(text: string): Promise<{ rows: unknown[] }> },
  prices: SponsoredPrices,
): Promise<SponsoredReachPrices | null> {
  const rows = (
    await client.query(
      "SELECT kind, reach, duration_days, amount_bam_minor FROM promotion_reach_price",
    )
  ).rows as { kind: string; reach: string; duration_days: number; amount_bam_minor: number }[];
  const of = (kind: "banner" | "category", reach: SponsoredReach) => {
    if (reach === "city") return prices[kind];
    const found = {} as Record<SponsoredDays, number>;
    for (const days of sponsoredDays) {
      const row = rows.find(
        (entry) => entry.kind === kind && entry.reach === reach && entry.duration_days === days,
      );
      const credits = row ? creditsOfPrice(row.amount_bam_minor) : null;
      if (!credits) return null;
      found[days] = credits;
    }
    return found;
  };
  const table = {} as SponsoredReachPrices;
  for (const kind of ["banner", "category"] as const) {
    table[kind] = {} as SponsoredReachPrices["banner"];
    for (const reach of sponsoredReaches) {
      const found = of(kind, reach);
      if (!found) return null;
      table[kind][reach] = found;
    }
  }
  return table;
}

/**
 * The reach a place was bought for, read from its key (0131): `@country:…` and `@world` of a
 * banner, `<category>@city:…` and `<category>@country:…`; a bare category stands everywhere.
 */
export function reachOf(kind: SponsoredKind, scopeKey: string): SponsoredReach | undefined {
  if (!hasReach(kind) || scopeKey === "*") return undefined;
  const mark = scopeKey.split("@")[1];
  if (mark === undefined) return kind === "banner" ? "city" : "world";
  return mark.startsWith("country:") ? "country" : mark.startsWith("city:") ? "city" : "world";
}
const rank = (reach: SponsoredReach | undefined) => (reach ? sponsoredReaches.indexOf(reach) : 3);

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
  countryCode: string | null;
};
export type SponsoredPlace = {
  kind: SponsoredKind;
  state: "active" | "pending" | "off";
  endsAt: string | null;
  /** The city or the category the place stands in, as the owner reads it. */
  scope: string | null;
  /**
   * While the place is full where this business would stand: when its first slot frees (the
   * refusal PLACE_TAKEN would name the same). A banner's is per city, in `fullCities`.
   */
  takenUntil?: string;
  /** How far a running or waiting banner or category place is seen; the widest one held. */
  reach?: SponsoredReach;
  /** The reaches that are full now and until when; a banner's cities are in `fullCities`. */
  reachTaken?: Partial<Record<SponsoredReach, string>>;
};
export type SponsoredState = {
  balance: number;
  /** The founder spends without a balance; the screens show ∞. */
  unlimited?: true;
  businesses: SponsoredBusiness[];
  business: SponsoredBusiness | null;
  prices: SponsoredPrices;
  /** The three prices of a banner and of a category place; `prices` holds the city's. */
  reachPrices: SponsoredReachPrices;
  places: SponsoredPlace[];
  /** The cities a banner can stand in: those of published businesses of the same country. */
  cities: string[];
  /** The cities of `cities` whose banners are all taken now, and until when. */
  fullCities: { name: string; until: string }[];
};

/** How many places of a kind stand at once in one scope (the guard of 0054, 0085 and 0124). */
export const sponsoredCapacity: Record<SponsoredKind, number> = {
  home: 6,
  // Up to five paid banners at once in one city, one country and the world each (2026-12-19).
  banner: 5,
  nearby: 3,
  category: 3,
};

type BusinessRow = SponsoredBusiness & {
  cityKey: string | null;
  categoryId: string;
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
      WHERE ${publicBusinessWhere} AND btrim(coalesce(b.city,'')) !~ '^(@|$)'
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
  const reachPrices = prices && (await readSponsoredReachPrices(client, prices));
  if (!prices || !reachPrices) return null;
  const { rows } = await client.query<BusinessRow>(
    `SELECT ${businessColumns} FROM directory_business b WHERE ${ownBusinessWhere}
      ORDER BY b.published_at DESC NULLS LAST, b.id LIMIT 50`,
    [userId],
  );
  const shown = rows.find((row) => row.id === businessId) ?? rows[0] ?? null;
  const strip = ({ id, title, city, category, countryCode }: BusinessRow): SponsoredBusiness => ({
    id,
    title,
    city,
    category,
    countryCode,
  });
  let places: SponsoredPlace[] = sponsoredKinds.map((kind) => ({
    kind,
    state: "off",
    endsAt: null,
    scope: null,
  }));
  let cities: { name: string; key: string }[] = [];
  const fullCities: { name: string; until: string }[] = [];
  if (shown) {
    cities = await bannerCities(client, shown.countryCode);
    const orders = await client.query<{
      kind: SponsoredKind;
      status: "pending" | "active";
      ends_at: Date;
      scope_key: string;
    }>(
      `SELECT kind, status, ends_at, scope_key FROM promotion_order
        WHERE business_id=$1 AND owner_id=$2 AND (status='pending' OR (status='active' AND ends_at>$3))
        ORDER BY created_at DESC`,
      [shown.id, userId, now],
    );
    places = places.map((place) => {
      // The widest of the places held; a widened one runs beside the narrower until that ends.
      const order = orders.rows
        .filter((row) => row.kind === place.kind)
        .sort((a, b) => rank(reachOf(b.kind, b.scope_key)) - rank(reachOf(a.kind, a.scope_key)))[0];
      if (!order) return place;
      const reach = reachOf(place.kind, order.scope_key);
      const scope =
        place.kind === "category"
          ? shown.category
          : place.kind === "nearby"
            ? shown.city
            : place.kind === "banner" && reach === "city"
              ? (cities.find((city) => city.key === order.scope_key)?.name ?? order.scope_key)
              : null;
      return {
        kind: place.kind,
        state: order.status,
        endsAt: order.status === "active" ? order.ends_at.toISOString() : null,
        scope,
        ...(reach ? { reach } : {}),
      };
    });
    // Which scopes of this business, and which banner cities, are full now.
    const full = await client.query<{ kind: SponsoredKind; key: string; until: Date }>(
      `SELECT s.kind, s.scope_key AS key, min(p.ends_at) AS until
         FROM promotion_order p JOIN promotion_scope s ON s.id=p.scope_id
        WHERE p.status IN ('pending','active') AND p.starts_at<=$1 AND p.ends_at>$1
          AND ((s.kind='home' AND s.scope_key='*') OR (s.kind='category' AND split_part(s.scope_key,'@',1)=$2)
            OR (s.kind='nearby' AND s.scope_key=$3) OR (s.kind='banner' AND s.scope_key<>'*'))
        GROUP BY s.kind, s.scope_key
       HAVING count(*) >= CASE s.kind WHEN 'home' THEN $4::integer WHEN 'banner' THEN $5::integer
         ELSE $6::integer END`,
      [
        now,
        shown.categoryId,
        shown.cityKey ?? "",
        sponsoredCapacity.home,
        sponsoredCapacity.banner,
        sponsoredCapacity.nearby,
      ],
    );
    const country = `@country:${shown.countryCode}`;
    for (const row of full.rows) {
      const reach = reachOf(row.kind, row.key);
      if (reach && !(row.kind === "banner" && reach === "city")) {
        // Full for this business only where its own city, country or the world is.
        if (reach === "country" && !row.key.endsWith(country)) continue;
        if (reach === "city" && row.key !== `${shown.categoryId}@city:${shown.cityKey}`) continue;
        const until = row.until.toISOString();
        places = places.map((place) =>
          place.kind === row.kind
            ? {
                ...place,
                reachTaken: { ...place.reachTaken, [reach]: until },
                // What the app without a choice of reach buys: the city.
                ...(reach === "city" && place.state === "off" ? { takenUntil: until } : {}),
              }
            : place,
        );
      } else if (row.kind === "banner") {
        const city = cities.find((entry) => entry.key === row.key);
        if (city) fullCities.push({ name: city.name, until: row.until.toISOString() });
      } else
        places = places.map((place) =>
          place.kind === row.kind && place.state === "off"
            ? { ...place, takenUntil: row.until.toISOString() }
            : place,
        );
    }
  }
  return {
    balance: await balanceOf(client, userId, mode),
    businesses: rows.map(strip),
    business: shown ? strip(shown) : null,
    prices,
    reachPrices,
    places,
    cities: cities.map((city) => city.name),
    fullCities,
  };
}

export type SponsoredPlacement = {
  id: string;
  businessId: string;
  businessTitle: string;
  kind: SponsoredKind;
  /** `ended` once its days are over (or the row was completed), `cancelled` if it never stood. */
  state: "pending" | "active" | "ended" | "cancelled";
  /** Null while a banner waits: its days start on approval. */
  startsAt: string | null;
  endsAt: string | null;
  days: number;
  /** The city or the category it stands in, as the owner reads it. */
  scope: string | null;
  reach?: SponsoredReach;
  /** Null for a place paid before credits (bank transfer or by hand). */
  credits: number | null;
};

/**
 * The owner's places on all of the owner's businesses, newest first (the last fifty): what
 * "Moje promocije" and the row "Aktivno" of "Ahi krediti" show. Credit-paid places of the other
 * billing mode are left out, as the balance leaves out their credits.
 */
export async function readSponsoredPlacements(
  client: Query,
  mode: BillingMode,
  userId: string,
  now: Date,
): Promise<SponsoredPlacement[]> {
  const { rows } = await client.query<{
    id: string;
    businessId: string;
    businessTitle: string;
    kind: SponsoredKind;
    status: string;
    startsAt: Date;
    endsAt: Date;
    days: number;
    scope: string | null;
    scopeKey: string;
    credits: number | null;
  }>(
    `SELECT p.id, b.id AS "businessId", b.title AS "businessTitle", p.kind, p.status,
            p.starts_at AS "startsAt", p.ends_at AS "endsAt", p.duration_days AS days,
            p.paid_credits AS credits, p.scope_key AS "scopeKey",
            CASE p.kind WHEN 'category' THEN (SELECT c.name FROM directory_category c WHERE c.id=b.category_id)
              WHEN 'nearby' THEN btrim(b.city)
              WHEN 'banner' THEN CASE WHEN p.scope_key ~ '^[*@]' THEN NULL ELSE initcap(p.scope_key) END
            END AS scope
       FROM promotion_order p JOIN directory_business b ON b.id=p.business_id
      WHERE p.owner_id=$1 AND b.owner_user_id=$1 AND b.deleted_at IS NULL
        AND (p.credit_mode IS NULL OR p.credit_mode=$2)
      ORDER BY p.created_at DESC, p.id LIMIT 50`,
    [userId, mode],
  );
  return rows.map((row) => {
    const state =
      row.status === "pending"
        ? "pending"
        : row.status === "cancelled"
          ? "cancelled"
          : row.status === "active" && row.endsAt > now
            ? "active"
            : "ended";
    const reach = reachOf(row.kind, row.scopeKey);
    const waiting = state === "pending" && row.credits !== null && row.kind === "banner";
    return {
      id: row.id,
      businessId: row.businessId,
      businessTitle: row.businessTitle,
      kind: row.kind,
      state,
      startsAt: waiting ? null : row.startsAt.toISOString(),
      endsAt: waiting ? null : row.endsAt.toISOString(),
      days: row.days,
      scope: row.scope,
      ...(reach ? { reach } : {}),
      credits: row.credits,
    };
  });
}

export type SwitchOnInput = {
  requestId: string;
  businessId: string;
  kind: SponsoredKind;
  days: SponsoredDays;
  /** How far a banner or a category place is seen; null for the other two. */
  reach: SponsoredReach | null;
  /** The city of a banner bought for one. */
  city: string | null;
  /** The banner's picture as uploaded. */
  image: Uint8Array | null;
};

/** The form the screen sends; anything else is refused before the database is asked. */
export async function switchOnInput(form: FormData): Promise<SwitchOnInput> {
  const allowed = ["requestId", "businessId", "kind", "days", "reach", "city", "image"];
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
  // An app or a page from before 0131 sends no reach: it showed the city's price.
  const reach = hasReach(kind) ? (text("reach") ?? "city") : null;
  if (reach === null ? form.has("reach") : !isSponsoredReach(reach)) refuse(400, "INVALID_INPUT");
  const city = text("city")?.trim() ?? "";
  if (city && !(kind === "banner" && reach === "city")) refuse(400, "INVALID_INPUT");
  const files = form.getAll("image");
  const file = files[0];
  if (kind === "banner") {
    // Only a city of the list is accepted (bannerCities, in switchOnPlace).
    if (reach === "city" && (!city || city.length > 100)) refuse(400, "INVALID_INPUT");
    if (files.length !== 1 || typeof file === "string" || !file) refuse(400, "IMAGE_REQUIRED");
    if (file.size > sponsoredImageMaxBytes) refuse(413, "MEDIA_TOO_LARGE");
  } else if (files.length) refuse(400, "INVALID_INPUT");
  const image =
    kind === "banner" && file && typeof file !== "string"
      ? new Uint8Array(await file.arrayBuffer())
      : null;
  return {
    requestId: requestId.toLowerCase(),
    businessId: businessId.toLowerCase(),
    kind,
    days,
    reach: reach as SponsoredReach | null,
    city: city || null,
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
  else if (input.reach === "country") {
    if (!business.countryCode) refuse(409, "COUNTRY_REQUIRED");
    scopeKey = `${input.kind === "category" ? business.categoryId : ""}@country:${business.countryCode}`;
  } else if (input.reach === "world")
    scopeKey = input.kind === "category" ? business.categoryId : "@world";
  else if (input.kind === "category") {
    if (!business.cityKey) refuse(409, "CITY_REQUIRED");
    scopeKey = `${business.categoryId}@city:${business.cityKey}`;
  } else if (input.kind === "nearby") {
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
    input.reach && input.reach !== "city"
      ? await client.query<{ amount_bam_minor: number }>(
          "SELECT amount_bam_minor FROM promotion_reach_price WHERE kind=$1 AND duration_days=$2 AND reach=$3",
          [input.kind, input.days, input.reach],
        )
      : await client.query<{ amount_bam_minor: number }>(
          "SELECT amount_bam_minor FROM promotion_price WHERE kind=$1 AND duration_days=$2",
          [input.kind, input.days],
        )
  ).rows[0];
  const credits = price ? creditsOfPrice(price.amount_bam_minor) : null;
  if (!price || !credits) refuse(503, "PRICE_UNAVAILABLE");
  const running = await client.query<{ scope_key: string }>(
    `SELECT scope_key FROM promotion_order WHERE business_id=$1 AND kind=$2
        AND (status='pending' OR (status='active' AND ends_at>$3))`,
    [business.id, input.kind, now],
  );
  // A running banner or category place can only be widened: from a city to a country or the world.
  if (
    running.rows.some(
      (row) => !input.reach || rank(reachOf(input.kind, row.scope_key)) >= rank(input.reach),
    )
  )
    refuse(409, "ALREADY_ON");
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
  const capacity = sponsoredCapacity[input.kind];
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
  /** The city of a banner bought for one; else its country. */
  city: string | null;
  countryCode: string | null;
  reach: SponsoredReach;
  days: number;
  credits: number;
  width: number;
  height: number;
  createdAt: string;
};

/** Credit-paid banners waiting for the administration, the oldest first. */
export async function listPendingBanners(client: Query): Promise<PendingBanner[]> {
  const { rows } = await client.query<
    Omit<PendingBanner, "createdAt" | "reach" | "city"> & {
      scopeKey: string;
      scopeName: string;
      createdAt: Date;
    }
  >(
    `SELECT p.id, b.id AS "businessId", b.title AS "businessTitle", u.name AS "ownerName",
            initcap(p.scope_key) AS "scopeName", p.scope_key AS "scopeKey",
            b.country_code AS "countryCode", p.duration_days AS days, p.paid_credits AS credits,
            i.width, i.height, p.created_at AS "createdAt"
       FROM promotion_order p
       JOIN directory_business b ON b.id=p.business_id
       JOIN auth_user u ON u.id=p.owner_id
       JOIN promotion_banner_image i ON i.order_id=p.id
      WHERE p.kind='banner' AND p.status='pending' AND p.paid_credits IS NOT NULL
      ORDER BY p.created_at, p.id LIMIT 100`,
  );
  return rows.map(({ scopeKey, scopeName, ...row }) => {
    const reach = reachOf("banner", scopeKey) ?? "city";
    return {
      ...row,
      reach,
      city: reach === "city" ? scopeName : null,
      createdAt: row.createdAt.toISOString(),
    };
  });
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
