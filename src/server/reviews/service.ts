import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  anonymousReviewName,
  type OwnReview,
  type OwnReviewState,
  type ReviewCommand,
  type ReviewModerationPage,
  type ReviewPage,
  type ReviewPhoto,
  type ReviewSort,
  type ReviewTag,
  readOwnReviewState,
  readReviewModerationPage,
  readReviewPage,
  readReviewPhotos,
  reviewNameEmail,
  reviewPhotoSlots,
  reviewSorts,
} from "../../lib/reviews";
import {
  AccountAccessError,
  type AccountService,
  type AuthService,
  type CurrentAuthUser,
  getAccountService,
  getAuthService,
} from "../auth";
import { getAuthDatabasePool } from "../auth/service";
import { normalizeRasterImage, RasterImageError } from "../media/normalize-image";
import { queueModerationMail } from "../moderation/mail";
import { queueReviewNotice } from "../notice-mail";
import { reviewBusinessEligibility, reviewVisibility, reviewWithProof } from "./projection";
import { commandInput, fail, ReviewsAccessError, uuid } from "./validation";

type Session = { id: string; userId: string; token: string; expectedAccountId: string | null };
type Row = {
  id: string;
  business_id: string;
  /** NULL for a guest's review (migration 0072). */
  author_user_id: string | null;
  guest_email: string | null;
  guest_confirmed: boolean;
  rating: number;
  body: string;
  withdrawn: boolean;
  hidden: boolean;
  version: number;
  visit_date: string | null;
  tags: ReviewTag[];
};
/** The review row as this service reads it; the visit day as text, never as a JS date. */
const columns = `id,business_id,author_user_id,guest_email,guest_confirmed_at IS NOT NULL AS guest_confirmed,rating,body,withdrawn,hidden,version,to_char(visit_date,'YYYY-MM-DD') AS visit_date,tags`;
/** The photos of one review as JSON, by slot (migration 0118). */
const photosOf = (review: string) =>
  `(SELECT COALESCE(json_agg(json_build_object('slot',ph.slot,'version',ph.version,'width',ph.width,'height',ph.height) ORDER BY ph.slot),'[]'::json) FROM business_review_photo ph WHERE ph.review_id=${review})`;
/** "Najnovije", "Najbolje", "Najlošije": the two by rating fall back to the newest first. */
const listOrder: Record<ReviewSort, string> = {
  newest: "created_at DESC,id",
  best: "rating DESC,created_at DESC,id",
  worst: "rating ASC,created_at DESC,id",
};
/**
 * The author's name in SQL when the profile is not public: "Ime P." (lib/reviews.ts,
 * shortReviewName, does the same and runs again on the result). Both reads join auth_user as a.
 */
export const shortAuthorName = String.raw`COALESCE(CASE
  WHEN btrim(a.name) = '${anonymousReviewName}' OR a.name ~ '${reviewNameEmail.source}' THEN NULL
  WHEN btrim(a.name) ~ '\s' THEN split_part(regexp_replace(btrim(a.name),'\s+',' ','g'),' ',1)
    ||' '||upper(left(regexp_replace(btrim(a.name),'^.*\s',''),1))||'.'
  ELSE NULLIF(btrim(a.name),'') END,'${anonymousReviewName}')`;
