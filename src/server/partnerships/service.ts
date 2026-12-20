import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { JobInputError, jobObject, jobUuid, readExpectedVersion } from "../../lib/jobs";
import {
  partnerGrades,
  partnerStars,
  partnershipLimits,
  readPartnerRatingInput,
  readPartnershipInput,
} from "../../lib/partnerships";
import { contactBlocked } from "../account-blocks";
import { accountTransaction, createAccountAccess } from "../auth/accounts";
import { countAttempt } from "../auth/attempt-limit";
import type { AuthService } from "../auth/service";
import { businessMediaOf } from "../business-media/service";
import { publicBusinessWhere } from "../directory/read-service";
// A refusal that may name the one bad field: the class the jobs routes already answer with.
import { JobsError as PartnershipsError } from "../jobs/service";

/**
 * Saradnje i ocjena partnera (docs/PROIZVOD.md 9d, migration 0113). A business names another as
 * its supplier or buyer, the other side's owner confirms or declines, and each side of a
 * confirmed partnership may rate the other. The bell rows of a proposal, a reminder and a
 * confirmation are written by the trigger of 0113. Whoever owns a business at the time of the
 * call acts for it. No money, no membership rule, no mark; customer reviews are never read or
 * written here.
 */
export { PartnershipsError };

const fail = (status: number, code: string, field?: string): never => {
  throw new PartnershipsError(status, code, field);
};
const notFound = () => fail(404, "NOT_FOUND");
/** Input is read inside the transaction, after the account: its refusal must pass through it. */
function read<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    if (error instanceof JobInputError) fail(400, error.code, error.field);
    throw error;
  }
}
const id = (value: string) => (jobUuid.test(value) ? value.toLowerCase() : notFound());

type Query = Pick<PoolClient, "query">;
type User = { id: string; name: string; role: string };

/**
 * An account that came to own both businesses (an ownership transfer after the proposal) would be
 * recommending itself: such a rating is never counted. `rater`: the business that gave it.
 */
export const notOwnRating = (rater: string) =>
  `${rater}.owner_user_id<>(SELECT rated.owner_user_id FROM directory_business rated WHERE rated.id=r.rated_business_id)`;
// A rating counts while its partnership is confirmed, it is not hidden, and the business that
// gave it is one the public sees (`b`, `u`: the rater and its owner).
const ratingFrom = `FROM business_partner_rating r
  JOIN business_partnership p ON p.id=r.partnership_id
  JOIN directory_business b ON b.id=r.rater_business_id
  JOIN auth_user u ON u.id=b.owner_user_id
  WHERE r.rated_business_id=$1 AND p.status='confirmed' AND NOT r.hidden AND ${publicBusinessWhere}
    AND ${notOwnRating("b")}`;
const mean = (value: string) => `round(avg(${value}),1)::float8`;

type Summary = { count: number; average: number | null; recommends: number } & Record<
  (typeof partnerGrades)[number],
  number | null
>;
/** One query over the ratings that count; nothing is cached on the business. */
async function ratingSummary(database: Query, businessId: string): Promise<Summary> {
  return (
    await database.query<Summary>(
      `SELECT count(*)::integer AS count,
         ${mean("(r.quality+r.reliability+r.delivery+r.communication)/4.0")} AS average,
         (count(*) FILTER (WHERE r.recommends))::integer AS recommends,
         ${partnerGrades.map((grade) => `${mean(`r.${grade}`)} AS ${grade}`).join(",")}
       ${ratingFrom}`,
      [businessId],
    )
  ).rows[0] as Summary;
}
/** The business whose public page asks; one the public does not see is not found. */
async function publicBusiness(database: Query, businessId: string): Promise<string> {
  const found = await database.query(
    `SELECT 1 FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id
     WHERE b.id=$1 AND ${publicBusinessWhere}`,
    [id(businessId)],
  );
  return found.rowCount ? businessId.toLowerCase() : notFound();
}

