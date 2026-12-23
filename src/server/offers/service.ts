import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  type OfferInput,
  OfferInputError,
  type OfferPass,
  type OfferPassState,
  type OfferUse,
  type OwnOffer,
  offerLimit,
  offerLimits,
  type PublicOffer,
  readOfferInput,
} from "../../lib/offers";
import { isPackageId, unitAllowance } from "../../lib/packages";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { countAttempt } from "../auth/attempt-limit";
import { type AuthService, getAuthDatabasePool } from "../auth/service";
import { publicBusinessWhere } from "../directory/public-rule";
import {
  counterToken,
  discountTokenHash,
  newCheckCode,
  newCodeKey,
  newDiscountToken,
  newPassCode,
  newPassToken,
  passCodeShape,
  passLabel,
  passSeconds,
  passState,
  passTokenHash,
  tokenFresh,
  tokenOffer,
} from "./code";

/**
 * "Akcije s QR kodom" (docs/RAST.md, section 3). A published business announces an offer; the
 * counter screen shows a code that changes every 30 seconds; a signed-in, approved customer who
 * scans it gets one use per period and a confirmation with a check code the cashier sees too.
 * Since 0116 the other way round works too (boards Akcija-qr and Kasa-skeniraj): the customer
 * shows a pass and the seller scans it or types its four digits. Both ways write the same use.
 * AhiBizz never handles money here.
 */