/** A proof is a raster image the administration reads: normalized like every other upload. */
const proofImage = { width: 1600, height: 1200, fit: "inside", withoutEnlargement: true } as const;
export async function normalizedProof(bytes: Uint8Array) {
  try {
    return await normalizeRasterImage(bytes, proofImage);
  } catch (error) {
    if (error instanceof RasterImageError) throw new ReviewsAccessError(error.status, error.code);
    throw error;
  }
}
type Business = { id: string; owner_user_id: string; status: string };
type Query = Pick<PoolClient, "query">;
function eligible(user: CurrentAuthUser | undefined): asserts user is CurrentAuthUser {
  if (!user) fail(401, "AUTHENTICATION_REQUIRED");
  if (user.approval === "suspended") fail(403, "ACCOUNT_SUSPENDED");
  if (user.approval !== "approved") fail(403, "ACCOUNT_PENDING_APPROVAL");
  if (!user.emailVerified) fail(403, "EMAIL_NOT_VERIFIED");
  if (!["member", "owner"].includes(user.role)) fail(403, "ACCOUNT_ACCESS_DENIED");
}
async function safe<T>(body: () => Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    if (error instanceof ReviewsAccessError) throw error;
    if (error instanceof AccountAccessError) throw new ReviewsAccessError(error.status, error.code);
    throw new ReviewsAccessError(503, "REVIEWS_UNAVAILABLE");
  }
}
export async function transaction<T>(
  pool: Pool,
  body: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return safe(async () => {
    const client = await pool.connect();
    let begun = false,
      discard = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      begun = true;
      await client.query("SET LOCAL lock_timeout='1s'");
      await client.query("SET LOCAL statement_timeout='2s'");
      const result = await body(client);
      await client.query("COMMIT");
      begun = false;
      return result;
    } catch (error) {
      if (begun) {
        try {
          await client.query("ROLLBACK");
        } catch {
          discard = true;
        }
      }
      throw error;
    } finally {
      client.release(discard);
    }
  });
}
function own(
  row: Row | undefined,
  extra: { hiddenReason: string | null; proof: OwnReview["proof"]; photos: ReviewPhoto[] },
): OwnReview | null {
  return row
    ? {
        id: row.id,
        rating: row.rating,
        text: row.body,
        withdrawn: row.withdrawn,
        hidden: row.hidden,
        version: row.version,
        visitDate: row.visit_date,
        hiddenReason: row.hidden ? extra.hiddenReason : null,
        proof: extra.proof,
        tags: row.tags,
        photos: extra.photos,
      }
    : null;
}
async function business(query: Query, id: string, lock = false): Promise<Business> {
  const b = (
    await query.query<Business>(
      `SELECT id,owner_user_id,status FROM directory_business WHERE id=$1${lock ? " FOR UPDATE" : ""}`,
      [id],
    )
  ).rows[0];
  if (!b) fail(404, "BUSINESS_NOT_FOUND");
  return b;
}
async function publicBusiness(query: Query, id: string) {
  if (
    !(
      await query.query(
        `SELECT b.id FROM directory_business b JOIN auth_user o ON o.id=b.owner_user_id WHERE b.id=$1 AND ${reviewBusinessEligibility}`,
        [id],
      )
    ).rowCount
  )
    fail(404, "BUSINESS_NOT_FOUND");
}
async function authority(client: PoolClient, current: Session, otherIds: string[] = []) {
  const ids = [...new Set([current.userId, ...otherIds])].sort();
  const users = (
    await client.query<CurrentAuthUser>(
      'SELECT id,name,email,"emailVerified",role,approval FROM auth_user WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',
      [ids],
    )
  ).rows;
  const actor = users.find((u) => u.id === current.userId);
  eligible(actor);
  if (current.expectedAccountId !== null && current.expectedAccountId !== actor.id)
    fail(401, "ACCOUNT_IDENTITY_CHANGED");
  await freshSession(client, current);
  return actor;
}
async function freshSession(client: Query, current: Session) {
  const result = await client.query(
    'WITH locked AS MATERIALIZED (SELECT id,"expiresAt" FROM auth_session WHERE id=$1 AND "userId"=$2 AND token=$3 FOR UPDATE) SELECT id FROM locked WHERE "expiresAt">clock_timestamp()',
    [current.id, current.userId, current.token],
  );
  if (result.rowCount !== 1) fail(401, "AUTHENTICATION_REQUIRED");
}
async function receipt(
  client: Query,
  actor: string,
  key: string,
  intent: string,
): Promise<ReviewCommand | null> {
  const prior = (
    await client.query<ReviewCommand & { fingerprint: string }>(
      "SELECT fingerprint,review_id AS id,result_version AS version FROM business_review_command WHERE actor_user_id=$1 AND request_id=$2",
      [actor, key],
    )
  ).rows[0];
  if (!prior) return null;
  if (prior.fingerprint !== intent) fail(409, "IDEMPOTENCY_CONFLICT");
  return { id: prior.id, version: prior.version };
}
async function record(
  client: Query,
  actor: string,
  key: string,
  intent: string,
  action: string,
  before: Row | undefined,
  after: Row,
  reason: string | null,
): Promise<ReviewCommand> {
  await client.query(
    "INSERT INTO business_review_command(actor_user_id,request_id,fingerprint,review_id,result_version) VALUES($1,$2,$3,$4,$5)",
    [actor, key, intent, after.id, after.version],
  );
  await client.query(
    "INSERT INTO business_review_event(id,review_id,actor_user_id,action,previous_version,next_version,previous_rating,next_rating,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [
      randomUUID(),
      after.id,
      actor,
      action,
      before?.version ?? 0,
      after.version,
      before?.rating ?? null,
      after.rating,
      reason,
    ],
  );
  return { id: after.id, version: after.version };
}
/**
 * A removed review: its author is told why, by the e-mail of his account or the address the
 * guest confirmed. An unconfirmed guest review was never public; nobody is told.
 */