/** S1: the confirmed partners of a business and what its partners say. The same for every caller. */
export async function readPublicPartners(database: Query, businessId: string) {
  const business = await publicBusiness(database, businessId);
  // `side` is where this business stands; the partner shown is the other one.
  const group = async (side: "buyer" | "supplier") =>
    (
      await database.query(
        `SELECT b.id,b.title,b.category_id AS "categoryId",b.city,${businessMediaOf("b")} AS media,
           p.items,p.confirmed_at AS since
         FROM business_partnership p
         JOIN directory_business b ON b.id=p.${side === "buyer" ? "supplier" : "buyer"}_business_id
         JOIN auth_user u ON u.id=b.owner_user_id
         WHERE p.${side}_business_id=$1 AND p.status='confirmed' AND ${publicBusinessWhere}
         ORDER BY p.confirmed_at DESC,p.id LIMIT ${partnershipLimits.listed}`,
        [business],
      )
    ).rows;
  const summary = await ratingSummary(database, business);
  return {
    summary: {
      ratingCount: summary.count,
      ratingAverage: summary.average,
      recommends: summary.recommends,
    },
    supplies: await group("supplier"),
    buysFrom: await group("buyer"),
  };
}

/** S2: the partner ratings of a business, newest first. The same for every caller. */
export async function readPublicPartnerRatings(database: Query, businessId: string, page: number) {
  const business = await publicBusiness(database, businessId);
  const size = partnershipLimits.pageSize;
  const { rows } = await database.query(
    `SELECT b.id,b.title,CASE WHEN b.status='published' THEN ${businessMediaOf("b")} END AS media,
       r.quality,r.reliability,r.delivery,r.communication,r.recommends,r.comment,
       r.updated_at AS at
     ${ratingFrom} ORDER BY r.updated_at DESC,r.partnership_id LIMIT $2 OFFSET $3`,
    [business, size + 1, (page - 1) * size],
  );
  return {
    summary: await ratingSummary(database, business),
    items: rows.slice(0, size).map((row) => ({
      business: { id: row.id, title: row.title, media: row.media },
      stars: partnerStars(row),
      recommends: row.recommends,
      comment: row.comment,
      at: row.at,
    })),
    page,
    hasMore: rows.length > size,
  };
}

// A partnership as the owner ($1) of one of its two businesses sees it: `mine` is his, `other`
// the partner.
const sidesFrom = `FROM business_partnership p
  JOIN directory_business mine ON mine.id IN (p.buyer_business_id,p.supplier_business_id)
    AND mine.owner_user_id=$1 AND mine.deleted_at IS NULL
  JOIN directory_business other ON other.id IN (p.buyer_business_id,p.supplier_business_id)
    AND other.id<>mine.id`;
// An account that owns both businesses stands on the proposing side: it may take the proposal
// back or end the partnership, and it can never be the side that confirms.
const ownSideFirst = "ORDER BY (p.requester_business_id=mine.id) DESC LIMIT 1";
const viewFrom = `${sidesFrom}
  LEFT JOIN business_partner_rating r ON r.partnership_id=p.id AND r.rater_business_id=mine.id`;
// Twenty-four hours from the proposal or from the last reminder, whichever came later.
const remindDue = `COALESCE(p.reminded_at,p.requested_at) <= now() - make_interval(hours => ${partnershipLimits.remindHours})`;
const ratingJson = `json_build_object('quality',r.quality,'reliability',r.reliability,'delivery',r.delivery,
  'communication',r.communication,'recommends',r.recommends,'comment',r.comment,'version',r.version)`;