const fail = (status: number, code: string): never => {
  throw new AccountAccessError(status, code);
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Query = Pick<PoolClient, "query">;

// Sarajevo's calendar: the offer's days, the daily period and the Monday of the weekly one.
const today = "(now() AT TIME ZONE 'Europe/Sarajevo')::date";
const periodSql = `CASE o.repeat WHEN 'once' THEN 'once'
  WHEN 'daily' THEN to_char(${today},'YYYY-MM-DD')
  ELSE to_char(date_trunc('week',${today}),'YYYY-MM-DD') END`;
const liveSql = `o.ended_at IS NULL AND o.starts_on <= ${today} AND o.ends_on >= ${today}`;
/** Three uses not honoured in 30 days take the business's offers down until they age out. */
const businessClearSql = `(SELECT count(*) FROM business_offer_redemption dr JOIN business_offer do2 ON do2.id=dr.offer_id
  WHERE do2.business_id=b.id AND dr.disputed_at > now() - interval '30 days') < 3`;
/** Most uses one account makes in a day, over all businesses. */
const dailyCap = 30;

/** Passes one account may take in an hour, and refused codes one till may send in ten minutes. */
const passesPerHour = 30;
const refusedCodes = { windowSeconds: 600, max: 20 };
const savedPageSize = 20;

// The picture is named only while the gallery still holds that slot, so no client asks for a hole.
const publicColumns = `o.id,o.business_id AS "businessId",b.title AS "businessTitle",b.city,o.title,o.kind,o.value,
  o.gift,o.terms,o.repeat,o.starts_on::text AS "startsOn",o.ends_on::text AS "endsOn",
  (SELECT i.slot::integer FROM directory_business_image i
    WHERE i.business_id=o.business_id AND i.kind='gallery' AND i.slot=o.photo_slot) AS "photoSlot"`;
const publicJoins =
  "JOIN directory_business b ON b.id=o.business_id JOIN auth_user u ON u.id=b.owner_user_id";
const publicFrom = `business_offer o ${publicJoins}`;
/** What the public lists show: live, of a business the public sees, and not sold out. */
const publicWhere = `${liveSql} AND ${publicBusinessWhere} AND ${businessClearSql}
  AND (o.max_total IS NULL OR (SELECT COALESCE(sum(uses),0) FROM business_offer_daily d WHERE d.offer_id=o.id) < o.max_total)`;

/**
 * Live offers of businesses the public sees: on one business's page, one offer by its id, or
 * all, newest first.
 */
export async function readPublicOffers(
  database: Query,
  options: { businessId?: string; offerId?: string; limit?: number } = {},
): Promise<PublicOffer[]> {
  if (options.businessId !== undefined && !uuid.test(options.businessId)) return [];
  if (options.offerId !== undefined && !uuid.test(options.offerId)) return [];
  const values: unknown[] = [Math.min(Math.max(options.limit ?? 50, 1), 100)];
  const only = (column: string, value?: string) =>
    value === undefined ? "" : `AND ${column}=$${values.push(value)}`;
  const { rows } = await database.query<PublicOffer>(
    `SELECT ${publicColumns} FROM ${publicFrom}
     WHERE ${publicWhere} ${only("o.business_id", options.businessId)} ${only("o.id", options.offerId)}
     ORDER BY o.created_at DESC, o.id LIMIT $1`,
    values,
  );
  return rows;
}

/** The live offers of a business for its own page; none when they cannot be read. */
export async function businessPageOffers(businessId: string): Promise<PublicOffer[]> {
  const pool = getAuthDatabasePool();
  return pool ? readPublicOffers(pool, { businessId, limit: 10 }).catch(() => []) : [];
}

type OwnedBusiness = { id: string; title: string; ownerId: string; published: boolean };
async function ownedBusiness(
  client: Query,
  user: { id: string; role: string },
  businessId: string,
  lock: boolean,
): Promise<OwnedBusiness> {
  if (!uuid.test(businessId)) fail(404, "BUSINESS_NOT_FOUND");
  const { rows } = await client.query<OwnedBusiness>(
    `SELECT id,title,owner_user_id AS "ownerId",(status='published') AS published FROM directory_business
     WHERE id=$1 AND deleted_at IS NULL AND status<>'archived' ${lock ? "FOR UPDATE" : ""}`,
    [businessId],
  );
  const business = rows[0];
  // The administration manages any business, as with rentals and stays.
  if (!business || (business.ownerId !== user.id && user.role !== "owner"))
    fail(404, "BUSINESS_NOT_FOUND");
  return business as OwnedBusiness;
}

const ownColumns = `${publicColumns},o.max_total AS "maxTotal",
  CASE WHEN o.ended_at IS NOT NULL OR o.ends_on < ${today} THEN 'ended'
       WHEN o.starts_on > ${today} THEN 'upcoming' ELSE 'live' END AS state,
  COALESCE((SELECT sum(uses) FROM business_offer_daily d WHERE d.offer_id=o.id),0)::integer AS uses,
  COALESCE((SELECT uses FROM business_offer_daily d WHERE d.offer_id=o.id AND d.day=${today}),0)::integer AS "usesToday"`;

async function ownOfferList(client: Query, businessId: string): Promise<OwnOffer[]> {
  const { rows } = await client.query<OwnOffer>(
    `SELECT ${ownColumns} FROM business_offer o JOIN directory_business b ON b.id=o.business_id
     WHERE o.business_id=$1 ORDER BY (o.ended_at IS NULL AND o.ends_on >= ${today}) DESC, o.created_at DESC LIMIT 50`,
    [businessId],
  );
  return rows;
}

async function liveLimit(client: Query, ownerId: string): Promise<number> {
  const row = (
    await client.query<{ package: string; role: string; founder: boolean }>(
      `SELECT COALESCE((SELECT package FROM account_package WHERE user_id=u.id),'basic') AS package,
         u.role, COALESCE(u.founder,false) AS founder FROM auth_user u WHERE u.id=$1`,
      [ownerId],
    )
  ).rows[0];
  if (!row || !isPackageId(row.package)) throw new Error("Account package unavailable");
  return offerLimit(
    unitAllowance({ package: row.package, role: row.role, founder: row.founder }).package,
  );
}

/** At most `dailyCap` uses a day for one account, offers and counter discounts together. */
async function underDailyCap(client: Query, userId: string) {
  const used = (
    await client.query<{ n: number }>(
      `SELECT (SELECT count(*) FROM business_offer_redemption
                WHERE user_id=$1 AND created_at > now() - interval '1 day')
            + (SELECT count(*) FROM business_counter_discount
                WHERE redeemed_by=$1 AND redeemed_at > now() - interval '1 day') AS n`,
      [userId],
    )
  ).rows[0]?.n;
  if (Number(used) >= dailyCap) fail(429, "OFFER_DAILY_CAP");
}

type UseOffer = PublicOffer & {
  key: Buffer;
  ownerId: string;
  live: boolean;
  visible: boolean;
  clear: boolean;
  period: string;
  maxTotal: number | null;
};
/** The offer as a use needs it, locked: two uses of one offer wait for each other. */
async function offerForUse(client: Query, offerId: string): Promise<UseOffer | undefined> {
  return (
    await client.query<UseOffer>(
      `SELECT ${publicColumns},o.code_key AS key,b.owner_user_id AS "ownerId",(${liveSql}) AS live,
         (${publicBusinessWhere}) AS visible,(${businessClearSql}) AS clear,${periodSql} AS period,
         o.max_total AS "maxTotal"
       FROM ${publicFrom} WHERE o.id=$1 FOR UPDATE OF o`,
      [offerId],
    )
  ).rows[0];
}
/** Why this person may not use the offer now; the same refusals whoever scans whom. */
async function refuseUse(client: Query, offer: UseOffer, userId: string) {
  if (!offer.live || !offer.clear) fail(409, "OFFER_NOT_LIVE");
  if (offer.ownerId === userId) fail(403, "OFFER_OWN_BUSINESS");
  // The offer row is locked, so the total cannot be passed by two uses at once.
  if (offer.maxTotal !== null) {
    const used = (
      await client.query<{ n: number }>(
        "SELECT COALESCE(sum(uses),0)::integer AS n FROM business_offer_daily WHERE offer_id=$1",
        [offer.id],
      )
    ).rows[0]?.n as number;
    if (used >= offer.maxTotal) fail(409, "OFFER_SOLD_OUT");
  }
  await underDailyCap(client, userId);
}
/**
 * The use itself: one row for the person and the period, and the day's count. Null when she
 * has used the offer in this period already, whichever way.
 */
async function writeUse(client: Query, offer: UseOffer, buyer: { id: string; name: string }) {
  const checkCode = newCheckCode();
  const use = (
    await client.query<{ id: string; at: Date }>(
      `INSERT INTO business_offer_redemption (id,offer_id,user_id,period,check_code)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (offer_id,user_id,period) DO NOTHING
       RETURNING id, created_at AS at`,
      [randomUUID(), offer.id, buyer.id, offer.period, checkCode],
    )
  ).rows[0];
  if (!use) return null;
  await client.query(
    `INSERT INTO business_offer_daily (offer_id,day,uses) VALUES ($1,${today},1)
     ON CONFLICT (offer_id,day) DO UPDATE SET uses=business_offer_daily.uses+1`,
    [offer.id],
  );
  return {
    redemptionId: use.id,
    offer: shownOffer(offer),
    name: shortName(buyer.name),
    checkCode,
    at: use.at.toISOString(),
  };
}
function shownOffer(offer: UseOffer): PublicOffer {
  const {
    key: _key,
    ownerId: _o,
    live: _l,
    visible: _v,
    clear: _c,
    period: _p,
    maxTotal: _m,
    ...shown
  } = offer;
  return shown;
}

/**
 * "Popust na kasi" scanned: the code is used once, within two minutes, never by the business's
 * owner. The answer has the shape of an offer's, so the customer sees the same confirmation.
 */
async function redeemCounterDiscount(
  client: PoolClient,
  user: { id: string; name: string },
  hash: Buffer,
) {
  const row = (
    await client.query<{
      id: string;
      businessId: string;
      businessTitle: string;
      city: string | null;
      percent: number;
      ownerId: string;
      visible: boolean;
      fresh: boolean;
      used: boolean;
      day: string;
    }>(
      `SELECT d.id,d.business_id AS "businessId",b.title AS "businessTitle",b.city,d.percent,
         b.owner_user_id AS "ownerId",(${publicBusinessWhere}) AS visible,
         (d.expires_at > now()) AS fresh,(d.redeemed_at IS NOT NULL) AS used,${today}::text AS day
       FROM business_counter_discount d JOIN directory_business b ON b.id=d.business_id
       JOIN auth_user u ON u.id=b.owner_user_id WHERE d.token_hash=$1 FOR UPDATE OF d`,
      [hash],
    )
  ).rows[0];
  if (!row?.visible) fail(404, "OFFER_CODE_INVALID");
  const discount = row as NonNullable<typeof row>;
  if (discount.used) fail(409, "COUNTER_CODE_USED");
  if (!discount.fresh) fail(410, "OFFER_CODE_EXPIRED");
  if (discount.ownerId === user.id) fail(403, "OFFER_OWN_BUSINESS");
  await underDailyCap(client, user.id);
  const checkCode = newCheckCode();
  const at = (
    await client.query<{ at: Date }>(
      `UPDATE business_counter_discount SET redeemed_by=$2,redeemed_at=now(),check_code=$3
       WHERE id=$1 AND redeemed_at IS NULL RETURNING redeemed_at AS at`,
      [discount.id, user.id, checkCode],
    )
  ).rows[0]?.at;
  if (!at) fail(409, "COUNTER_CODE_USED");
  const offer: PublicOffer = {
    id: discount.id,
    businessId: discount.businessId,
    businessTitle: discount.businessTitle,
    city: discount.city,
    title: "Popust na kasi",
    kind: "percent",
    value: discount.percent,
    gift: null,
    terms: null,
    repeat: "once",
    startsOn: discount.day,
    endsOn: discount.day,
    photoSlot: null,
  };
  return {
    redemptionId: discount.id,
    offer,
    counter: true,
    name: shortName(user.name),
    checkCode,
    at: (at as Date).toISOString(),
  };
}

export type CounterDiscountState = {
  id: string;
  percent: number;
  expiresAt: string;
  state: "waiting" | "used" | "expired";
  name: string | null;
  checkCode: string | null;
  usedAt: string | null;
};

export function createOfferService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  async function signedIn<T>(
    headers: Headers,
    lock: "read" | "write",
    body: (client: PoolClient, user: { id: string; name: string; role: string }) => Promise<T>,
  ) {
    const session = await access.session(headers);
    return accountTransaction(pool, async (client) =>
      body(client, await access.authority(client, session, false, lock)),
    );
  }

  return {
    /** The owner's offers of one business, with how many more may run. */
    own(headers: Headers, businessId: string) {
      return signedIn(headers, "read", async (client, user) => {
        const business = await ownedBusiness(client, user, businessId, false);
        const offers = await ownOfferList(client, business.id);
        return {
          business: { id: business.id, title: business.title, published: business.published },
          offers,
          limit: await liveLimit(client, business.ownerId),
        };
      });
    },

    create(headers: Headers, businessId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const business = await ownedBusiness(client, user, businessId, true);
        if (!business.published) fail(409, "OFFER_BUSINESS_NOT_PUBLISHED");
        const day = (await client.query<{ day: string }>(`SELECT ${today}::text AS day`)).rows[0]
          ?.day as string;
        let offer: OfferInput;
        try {
          offer = readOfferInput(input, day);
        } catch (error) {
          if (error instanceof OfferInputError) fail(400, error.code);
          throw error;
        }
        // The business row is locked, so two new offers cannot both pass the count.
        const running = (
          await client.query<{ n: number }>(
            `SELECT count(*)::integer AS n FROM business_offer o WHERE o.business_id=$1
             AND o.ended_at IS NULL AND o.ends_on >= ${today}`,
            [business.id],
          )
        ).rows[0]?.n as number;
        if (running >= (await liveLimit(client, business.ownerId)))
          fail(409, "OFFER_LIMIT_REACHED");
        if (offer.photoSlot !== null) {
          const held = await client.query(
            `SELECT 1 FROM directory_business_image WHERE business_id=$1 AND kind='gallery' AND slot=$2`,
            [business.id, offer.photoSlot],
          );
          if (held.rowCount !== 1) fail(400, "OFFER_PHOTO_INVALID");
        }
        const id = randomUUID();
        // An offer published without the notification counts as announced (offers/notify.ts).
        await client.query(
          `INSERT INTO business_offer (id,business_id,title,kind,value,gift,terms,repeat,starts_on,ends_on,max_total,code_key,created_by,photo_slot,notified_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,CASE WHEN $15::boolean THEN NULL ELSE now() END)`,
          [
            id,
            business.id,
            offer.title,
            offer.kind,
            offer.value,
            offer.gift,
            offer.terms,
            offer.repeat,
            offer.startsOn,
            offer.endsOn,
            offer.maxTotal,
            newCodeKey(),
            user.id,
            offer.photoSlot,
            offer.notify,
          ],
        );
        return { id };
      });
    },

    /** Ends an offer for good; an offer is never edited (no bait and switch after first use). */
    end(headers: Headers, offerId: string) {
      return signedIn(headers, "write", async (client, user) => {
        if (!uuid.test(offerId)) fail(404, "OFFER_NOT_FOUND");
        const row = (
          await client.query<{ businessId: string }>(
            `SELECT business_id AS "businessId" FROM business_offer WHERE id=$1`,
            [offerId],
          )
        ).rows[0];
        if (!row) fail(404, "OFFER_NOT_FOUND");
        await ownedBusiness(client, user, (row as { businessId: string }).businessId, true);
        await client.query(
          "UPDATE business_offer SET ended_at=now() WHERE id=$1 AND ended_at IS NULL",
          [offerId],
        );
        return { ended: true };
      });
    },

    /**
     * The counter screen: the current code and today's uses, newest first. The business sees a
     * person's first name and initial only while the offer runs and seven days after.
     */
    counter(headers: Headers, offerId: string) {
      return signedIn(headers, "read", async (client, user) => {
        if (!uuid.test(offerId)) fail(404, "OFFER_NOT_FOUND");
        const row = (
          await client.query<OwnOffer & { key: Buffer }>(
            `SELECT ${ownColumns},o.code_key AS key FROM business_offer o
             JOIN directory_business b ON b.id=o.business_id WHERE o.id=$1`,
            [offerId],
          )
        ).rows[0];
        if (!row) fail(404, "OFFER_NOT_FOUND");
        const { key, ...offer } = row as OwnOffer & { key: Buffer };
        await ownedBusiness(client, user, offer.businessId, false);
        const uses = (
          await client.query<{ name: string; at: Date; checkCode: string }>(
            `SELECT u.name, r.created_at AS at, r.check_code AS "checkCode"
             FROM business_offer_redemption r JOIN auth_user u ON u.id=r.user_id
             WHERE r.offer_id=$1 AND (r.created_at AT TIME ZONE 'Europe/Sarajevo')::date=${today}
             ORDER BY r.created_at DESC LIMIT 100`,
            [offerId],
          )
        ).rows;
        const list: OfferUse[] = uses.map((use) => ({
          name: shortName(use.name),
          at: use.at.toISOString(),
          checkCode: use.checkCode,
        }));
        return {
          offer,
          code: offer.state === "live" ? counterToken(offer.id, key) : null,
          uses: list,
        };
      });
    },

    /** A scanned code. Every refusal has its own code; the use is one row or nothing. */
    redeem(headers: Headers, token: string) {
      return signedIn(headers, "write", async (client, user) => {
        const discount = discountTokenHash(token);
        if (discount) return redeemCounterDiscount(client, user, discount);
        const offerId = tokenOffer(token);
        if (!offerId) fail(404, "OFFER_CODE_INVALID");
        const offer = await offerForUse(client, offerId as string);
        if (!offer?.visible) fail(404, "OFFER_CODE_INVALID");
        const found = offer as UseOffer;
        if (!tokenFresh(token, found.key)) fail(410, "OFFER_CODE_EXPIRED");
        await refuseUse(client, found, user.id);
        return (
          (await writeUse(client, found, user)) ??
          fail(409, found.repeat === "once" ? "OFFER_ALREADY_USED" : "OFFER_USED_THIS_PERIOD")
        );
      });
    },

    /**
     * The buyer's pass (board Akcija-qr): a QR and four digits, valid two minutes and once. It is
     * refused for the reasons a scan at the counter would be, before a pass is made. A new pass
     * ends the buyer's earlier unused one of the same offer.
     */
    pass(headers: Headers, offerId: string): Promise<{ pass: OfferPass }> {
      return signedIn(headers, "write", async (client, user) => {
        if (!uuid.test(offerId)) fail(404, "OFFER_NOT_FOUND");
        const row = await offerForUse(client, offerId);
        if (!row?.visible) fail(404, "OFFER_NOT_FOUND");
        const offer = row as UseOffer;
        await refuseUse(client, offer, user.id);
        const { rows: used } = await client.query(
          "SELECT 1 FROM business_offer_redemption WHERE offer_id=$1 AND user_id=$2 AND period=$3",
          [offer.id, user.id, offer.period],
        );
        if (used.length)
          fail(409, offer.repeat === "once" ? "OFFER_ALREADY_USED" : "OFFER_USED_THIS_PERIOD");
        const recent = (
          await client.query<{ n: number }>(
            `SELECT count(*)::integer AS n FROM business_offer_pass
             WHERE user_id=$1 AND created_at > now() - interval '1 hour'`,
            [user.id],
          )
        ).rows[0]?.n as number;
        if (recent >= passesPerHour) fail(429, "TOO_MANY_REQUESTS");
        // One pass at a time is made for a business, so two live passes never share four digits.
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
          `offer-pass:${offer.businessId}`,
        ]);
        await client.query(
          `UPDATE business_offer_pass SET ended_at=now()
           WHERE offer_id=$1 AND user_id=$2 AND used_at IS NULL AND ended_at IS NULL`,
          [offer.id, user.id],
        );
        const live = new Set(
          (
            await client.query<{ code: string }>(
              `SELECT code FROM business_offer_pass WHERE business_id=$1 AND used_at IS NULL
               AND ended_at IS NULL AND expires_at > now()`,
              [offer.businessId],
            )
          ).rows.map((taken) => taken.code),
        );
        // A till with thousands of passes alive in the same two minutes is not a till.
        if (live.size >= 5000) fail(429, "TOO_MANY_REQUESTS");
        let code = newPassCode();
        while (live.has(code)) code = newPassCode();
        const { token, hash } = newPassToken();
        const id = randomUUID();
        const expiresAt = (
          await client.query<{ expiresAt: Date }>(
            `INSERT INTO business_offer_pass (id,offer_id,business_id,user_id,token_hash,code,expires_at)
             VALUES ($1,$2,$3,$4,$5,$6,now() + make_interval(secs => $7)) RETURNING expires_at AS "expiresAt"`,
            [id, offer.id, offer.businessId, user.id, hash, code, passSeconds],
          )
        ).rows[0]?.expiresAt as Date;
        return {
          pass: {
            id,
            token,
            code,
            label: passLabel(offer.businessTitle),
            expiresAt: expiresAt.toISOString(),
            secondsLeft: passSeconds,
            offer: shownOffer(offer),
          },
        };
      });
    },

    /** What the buyer's screen asks while the code is shown. Only her own pass. */
    passState(headers: Headers, passId: string): Promise<OfferPassState> {
      return signedIn(headers, "read", async (client, user) => {
        if (!uuid.test(passId)) fail(404, "OFFER_PASS_NOT_FOUND");
        const row = (
          await client.query<{
            usedAt: Date | null;
            endedAt: Date | null;
            expiresAt: Date;
            now: Date;
            checkCode: string | null;
          }>(
            `SELECT used_at AS "usedAt",ended_at AS "endedAt",expires_at AS "expiresAt",now() AS now,
               check_code AS "checkCode" FROM business_offer_pass WHERE id=$1 AND user_id=$2`,
            [passId, user.id],
          )
        ).rows[0];
        if (!row) fail(404, "OFFER_PASS_NOT_FOUND");
        const found = row as NonNullable<typeof row>;
        return {
          state: passState(found, found.now.getTime()),
          checkCode: found.checkCode,
          at: found.usedAt?.toISOString() ?? null,
        };
      });
    },

    /**
     * The seller scans the buyer's pass or types its four digits (board Kasa-skeniraj). Only the
     * owner of the offer's business or the administration: "Osoblje" is a list of names, not
     * accounts, so staff use the owner's signed-in phone. The use is the same row a buyer's scan
     * writes. Refused codes are counted for the account, outside the transaction that fails.
     */
    async redeemPass(headers: Headers, input: unknown) {
      const body = input as { token?: unknown; businessId?: unknown; code?: unknown } | null;
      const hash = typeof body?.token === "string" ? passTokenHash(body.token) : null;
      const typed =
        typeof body?.code === "string" &&
        passCodeShape.test(body.code) &&
        typeof body.businessId === "string" &&
        uuid.test(body.businessId)
          ? { businessId: body.businessId, code: body.code }
          : null;
      if (!hash && !typed) fail(400, "OFFER_CODE_INVALID");
      const session = await access.session(headers);
      const key = `offer-pass-refused:${session.userId}`;
      const blocked = await pool.query(
        `SELECT 1 FROM auth_attempt_limit WHERE key=$1 AND count >= $2
         AND window_started_at > now() - make_interval(secs => $3)`,
        [key, refusedCodes.max, refusedCodes.windowSeconds],
      );
      if (blocked.rowCount) fail(429, "TOO_MANY_REQUESTS");
      try {
        return await accountTransaction(pool, async (client) => {
          const user = await access.authority(client, session, false, "write");
          const named = (
            await client.query<{ id: string; offerId: string; businessId: string }>(
              `SELECT id,offer_id AS "offerId",business_id AS "businessId" FROM business_offer_pass
               WHERE ${
                 hash
                   ? "token_hash=$1"
                   : // The live pass first; else the newest of the last minutes, so that a second
                     // tap on a used code answers 409 and not "unknown code".
                     `business_id=$1 AND code=$2 AND expires_at > now() - interval '10 minutes'
                      ORDER BY (used_at IS NULL AND ended_at IS NULL AND expires_at > now()) DESC,
                        expires_at DESC LIMIT 1`
               }`,
              hash ? [hash] : [typed?.businessId, typed?.code],
            )
          ).rows[0];
          if (!named) fail(404, "OFFER_CODE_INVALID");
          const pass = named as NonNullable<typeof named>;
          await ownedBusiness(client, user, pass.businessId, false).catch((error) => {
            if (error instanceof AccountAccessError) fail(404, "OFFER_CODE_INVALID");
            throw error;
          });
          // The offer before the pass, as when a pass is made: the two never wait for each other.
          const row = await offerForUse(client, pass.offerId);
          if (!row?.visible) fail(404, "OFFER_CODE_INVALID");
          const offer = row as UseOffer;
          const held = (
            await client.query<{
              userId: string;
              name: string;
              active: boolean;
              usedAt: Date | null;
              endedAt: Date | null;
              expiresAt: Date;
              now: Date;
            }>(
              `SELECT p.user_id AS "userId",u.name,(u.approval='approved' AND u.erased_at IS NULL) AS active,
                 p.used_at AS "usedAt",p.ended_at AS "endedAt",p.expires_at AS "expiresAt",now() AS now
               FROM business_offer_pass p JOIN auth_user u ON u.id=p.user_id WHERE p.id=$1 FOR UPDATE OF p`,
              [pass.id],
            )
          ).rows[0];
          if (!held?.active) fail(404, "OFFER_CODE_INVALID");
          const buyer = held as NonNullable<typeof held>;
          const state = passState(buyer, buyer.now.getTime());
          if (state === "used") fail(409, "OFFER_ALREADY_USED");
          if (state === "expired") fail(410, "OFFER_CODE_EXPIRED");
          await refuseUse(client, offer, buyer.userId);
          // "Prvi put": this member had not used any offer of this business before.
          const { rows: earlier } = await client.query(
            `SELECT 1 FROM business_offer_redemption r JOIN business_offer o ON o.id=r.offer_id
             WHERE r.user_id=$1 AND o.business_id=$2 LIMIT 1`,
            [buyer.userId, offer.businessId],
          );
          const use =
            (await writeUse(client, offer, { id: buyer.userId, name: buyer.name })) ??
            fail(409, "OFFER_ALREADY_USED");
          await client.query(
            "UPDATE business_offer_pass SET used_at=$2,check_code=$3 WHERE id=$1",
            [pass.id, use.at, use.checkCode],
          );
          return { ...use, first: earlier.length === 0 };
        });
      } catch (error) {
        if (
          error instanceof AccountAccessError &&
          (error.code === "OFFER_CODE_INVALID" || error.code === "OFFER_CODE_EXPIRED")
        )
          await countAttempt(pool, key, refusedCodes).catch(() => {});
        throw error;
      }
    },

    /** Saves an offer that is live, or drops it from the saved ones. Twice is the same state. */
    async save(headers: Headers, offerId: string, input: unknown) {
      const saved = (input as { saved?: unknown } | null)?.saved;
      if (typeof saved !== "boolean" || Object.keys(input as object).length !== 1)
        fail(400, "INVALID_REQUEST");
      return signedIn(headers, "write", async (client, user) => {
        if (saved) {
          if ((await readPublicOffers(client, { offerId })).length !== 1)
            fail(404, "OFFER_NOT_FOUND");
          await client.query(
            `INSERT INTO business_offer_saved (user_id,offer_id) VALUES ($1,$2)
             ON CONFLICT (user_id,offer_id) DO NOTHING`,
            [user.id, offerId],
          );
        } else {
          // An offer that has ended may still be dropped.
          if (
            !uuid.test(offerId) ||
            !(await client.query("SELECT 1 FROM business_offer WHERE id=$1", [offerId])).rowCount
          )
            fail(404, "OFFER_NOT_FOUND");
          await client.query("DELETE FROM business_offer_saved WHERE user_id=$1 AND offer_id=$2", [
            user.id,
            offerId,
          ]);
        }
        return { saved };
      });
    },

    /** The member's saved offers that are still live, newest save first. */
    saved(headers: Headers, page: number) {
      return signedIn(headers, "read", async (client, user) => {
        const from = `business_offer_saved s JOIN business_offer o ON o.id=s.offer_id ${publicJoins}
          WHERE s.user_id=$1 AND ${publicWhere}`;
        const total = (
          await client.query<{ n: number }>(`SELECT count(*)::integer AS n FROM ${from}`, [user.id])
        ).rows[0]?.n as number;
        const { rows } = await client.query<PublicOffer>(
          `SELECT ${publicColumns} FROM ${from} ORDER BY s.created_at DESC, o.id LIMIT $2 OFFSET $3`,
          [user.id, savedPageSize + 1, (page - 1) * savedPageSize],
        );
        return {
          items: rows.slice(0, savedPageSize),
          page,
          hasMore: rows.length > savedPageSize,
          total,
        };
      });
    },

    /**
     * "Popust na kasi": the business picks 5 to 50% and gets a code to show, valid two minutes
     * and once. Only a published business; the owner or the administration.
     */
    async createCounterDiscount(headers: Headers, businessId: string, input: unknown) {
      const percent = (input as { percent?: unknown } | null)?.percent;
      if (
        typeof percent !== "number" ||
        !Number.isInteger(percent) ||
        percent < offerLimits.percentMin ||
        percent > offerLimits.percentMax ||
        Object.keys(input as object).length !== 1
      )
        fail(400, "INVALID_COUNTER_DISCOUNT");
      return signedIn(headers, "write", async (client, user) => {
        const business = await ownedBusiness(client, user, businessId, true);
        if (!business.published) fail(409, "OFFER_BUSINESS_NOT_PUBLISHED");
        // A till makes a few codes an hour; a hundred in an hour is a script.
        const recent = (
          await client.query<{ n: number }>(
            `SELECT count(*)::integer AS n FROM business_counter_discount
             WHERE business_id=$1 AND created_at > now() - interval '1 hour'`,
            [business.id],
          )
        ).rows[0]?.n as number;
        if (recent >= 100) fail(429, "COUNTER_DISCOUNT_RATE");
        const { token, hash } = newDiscountToken();
        const id = randomUUID();
        const expires = (
          await client.query<{ expiresAt: Date }>(
            `INSERT INTO business_counter_discount (id,business_id,percent,token_hash,created_by,expires_at)
             VALUES ($1,$2,$3,$4,$5,now() + interval '2 minutes') RETURNING expires_at AS "expiresAt"`,
            [id, business.id, percent, hash, user.id],
          )
        ).rows[0]?.expiresAt as Date;
        return { id, token, percent, expiresAt: expires.toISOString() };
      });
    },

    /** Whether the counter code was scanned: the business's screen asks every few seconds. */
    counterDiscountState(headers: Headers, discountId: string) {
      return signedIn(headers, "read", async (client, user) => {
        if (!uuid.test(discountId)) fail(404, "COUNTER_DISCOUNT_NOT_FOUND");
        const row = (
          await client.query<{
            businessId: string;
            percent: number;
            expiresAt: Date;
            fresh: boolean;
            usedAt: Date | null;
            checkCode: string | null;
            name: string | null;
          }>(
            `SELECT d.business_id AS "businessId",d.percent,d.expires_at AS "expiresAt",
               (d.expires_at > now()) AS fresh,d.redeemed_at AS "usedAt",d.check_code AS "checkCode",
               u.name
             FROM business_counter_discount d LEFT JOIN auth_user u ON u.id=d.redeemed_by
             WHERE d.id=$1`,
            [discountId],
          )
        ).rows[0];
        if (!row) fail(404, "COUNTER_DISCOUNT_NOT_FOUND");
        const found = row as NonNullable<typeof row>;
        await ownedBusiness(client, user, found.businessId, false);
        const state: CounterDiscountState = {
          id: discountId,
          percent: found.percent,
          expiresAt: found.expiresAt.toISOString(),
          state: found.usedAt ? "used" : found.fresh ? "waiting" : "expired",
          name: found.usedAt && found.name ? shortName(found.name) : null,
          checkCode: found.checkCode,
          usedAt: found.usedAt?.toISOString() ?? null,
        };
        return state;
      });
    },

    /**
     * "Popust nije priznat": marks the use and opens a report on the business (one open report a
     * member and business, as everywhere else). Only the person who used it, within a day.
     */
    dispute(headers: Headers, redemptionId: string) {
      return signedIn(headers, "write", async (client, user) => {
        if (!uuid.test(redemptionId)) fail(404, "OFFER_USE_NOT_FOUND");
        const counter = (
          await client.query<{ businessId: string; title: string; checkCode: string; at: Date }>(
            `UPDATE business_counter_discount d SET disputed_at=now()
             WHERE d.id=$1 AND d.redeemed_by=$2 AND d.disputed_at IS NULL
               AND d.redeemed_at > now() - interval '1 day'
             RETURNING d.business_id AS "businessId", 'Popust na kasi ' || d.percent || '%' AS title,
               d.check_code AS "checkCode", d.redeemed_at AS at`,
            [redemptionId, user.id],
          )
        ).rows[0];
        const row =
          counter ??
          (
            await client.query<{ businessId: string; title: string; checkCode: string; at: Date }>(
              `UPDATE business_offer_redemption r SET disputed_at=now() FROM business_offer o
             WHERE r.id=$1 AND r.user_id=$2 AND o.id=r.offer_id AND r.disputed_at IS NULL
               AND r.created_at > now() - interval '1 day'
             RETURNING o.business_id AS "businessId", o.title, r.check_code AS "checkCode", r.created_at AS at`,
              [redemptionId, user.id],
            )
          ).rows[0];
        if (!row) fail(404, "OFFER_USE_NOT_FOUND");
        const use = row as NonNullable<typeof row>;
        await client.query(
          `INSERT INTO business_report (id,business_id,rule,details,reporter_user_id,from_guest)
           VALUES ($1,$2,'other',$3,$4,false)
           ON CONFLICT (business_id,reporter_user_id) WHERE reporter_user_id IS NOT NULL AND status IN ('open','inspecting')
           DO NOTHING`,
          [
            randomUUID(),
            use.businessId,
            `Akcija „${use.title}”: popust nije priznat (kontrolni kod ${use.checkCode}, ${use.at.toISOString()}).`,
            user.id,
          ],
        );
        return { disputed: true };
      });
    },
  };
}
export type OfferService = ReturnType<typeof createOfferService>;