async function queueReviewRemoved(client: Query, review: Row) {
  if (review.author_user_id)
    await queueModerationMail(client, "review-removed", review.author_user_id, {
      reviewId: review.id,
    });
  else if (review.guest_email && review.guest_confirmed)
    await queueModerationMail(
      client,
      "review-removed",
      { email: review.guest_email },
      { reviewId: review.id },
    );
}
/**
 * Hides a review inside the caller's transaction, as the administration's "moderate" does: the
 * row's version goes up, a "hide" event keeps the reason and the author is told by e-mail. Used
 * when a reported review is removed (src/server/reviews/reports.ts). The caller is the
 * administration and has locked the business. Returns false when the review was hidden already.
 */
export async function hideReviewInTransaction(
  client: Query,
  actorId: string,
  reviewId: string,
  reason: string,
): Promise<boolean> {
  const before = (
    await client.query<Row>(`SELECT ${columns} FROM business_review WHERE id=$1 FOR UPDATE`, [
      reviewId,
    ])
  ).rows[0];
  if (!before) fail(404, "REVIEW_NOT_FOUND");
  if (before.hidden) return false;
  const after = (
    await client.query<Row>(
      `UPDATE business_review SET hidden=true,version=version+1,updated_at=now() WHERE id=$1 AND version=$2 RETURNING ${columns}`,
      [before.id, before.version],
    )
  ).rows[0];
  if (!after) fail(409, "VERSION_CONFLICT");
  await client.query(
    "INSERT INTO business_review_event(id,review_id,actor_user_id,action,previous_version,next_version,previous_rating,next_rating,reason) VALUES($1,$2,$3,'hide',$4,$5,$6,$7,$8)",
    [
      randomUUID(),
      after.id,
      actorId,
      before.version,
      after.version,
      before.rating,
      after.rating,
      reason,
    ],
  );
  await queueReviewRemoved(client, after);
  return true;
}
/**
 * One review each: what the member wrote as a guest under the same address stops counting once
 * she writes as a member, and keeps its row and history. `eligible` has seen that her address is
 * confirmed; the business is locked, so a guest's link opened meanwhile (guest.ts) waits.
 */
async function withdrawGuestReview(client: Query, businessId: string, actor: CurrentAuthUser) {
  await client.query(
    `WITH guest AS (
       UPDATE business_review SET withdrawn=true,version=version+1,updated_at=now()
       WHERE business_id=$1 AND guest_email=lower($2) AND author_user_id IS NULL
         AND guest_confirmed_at IS NOT NULL AND NOT withdrawn
       RETURNING id,version,rating)
     INSERT INTO business_review_event(id,review_id,actor_user_id,action,previous_version,next_version,previous_rating,next_rating)
     SELECT gen_random_uuid(),id,$3,'withdraw',version-1,version,rating,rating FROM guest`,
    [businessId, actor.email, actor.id],
  );
}
/** Stores or replaces a proof; once the administration decided, it stays as it was. */
export async function storeProof(
  client: Query,
  reviewId: string,
  image: { bytes: Buffer; mime: string; width: number; height: number },
) {
  const stored = await client.query(
    `INSERT INTO business_review_proof(review_id,bytes,mime,width,height) VALUES($1,$2,$3,$4,$5)
     ON CONFLICT (review_id) DO UPDATE SET bytes=EXCLUDED.bytes,mime=EXCLUDED.mime,width=EXCLUDED.width,
       height=EXCLUDED.height,uploaded_at=now() WHERE business_review_proof.decision IS NULL`,
    [reviewId, image.bytes, image.mime, image.width, image.height],
  );
  if (!stored.rowCount) fail(409, "PROOF_DECIDED");
}
/**
 * Deletes guest reviews with everything about them. History and receipts refer to a review
 * without cascading, so they go first; answer, link, proof, reports and mail cascade.
 */