const viewColumns = `p.id,p.version,p.status,
  CASE WHEN mine.id=p.supplier_business_id THEN 'supplier' ELSE 'buyer' END AS role,
  p.items,p.requested_at AS "requestedAt",p.confirmed_at AS since,
  (p.requester_business_id=mine.id) AS "requestedByMe",
  (p.status='pending' AND p.requester_business_id=mine.id AND ${remindDue}) AS "canRemind",
  json_build_object('id',mine.id,'title',mine.title) AS business,
  json_build_object('id',other.id,'title',other.title,'categoryId',other.category_id,'city',other.city,
    'media',CASE WHEN other.status='published' THEN ${businessMediaOf("other")} END) AS partner,
  CASE WHEN r.partnership_id IS NOT NULL THEN ${ratingJson} END AS "myRating"`;

export function createPartnershipsService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  async function signedIn<T>(
    headers: Headers,
    lock: "read" | "write",
    body: (client: PoolClient, user: User) => Promise<T>,
    administration = false,
  ) {
    const session = await access.session(headers);
    return accountTransaction(pool, async (client) =>
      body(client, await access.authority(client, session, administration, lock)),
    );
  }

  /** The caller's own business; anyone else's is not found. */
  async function ownBusiness(client: Query, user: User, businessId: string, lock: boolean) {
    const row = (
      await client.query<{ id: string; title: string; published: boolean }>(
        `SELECT id,title,(status='published') AS published FROM directory_business
         WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL AND status<>'archived' ${lock ? "FOR UPDATE" : ""}`,
        [id(businessId), user.id],
      )
    ).rows[0];
    return row ?? notFound();
  }
  const view = async (client: Query, user: User, partnershipId: string) =>
    (
      await client.query(`SELECT ${viewColumns} ${viewFrom} WHERE p.id=$2 ${ownSideFirst}`, [
        user.id,
        partnershipId,
      ])
    ).rows[0] ?? notFound();

  type Mine = {
    id: string;
    version: number;
    status: string;
    mineId: string;
    otherId: string;
    requestedByMe: boolean;
    remindDue: boolean;
    sameOwner: boolean;
  };
  /** A partnership of one of the caller's businesses, locked for his change. */
  async function mine(client: Query, user: User, partnershipId: string): Promise<Mine> {
    const row = (
      await client.query<Mine>(
        `SELECT p.id,p.version,p.status,mine.id AS "mineId",other.id AS "otherId",
           (p.requester_business_id=mine.id) AS "requestedByMe",(${remindDue}) AS "remindDue",
           (other.owner_user_id=$1) AS "sameOwner"
         ${sidesFrom} WHERE p.id=$2 ${ownSideFirst} FOR UPDATE OF p`,
        [user.id, id(partnershipId)],
      )
    ).rows[0];
    return row ?? notFound();
  }
  /**
   * One step of the state machine. `reached` is the state a repeat already stands in (it then
   * changes nothing); `allowed` says whether this caller may take the step from where it stands.
   */
  function step(
    reached: string | null,
    allowed: (row: Mine) => boolean,
    set: string,
    refusal?: (row: Mine) => void,
  ) {
    return (headers: Headers, partnershipId: string, input: unknown) =>
      signedIn(headers, "write", async (client, user) => {
        const expected = read(() => readExpectedVersion(input));
        const row = await mine(client, user, partnershipId);
        if (row.status !== reached) {
          if (row.version !== expected || !allowed(row)) fail(409, "VERSION_CONFLICT");
          refusal?.(row);
          await client.query(
            `UPDATE business_partnership SET ${set},version=version+1 WHERE id=$1`,
            [row.id],
          );
        }
        return { partnership: await view(client, user, row.id) };
      });
  }
  const namedSide = (row: Mine) => row.status === "pending" && !row.requestedByMe;

  return {
    /** S3: the partnerships of one's business: the confirmed, and the pending in both directions. */
    own(headers: Headers, businessId: string) {
      return signedIn(headers, "read", async (client, user) => {
        const business = await ownBusiness(client, user, businessId, false);
        const { rows } = await client.query<{ status: string }>(
          `SELECT ${viewColumns} ${viewFrom} WHERE mine.id=$2 AND p.status IN ('pending','confirmed')
           ORDER BY COALESCE(p.confirmed_at,p.requested_at) DESC,p.id LIMIT 300`,
          [user.id, business.id],
        );
        return {
          business: { id: business.id, title: business.title },
          confirmed: rows.filter((row) => row.status === "confirmed"),
          waiting: rows.filter((row) => row.status === "pending"),
        };
      });
    },

    /**
     * S4: proposes a partnership to another business. One open row a pair: my own pending
     * proposal again is the same row; one from the other side, or a confirmed one, is refused.
     */
    propose(headers: Headers, businessId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const value = read(() => readPartnershipInput(input));
        const business = await ownBusiness(client, user, businessId, true);
        if (value.partnerBusinessId === business.id)
          fail(400, "INVALID_REQUEST", "partnerBusinessId");
        // A partner the public does not see is as unknown as one that does not exist.
        const partner = (
          await client.query<{ ownerId: string }>(
            `SELECT b.owner_user_id AS "ownerId" FROM directory_business b
             JOIN auth_user u ON u.id=b.owner_user_id WHERE b.id=$1 AND ${publicBusinessWhere}`,
            [value.partnerBusinessId],
          )
        ).rows[0];
        if (!partner) return notFound();
        const open = (
          await client.query<{ id: string; mine: boolean }>(
            `SELECT id,(status='pending' AND requester_business_id=$1) AS mine FROM business_partnership
             WHERE status IN ('pending','confirmed')
               AND LEAST(buyer_business_id,supplier_business_id)=LEAST($1::uuid,$2::uuid)
               AND GREATEST(buyer_business_id,supplier_business_id)=GREATEST($1::uuid,$2::uuid)`,
            [business.id, value.partnerBusinessId],
          )
        ).rows[0];
        if (open)
          return open.mine ? { id: open.id, created: false } : fail(409, "PARTNERSHIP_EXISTS");
        // An owner confirming his own proposal would be recommending himself.
        if (partner.ownerId === user.id) fail(409, "SAME_OWNER");
        if (!business.published) fail(409, "BUSINESS_NOT_PUBLISHED");
        if (await contactBlocked(client, user.id, partner.ownerId)) return notFound();
        const pair = [business.id, value.partnerBusinessId].sort().join(":");
        for (const [key, windowSeconds, max] of [
          [`partnerships:propose:${user.id}`, 86_400, partnershipLimits.proposalsPerDay],
          [
            `partnerships:pair:${pair}`,
            partnershipLimits.pairDays * 86_400,
            partnershipLimits.proposalsPerPair,
          ],
        ] as const)
          if (!(await countAttempt(client, key, { windowSeconds, max })).allowed)
            fail(429, "TOO_MANY_REQUESTS");
        const supplier = value.role === "supplier";
        const partnershipId = randomUUID();
        // The other side proposing at the same moment loses to the unique index, not to a crash.
        const stored = await client.query(
          `INSERT INTO business_partnership(id,buyer_business_id,supplier_business_id,requester_business_id,items)
           VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
          [
            partnershipId,
            supplier ? value.partnerBusinessId : business.id,
            supplier ? business.id : value.partnerBusinessId,
            business.id,
            value.items,
          ],
        );
        if (!stored.rowCount) fail(409, "PARTNERSHIP_EXISTS");
        return { id: partnershipId, created: true };
      });
    },

    /** S5: one partnership, for the owner of either business. */
    read(headers: Headers, partnershipId: string) {
      return signedIn(headers, "read", async (client, user) => ({
        partnership: await view(client, user, id(partnershipId)),
      }));
    },

    /** S6: the named side confirms; the side that proposed is told by the trigger of 0113. */
    confirm: step("confirmed", namedSide, "status='confirmed',confirmed_at=now()"),
    /** S7: the named side declines; nobody is told and the row leaves both lists. */
    decline: step("declined", namedSide, "status='declined',closed_at=now()"),
    /** S8: "Podsjeti": the proposal is announced again, at most once in 24 hours. */
    remind: step(
      null,
      (row) => row.status === "pending" && row.requestedByMe,
      "reminded_at=now()",
      (row) => row.remindDue || fail(429, "REMIND_TOO_SOON"),
    ),
    /** S9: either side ends a confirmed one; the side that proposed may take a pending one back. */
    end: step(
      "ended",
      (row) => row.status === "confirmed" || (row.status === "pending" && row.requestedByMe),
      "status='ended',closed_at=now()",
    ),

    /** S10: one rating a side: `expectedVersion` 0 makes it, a later call changes it. */
    rate(headers: Headers, partnershipId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const value = read(() => readPartnerRatingInput(input));
        const row = await mine(client, user, partnershipId);
        if (row.status !== "confirmed") fail(409, "PARTNERSHIP_NOT_CONFIRMED");
        if (row.sameOwner) fail(409, "SAME_OWNER");
        const limit = await countAttempt(client, `partnerships:rate:${user.id}`, {
          windowSeconds: 3600,
          max: 30,
        });
        if (!limit.allowed) fail(429, "TOO_MANY_REQUESTS");
        const grades = [
          value.quality,
          value.reliability,
          value.delivery,
          value.communication,
          value.recommends,
          value.comment,
        ];
        const stored = value.expectedVersion
          ? await client.query(
              `UPDATE business_partner_rating r SET quality=$4,reliability=$5,delivery=$6,communication=$7,
                 recommends=$8,comment=$9,version=version+1,updated_at=now()
               WHERE partnership_id=$1 AND rater_business_id=$2 AND version=$3 RETURNING ${ratingJson} AS rating`,
              [row.id, row.mineId, value.expectedVersion, ...grades],
            )
          : await client.query(
              `INSERT INTO business_partner_rating AS r (partnership_id,rater_business_id,rated_business_id,
                 quality,reliability,delivery,communication,recommends,comment)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING ${ratingJson} AS rating`,
              [row.id, row.mineId, row.otherId, ...grades],
            );
        return { rating: stored.rows[0]?.rating ?? fail(409, "VERSION_CONFLICT") };
      });
    },

    /**
     * S11: the administration hides one rating after a report, or shows it again. Never a
     * delete. A hidden rating stops showing and counting, and its author is told in the bell.
     */
    adminHide(headers: Headers, input: unknown) {
      return signedIn(
        headers,
        "write",
        async (client) => {
          const body = read(() => jobObject(input, ["action", "partnershipId", "raterBusinessId"]));
          if (body.action !== "hide" && body.action !== "restore")
            fail(400, "INVALID_REQUEST", "action");
          for (const field of ["partnershipId", "raterBusinessId"] as const)
            if (typeof body[field] !== "string" || !jobUuid.test(body[field] as string))
              fail(400, "INVALID_REQUEST", field);
          const hide = body.action === "hide";
          const key = [body.partnershipId, body.raterBusinessId];
          const changed = await client.query(
            `UPDATE business_partner_rating SET hidden=$3
             WHERE partnership_id=$1 AND rater_business_id=$2 AND hidden<>$3`,
            [...key, hide],
          );
          if (!changed.rowCount) {
            const known = await client.query(
              "SELECT 1 FROM business_partner_rating WHERE partnership_id=$1 AND rater_business_id=$2",
              key,
            );
            return known.rowCount ? {} : notFound();
          }
          // The partnership's version moves so that this bell row is one of its own.
          if (hide)
            await client.query(
              `WITH moved AS (UPDATE business_partnership SET version=version+1 WHERE id=$1 RETURNING id,version)
               INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side)
               SELECT b.owner_user_id,'partnership',moved.id,moved.version,'hidden',b.id,true
               FROM directory_business b,moved WHERE b.id=$2
               ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING`,
              key,
            );
          return {};
        },
        true,
      );
    },
  };
}
export type PartnershipsService = ReturnType<typeof createPartnershipsService>;