/** "Amra Hodžić" → "Amra H.": all the business ever sees of a customer. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "—";
  const first = parts[0] as string;
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  return last ? `${first} ${Array.from(last)[0]?.toUpperCase()}.` : first;
}

/**
 * Deletes uses 90 days after their offer's last day (docs/RAST.md, privacy); the daily counts
 * stay. Run by the reel expiry worker once a minute; cheap when there is nothing to delete.
 */
export async function purgeOfferRedemptions(database: {
  query(text: string, values?: unknown[]): Promise<unknown>;
}) {
  // Counter codes: a used one is kept 90 days, an unused one a day.
  await database.query(
    `DELETE FROM business_counter_discount
     WHERE (redeemed_at IS NOT NULL AND redeemed_at < now() - interval '90 days')
        OR (redeemed_at IS NULL AND expires_at < now() - interval '1 day')`,
  );
  // Passes: an unused one a day after it ran out, a used one with the uses of its offer.
  await database.query(
    `DELETE FROM business_offer_pass p USING business_offer o
     WHERE o.id=p.offer_id AND ((p.used_at IS NULL AND p.expires_at < now() - interval '1 day')
       OR LEAST(o.ends_on, COALESCE((o.ended_at AT TIME ZONE 'Europe/Sarajevo')::date, o.ends_on))
         < ${today} - 90)`,
  );
  await database.query(
    `DELETE FROM business_offer_redemption r USING business_offer o
     WHERE o.id=r.offer_id AND LEAST(o.ends_on, COALESCE((o.ended_at AT TIME ZONE 'Europe/Sarajevo')::date, o.ends_on))
       < ${today} - 90`,
  );
}