export async function deleteGuestReviews(client: Query, ids: string[]) {
  if (!ids.length) return 0;
  await client.query("DELETE FROM business_review_event WHERE review_id=ANY($1::uuid[])", [ids]);
  await client.query("DELETE FROM business_review_command WHERE review_id=ANY($1::uuid[])", [ids]);
  return (
    (
      await client.query(
        "DELETE FROM business_review WHERE id=ANY($1::uuid[]) AND author_user_id IS NULL",
        [ids],
      )
    ).rowCount ?? 0
  );
}
export function createReviewsService({
  accounts,
  auth,
  pool,
}: {
  accounts: AccountService;
  auth: AuthService;
  pool: Pool;
}) {
  async function session(headers: Headers): Promise<Session> {
    return safe(async () => {
      const expectedAccountId = headers.get("X-AhiBizz-Account-ID");
      if (expectedAccountId !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(expectedAccountId))
        fail(400, "INVALID_REVIEW_INPUT");
      const identity = await accounts.read(headers),
        value = await auth.api.getSession({
          headers,
          query: { disableCookieCache: true, disableRefresh: true },
        });
      if (!value?.session || value.session.userId !== identity.id || value.user.id !== identity.id)
        fail(401, "AUTHENTICATION_REQUIRED");
      return {
        id: value.session.id,
        userId: value.session.userId,
        token: value.session.token,
        expectedAccountId,
      };
    });
  }
  async function mutate(
    headers: Headers,
    target: string,
    input: unknown,
    action: "save" | "withdraw" | "moderate",
  ) {
    const id = uuid(target),
      v = commandInput(input, action),
      current = await session(headers);
    const intent = createHash("sha256")
      .update(JSON.stringify({ action, id, ...v }))
      .digest("hex");
    return transaction(pool, async (client) => {
      const review =
        action === "moderate"
          ? (await client.query<Row>(`SELECT ${columns} FROM business_review WHERE id=$1`, [id]))
              .rows[0]
          : undefined;
      if (action === "moderate" && !review) fail(404, "REVIEW_NOT_FOUND");
      const businessId = review?.business_id ?? id,
        first = await business(client, businessId);
      const actor = await authority(client, current, [first.owner_user_id]);
      if (action === "moderate" && actor.role !== "owner") fail(403, "OWNER_REQUIRED");
      const b = await business(client, businessId, true);
      if (b.owner_user_id !== first.owner_user_id) fail(409, "VERSION_CONFLICT");
      if (action !== "moderate") {
        await publicBusiness(client, businessId);
        if (action === "save" && b.owner_user_id === actor.id) fail(403, "OWN_BUSINESS_REVIEW");
      }
      await freshSession(client, current);
      const prior = await receipt(client, actor.id, v.idempotencyKey, intent);
      if (prior) return prior;
      const before = (
        await client.query<Row>(
          action === "moderate"
            ? `SELECT ${columns} FROM business_review WHERE id=$1 FOR UPDATE`
            : `SELECT ${columns} FROM business_review WHERE business_id=$1 AND author_user_id=$2 FOR UPDATE`,
          action === "moderate" ? [id] : [businessId, actor.id],
        )
      ).rows[0];
      await freshSession(client, current);
      if ((before?.version ?? 0) !== v.expectedVersion) fail(409, "VERSION_CONFLICT");
      if (action === "save" && before?.hidden) fail(403, "REVIEW_HIDDEN");
      let after: Row | undefined;
      if (action === "save") {
        if (before)
          after = (
            await client.query<Row>(
              `UPDATE business_review SET rating=$2,body=$3,visit_date=$5::date,tags=COALESCE($6::text[],tags),withdrawn=false,version=version+1,updated_at=now() WHERE id=$1 AND version=$4 RETURNING ${columns}`,
              [before.id, v.rating, v.text, v.expectedVersion, v.visitDate, v.tags ?? null],
            )
          ).rows[0];
        else
          after = (
            await client.query<Row>(
              `INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,tags,version) VALUES($1,$2,$3,$4,$5,$6::date,COALESCE($7::text[],'{}'),1) RETURNING ${columns}`,
              [randomUUID(), businessId, actor.id, v.rating, v.text, v.visitDate, v.tags ?? null],
            )
          ).rows[0];
      } else {
        if (!before) fail(404, "REVIEW_NOT_FOUND");
        if (action === "withdraw" && before.withdrawn) fail(409, "REVIEW_ALREADY_WITHDRAWN");
        if (action === "moderate" && before.hidden === v.hidden) fail(409, "REVIEW_UNCHANGED");
        after = (
          await client.query<Row>(
            action === "withdraw"
              ? `UPDATE business_review SET withdrawn=true,version=version+1,updated_at=now() WHERE id=$1 AND version=$2 RETURNING ${columns}`
              : `UPDATE business_review SET hidden=$3,version=version+1,updated_at=now() WHERE id=$1 AND version=$2 RETURNING ${columns}`,
            action === "withdraw"
              ? [before.id, v.expectedVersion]
              : [before.id, v.expectedVersion, v.hidden],
          )
        ).rows[0];
      }
      if (!after) fail(409, "VERSION_CONFLICT");
      if (action === "save") await withdrawGuestReview(client, businessId, actor);
      if (action === "save" && !before) await queueReviewNotice(client, after.id);
      if (action === "moderate" && v.hidden) await queueReviewRemoved(client, after);
      return record(
        client,
        actor.id,
        v.idempotencyKey,
        intent,
        action === "moderate" ? (v.hidden ? "hide" : "restore") : action,
        before,
        after,
        action === "moderate" ? (v.reason as string) : null,
      );
    });
  }
  return {
    async moderationList(headers: Headers, page = 1): Promise<ReviewModerationPage> {
      if (!Number.isInteger(page) || page < 1 || page > 1000) fail(400, "INVALID_REVIEW_INPUT");
      const current = await session(headers);
      return transaction(pool, async (client) => {
        const actor = await authority(client, current);
        if (actor.role !== "owner") fail(403, "OWNER_REQUIRED");
        const rows = (
          await client.query(
            `SELECT r.id,r.rating,r.body AS text,r.created_at AS "createdAt",r.updated_at AS "updatedAt",r.business_id AS "businessId",b.title AS "businessTitle",r.version,r.hidden,r.withdrawn,to_char(r.visit_date,'YYYY-MM-DD') AS "visitDate",${reviewWithProof} AS "withProof",CASE WHEN r.author_user_id IS NULL THEN json_build_object('confirmed',r.guest_confirmed_at IS NOT NULL) ELSE NULL END AS guest,(SELECT json_build_object('decision',proof.decision) FROM business_review_proof proof WHERE proof.review_id=r.id) AS proof,CASE WHEN r.author_user_id IS NULL THEN json_build_object('id',NULL,'name',r.guest_name,'photoVersion',NULL,'guest',true) ELSE json_build_object('id',CASE WHEN p.is_public AND a.approval='approved' AND a."emailVerified" THEN a.id ELSE NULL END,'name',CASE WHEN p.is_public AND a.approval='approved' AND a."emailVerified" THEN a.name ELSE ${shortAuthorName} END,'photoVersion',CASE WHEN p.is_public AND a.approval='approved' AND a."emailVerified" THEN photo.version ELSE NULL END) END AS author FROM business_review r JOIN directory_business b ON b.id=r.business_id LEFT JOIN auth_user a ON a.id=r.author_user_id LEFT JOIN personal_profile p ON p.user_id=a.id LEFT JOIN personal_profile_image photo ON photo.user_id=a.id AND photo.kind='photo' ORDER BY r.updated_at DESC,r.id LIMIT 21 OFFSET $1`,
            [(page - 1) * 20],
          )
        ).rows;
        return readReviewModerationPage({
          items: rows.slice(0, 20).map((row) => ({
            ...row,
            createdAt: (row.createdAt as Date).toISOString(),
            updatedAt: (row.updatedAt as Date).toISOString(),
          })),
          page,
          hasMore: rows.length > 20,
          accountId: actor.id,
        });
      });
    },
    async authenticate(headers: Headers) {
      const current = await session(headers);
      return transaction(pool, async (client) => {
        const actor = await authority(client, current);
        return { id: actor.id };
      });
    },
    async list(businessId: string, page = 1, sort: ReviewSort = "newest"): Promise<ReviewPage> {
      const id = uuid(businessId);
      if (!Number.isInteger(page) || page < 1 || page > 1000 || !reviewSorts.includes(sort))
        fail(400, "INVALID_REVIEW_INPUT");
      return transaction(pool, async (client) => {
        // One statement snapshot binds visible items, eligibility and aggregate together.
        const result = (
          await client.query<{ result: ReviewPage | null }>(
            `WITH target AS MATERIALIZED (SELECT b.id,b.owner_user_id FROM directory_business b JOIN auth_user o ON o.id=b.owner_user_id WHERE b.id=$1 AND ${reviewBusinessEligibility}), visible AS MATERIALIZED (SELECT r.id,r.rating,r.body,r.tags,r.created_at,r.updated_at,to_char(r.visit_date,'YYYY-MM-DD') AS visit_day,${reviewWithProof} AS with_proof,r.author_user_id IS NULL AS by_guest,CASE WHEN p.is_public THEN a.id ELSE NULL END AS person_id,CASE WHEN r.author_user_id IS NULL THEN r.guest_name WHEN p.is_public THEN a.name ELSE ${shortAuthorName} END AS author_name,CASE WHEN p.is_public THEN photo.version ELSE NULL END AS photo_version FROM business_review r JOIN target b ON b.id=r.business_id LEFT JOIN auth_user a ON a.id=r.author_user_id LEFT JOIN personal_profile p ON p.user_id=a.id LEFT JOIN personal_profile_image photo ON photo.user_id=a.id AND photo.kind='photo' WHERE ${reviewVisibility}), selected AS (SELECT *,row_number() OVER (ORDER BY ${listOrder[sort]}) AS n FROM visible ORDER BY n LIMIT 21 OFFSET $2) SELECT CASE WHEN EXISTS(SELECT 1 FROM target) THEN json_build_object('items',COALESCE((SELECT json_agg(item ORDER BY n) FROM (SELECT n,json_build_object('id',id,'rating',rating,'text',body,'createdAt',created_at,'updatedAt',updated_at,'visitDate',visit_day,'withProof',with_proof,'tags',to_json(tags),'photos',${photosOf("selected.id")},'author',CASE WHEN by_guest THEN json_build_object('id',NULL,'name',author_name,'photoVersion',NULL,'guest',true) ELSE json_build_object('id',person_id,'name',author_name,'photoVersion',photo_version) END) AS item FROM selected ORDER BY n LIMIT 20) s),'[]'::json),'page',$3::integer,'hasMore',(SELECT count(*)>20 FROM selected),'summary',(SELECT json_build_object('count',count(*)::integer,'sum',COALESCE(sum(rating),0)::integer,'byRating',json_build_object('1',count(*) FILTER (WHERE rating=1),'2',count(*) FILTER (WHERE rating=2),'3',count(*) FILTER (WHERE rating=3),'4',count(*) FILTER (WHERE rating=4),'5',count(*) FILTER (WHERE rating=5))) FROM visible)) ELSE NULL END AS result`,
            [id, (page - 1) * 20, page],
          )
        ).rows[0]?.result;
        if (!result) fail(404, "BUSINESS_NOT_FOUND");
        return readReviewPage(result);
      });
    },
    async own(headers: Headers, businessId: string): Promise<OwnReviewState> {
      const id = uuid(businessId),
        current = await session(headers);
      return transaction(pool, async (client) => {
        const first = await business(client, id),
          actor = await authority(client, current, [first.owner_user_id]);
        const b = await business(client, id, true);
        if (first.owner_user_id !== b.owner_user_id) fail(409, "VERSION_CONFLICT");
        await publicBusiness(client, id);
        const row = (
          await client.query<Row>(
            `SELECT ${columns} FROM business_review WHERE business_id=$1 AND author_user_id=$2`,
            [id, actor.id],
          )
        ).rows[0];
        const extra = row
          ? (
              await client.query<{
                reason: string | null;
                decision: string | null;
                proof: boolean;
                photos: ReviewPhoto[];
              }>(
                `SELECT (SELECT e.reason FROM business_review_event e WHERE e.review_id=$1 AND e.action='hide' ORDER BY e.next_version DESC LIMIT 1) AS reason,
                        p.decision, p.review_id IS NOT NULL AS proof, ${photosOf("$1")} AS photos
                 FROM (SELECT 1) one LEFT JOIN business_review_proof p ON p.review_id=$1`,
                [row.id],
              )
            ).rows[0]
          : undefined;
        return readOwnReviewState({
          accountId: actor.id,
          canReview: b.owner_user_id !== actor.id,
          review: own(row, {
            hiddenReason: extra?.reason ?? null,
            proof: extra?.proof
              ? ((extra.decision as "accepted" | "rejected" | null) ?? "pending")
              : null,
            photos: extra?.photos ?? [],
          }),
        });
      });
    },
    /**
     * A member adds or replaces the proof of his own review (a receipt or a photo), until the
     * administration has decided on it. Only the administration ever sees it.
     */
    async memberProof(headers: Headers, reviewId: string, bytes: Uint8Array) {
      const id = uuid(reviewId),
        current = await session(headers),
        image = await normalizedProof(bytes);
      return transaction(pool, async (client) => {
        const actor = await authority(client, current);
        const review = (
          await client.query<{ id: string }>(
            "SELECT id FROM business_review WHERE id=$1 AND author_user_id=$2 AND NOT withdrawn FOR UPDATE",
            [id, actor.id],
          )
        ).rows[0];
        if (!review) fail(404, "REVIEW_NOT_FOUND");
        await storeProof(client, id, image);
        return { stored: true as const };
      });
    },
    /**
     * A member puts a photo into one of the three slots of his own review, or takes one out
     * (`bytes` null). Public with the review at once; a hidden or withdrawn review holds none
     * (trigger business_review_photo_drop, migration 0118). The review's version does not move.
     */
    async memberPhoto(headers: Headers, reviewId: string, slot: number, bytes: Uint8Array | null) {
      const id = uuid(reviewId);
      if (!Number.isInteger(slot) || slot < 1 || slot > reviewPhotoSlots)
        fail(400, "INVALID_REVIEW_INPUT");
      const current = await session(headers),
        image = bytes && (await normalizedProof(bytes));
      return transaction(pool, async (client) => {
        const actor = await authority(client, current);
        const review = (
          await client.query<{ hidden: boolean }>(
            "SELECT hidden FROM business_review WHERE id=$1 AND author_user_id=$2 AND NOT withdrawn FOR UPDATE",
            [id, actor.id],
          )
        ).rows[0];
        if (!review) fail(404, "REVIEW_NOT_FOUND");
        if (image) {
          if (review.hidden) fail(403, "REVIEW_HIDDEN");
          await client.query(
            `INSERT INTO business_review_photo(review_id,slot,bytes,width,height) VALUES($1,$2,$3,$4,$5)
             ON CONFLICT (review_id,slot) DO UPDATE SET bytes=EXCLUDED.bytes,width=EXCLUDED.width,
               height=EXCLUDED.height,version=nextval('business_review_photo_version'),uploaded_at=now()`,
            [id, slot, image.bytes, image.width, image.height],
          );
        } else
          await client.query("DELETE FROM business_review_photo WHERE review_id=$1 AND slot=$2", [
            id,
            slot,
          ]);
        return readReviewPhotos(
          (await client.query(`SELECT ${photosOf("$1")} AS photos`, [id])).rows[0],
        );
      });
    },
    /** A review's photo for everyone, only while the review itself is publicly listed. */
    async photo(reviewId: string, slot: number) {
      const id = uuid(reviewId);
      return transaction(pool, async (client) => {
        const row = (
          await client.query<{ bytes: Buffer; version: number }>(
            `SELECT ph.bytes,ph.version FROM business_review_photo ph JOIN business_review r ON r.id=ph.review_id
             JOIN directory_business b ON b.id=r.business_id JOIN auth_user o ON o.id=b.owner_user_id
             LEFT JOIN auth_user a ON a.id=r.author_user_id
             WHERE ph.review_id=$1 AND ph.slot=$2 AND ${reviewBusinessEligibility} AND ${reviewVisibility}`,
            [id, slot],
          )
        ).rows[0];
        if (!row) fail(404, "PHOTO_NOT_FOUND");
        return row;
      });
    },
    /** The proof image, for the administration. */
    async proofImage(headers: Headers, reviewId: string) {
      const id = uuid(reviewId),
        current = await session(headers);
      return transaction(pool, async (client) => {
        const actor = await authority(client, current);
        if (actor.role !== "owner") fail(403, "OWNER_REQUIRED");
        const row = (
          await client.query<{ bytes: Buffer; mime: string }>(
            "SELECT bytes,mime FROM business_review_proof WHERE review_id=$1",
            [id],
          )
        ).rows[0];
        if (!row) fail(404, "PROOF_NOT_FOUND");
        return row;
      });
    },
    /** The administration accepts ("Uz dokaz") or rejects a proof; a decision is final. */
    async decideProof(headers: Headers, reviewId: string, accepted: boolean) {
      const id = uuid(reviewId),
        current = await session(headers);
      return transaction(pool, async (client) => {
        const actor = await authority(client, current);
        if (actor.role !== "owner") fail(403, "OWNER_REQUIRED");
        const row = (
          await client.query<{ decision: string | null }>(
            "SELECT decision FROM business_review_proof WHERE review_id=$1 FOR UPDATE",
            [id],
          )
        ).rows[0];
        if (!row) fail(404, "PROOF_NOT_FOUND");
        const decision = accepted ? "accepted" : "rejected";
        if (row.decision === decision) return { decision };
        if (row.decision) fail(409, "PROOF_DECIDED");
        await client.query(
          "UPDATE business_review_proof SET decision=$2,decided_by=$3,decided_at=now() WHERE review_id=$1",
          [id, decision, actor.id],
        );
        return { decision };
      });
    },
    /**
     * Deletes a guest's review on the guest's request (a guest review belongs to no account, so
     * erasure never reaches it): its history, answer, link, proof, reports and mail go with it.
     */
    async deleteGuest(headers: Headers, reviewId: string) {
      const id = uuid(reviewId),
        current = await session(headers);
      return transaction(pool, async (client) => {
        const actor = await authority(client, current);
        if (actor.role !== "owner") fail(403, "OWNER_REQUIRED");
        const row = (
          await client.query<{ guest: boolean }>(
            "SELECT author_user_id IS NULL AS guest FROM business_review WHERE id=$1 FOR UPDATE",
            [id],
          )
        ).rows[0];
        if (!row) fail(404, "REVIEW_NOT_FOUND");
        if (!row.guest) fail(409, "REVIEW_NOT_GUEST");
        await deleteGuestReviews(client, [id]);
        return { deleted: true as const };
      });
    },
    save: (headers: Headers, id: string, input: unknown) => mutate(headers, id, input, "save"),
    withdraw: (headers: Headers, id: string, input: unknown) =>
      mutate(headers, id, input, "withdraw"),
    moderate: (headers: Headers, id: string, input: unknown) =>
      mutate(headers, id, input, "moderate"),
  };
}
export type ReviewsService = ReturnType<typeof createReviewsService>;
let shared: ReviewsService | undefined;
export function getReviewsService(): ReviewsService | null {
  if (shared) return shared;
  const accounts = getAccountService(),
    auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!accounts || !auth || !pool) return null;
  shared = createReviewsService({ accounts, auth, pool });
  return shared;
}
