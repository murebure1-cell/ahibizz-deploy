import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  type OwnQuestion,
  type SupportSubject,
  supportAnswerLimit,
  supportTarget,
  type VerificationRequestState,
  verificationRequestsOpen,
} from "../lib/support-requests";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";
import { queueNotice } from "./notice-mail";
import { publicReelForViewer, reportableReelComment } from "./reels/service";
import { reviewBusinessEligibility, reviewVisibility } from "./reviews/projection";

const reportUuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const requestUuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const reportTargetQueries = {
  person: `SELECT 1 FROM auth_user a JOIN personal_profile p ON p.user_id=a.id
    WHERE a.id=$1 AND p.is_public AND a.approval='approved' AND a."emailVerified"=true
      AND a.role IN ('member','owner')`,
  business: `SELECT 1 FROM directory_business b JOIN auth_user o ON o.id=b.owner_user_id
    WHERE b.id=$1 AND ${reviewBusinessEligibility}`,
  review: `SELECT 1 FROM business_review r JOIN directory_business b ON b.id=r.business_id
    JOIN auth_user o ON o.id=b.owner_user_id LEFT JOIN auth_user a ON a.id=r.author_user_id
    WHERE r.id=$1 AND ${reviewBusinessEligibility} AND ${reviewVisibility}`,
  reel: `SELECT 1 ${publicReelForViewer}`,
  // A comment under a Reel the reporter can see (migration 0122).
  reel_comment: reportableReelComment,
  // The owner's "Piši podršci" on a warning of his own business (migration 0071).
  warning: `SELECT 1 FROM business_warning w JOIN directory_business b ON b.id=w.business_id
    WHERE w.id=$1 AND b.owner_user_id=$2`,
  // Poslovi (migration 0112): an ad the public can read; a job profile others can see.
  job_ad: `SELECT 1 FROM job_ad a JOIN directory_business b ON b.id=a.business_id
    JOIN auth_user o ON o.id=b.owner_user_id
    WHERE a.id=$1 AND a.closed_at IS NULL AND a.hidden_at IS NULL AND a.expires_at > now()
      AND ${reviewBusinessEligibility}`,
  // Visible to members, or sent to the reporter with an application to an ad of his.
  job_profile: `SELECT 1 FROM job_profile p WHERE p.user_id=$1 AND p.user_id<>$2 AND (p.visible
    OR EXISTS (SELECT 1 FROM job_application ja JOIN job_ad a ON a.id=ja.ad_id
      JOIN directory_business b ON b.id=a.business_id
      WHERE ja.user_id=p.user_id AND b.owner_user_id=$2 AND ja.status<>'withdrawn'))`,
  // Saradnje (migration 0113): a partner rating the public can read ("<partnership>_<rater>").
  partner_rating: `SELECT 1 FROM business_partner_rating pr
    JOIN business_partnership p ON p.id=pr.partnership_id
    WHERE pr.partnership_id=split_part($1,'_',1)::uuid AND pr.rater_business_id=split_part($1,'_',2)::uuid
      AND p.status='confirmed' AND NOT pr.hidden`,
  // Blocking keeps the history accessible to existing participants for reporting.
  conversation: `SELECT 1 FROM message_thread t
    JOIN message_thread_member own ON own.thread_id=t.id AND own.user_id=$2
    JOIN message_thread_member peer ON peer.thread_id=t.id
      AND peer.user_id=CASE WHEN t.left_user_id=$2 THEN t.right_user_id ELSE t.left_user_id END
    WHERE t.id=$1 AND $2 IN (t.left_user_id,t.right_user_id)
      AND (t.kind='person' OR EXISTS (
        SELECT 1 FROM directory_business b WHERE b.id=t.business_id AND b.owner_user_id=t.right_user_id
      ))`,
} as const;

export type OpenSupportRequest = {
  id: string;
  subject: SupportSubject;
  reference: string;
  details: string;
  /** Who asks or reports: the account, its e-mail and name, and since when it exists. */
  actorId: string;
  email: string;
  name: string;
  registeredAt: Date;
  createdAt: Date;
  /** What a report is about when it has a name of its own: the person, the business, the other side. */
  about: { id: string; name: string } | null;
  /** For a warning: the business title and the warning number, shown instead of its id. */
  warning: { title: string; sequence: number } | null;
  /** For a reported review: its business, stars and text, shown instead of its id. */
  review: { businessId: string; title: string; rating: number; text: string } | null;
  /** For a reported job ad or job profile: what was written, shown instead of its id. */
  job: { title: string; text: string | null; adId: string | null; hidden: boolean } | null;
  /** For a reported partner rating: who rated whom and the comment, shown instead of its id. */
  partnerRating: {
    title: string;
    text: string | null;
    partnershipId: string;
    raterBusinessId: string;
    hidden: boolean;
  } | null;
  /** For a reported Reel comment: where it stands and what it says; null once it is removed. */
  reelComment: { title: string; text: string; reelId: string; commentId: string } | null;
};
type Query = Pick<PoolClient, "query">;
async function verificationState(
  client: Query,
  user: string,
  open: boolean,
): Promise<VerificationRequestState> {
  const row = (
    await client.query<Omit<VerificationRequestState, "state" | "open">>(
      `SELECT u.profile_verified AS verified, u."emailVerified" AS "emailVerified",
         (SELECT count(*)::int FROM directory_business b
           WHERE b.owner_user_id=u.id AND b.deleted_at IS NULL AND b.status='published') AS businesses,
         (SELECT to_char(r.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
            FROM support_request r WHERE r.actor_id=u.id AND r.subject='verification'
             AND r.resolved_at IS NULL) AS "requestedAt"
       FROM auth_user u WHERE u.id=$1`,
      [user],
    )
  ).rows[0];
  if (!row) throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
  // A verified profile has nothing waiting, whatever is still in the queue.
  const requestedAt = row.verified ? null : row.requestedAt;
  return {
    open,
    state: row.verified ? "verified" : requestedAt ? "waiting" : "none",
    requestedAt,
    emailVerified: row.emailVerified,
    verified: row.verified,
    businesses: row.businesses,
  };
}

export function createSupportRequests(
  auth: AuthService,
  pool: Pool,
  verificationOpen: boolean = verificationRequestsOpen,
) {
  const access = createAccountAccess(auth);
  return {
    /** The board "Verifikacija": where the signed-in account stands. */
    async verification(headers: Headers): Promise<VerificationRequestState> {
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, current, false, "read");
        return verificationState(client, actor.id, verificationOpen);
      });
    },
    /**
     * "Zatraži verifikaciju": one open request for the administration. It grants nothing and
     * costs nothing; the decision stays /api/admin/verification. `created` is false when a
     * request already waited.
     */
    async requestVerification(
      headers: Headers,
    ): Promise<{ verification: VerificationRequestState; created: boolean }> {
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        // The account's own row is locked here, so two taps write one request.
        const actor = await access.authority(client, current);
        const before = await verificationState(client, actor.id, verificationOpen);
        if (before.verified) throw new AccountAccessError(409, "ALREADY_VERIFIED");
        if (before.state === "waiting") return { verification: before, created: false };
        if (!verificationOpen) throw new AccountAccessError(409, "VERIFICATION_NOT_OPEN");
        const recent = await client.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM support_request WHERE actor_id=$1 AND subject='verification' AND created_at > now() - interval '30 days'",
          [actor.id],
        );
        if ((recent.rows[0]?.count ?? 0) >= 3)
          throw new AccountAccessError(429, "TOO_MANY_REQUESTS");
        await client.query(
          "INSERT INTO support_request(id,actor_id,subject,reference,details) VALUES($1,$2,'verification',$2,'')",
          [randomUUID(), actor.id],
        );
        return {
          verification: await verificationState(client, actor.id, verificationOpen),
          created: true,
        };
      });
    },
    async submit(headers: Headers, subject: unknown, reference: unknown, details: unknown) {
      const target = supportTarget(subject, reference);
      if (
        !target ||
        typeof details !== "string" ||
        details.length > 800 ||
        (target.subject !== "deletion" && !details.trim())
      )
        throw new AccountAccessError(400, "INVALID_REQUEST");
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, current);
        const subject = target.subject;
        const uuidTarget =
          subject === "business" ||
          subject === "review" ||
          subject === "conversation" ||
          subject === "reel" ||
          subject === "reel_comment" ||
          subject === "warning" ||
          subject === "job_ad";
        const canonical =
          subject === "reel" ||
          subject === "reel_comment" ||
          subject === "warning" ||
          subject === "job_ad" ||
          subject === "partner_rating" ||
          (uuidTarget && reportUuid.test(target.reference));
        const reference = canonical ? target.reference.toLowerCase() : target.reference;
        const existing = await client.query(
          `SELECT id FROM support_request WHERE actor_id=$1 AND subject=$2
            AND ${canonical ? "lower(reference)" : "reference"}=$3
            AND (subject='help' OR resolved_at IS NULL)`,
          [actor.id, subject, reference],
        );
        if (existing.rowCount) return;
        if (subject !== "deletion") {
          const recent = await client.query(
            "SELECT count(*)::int AS count FROM support_request WHERE actor_id=$1 AND subject<>'deletion' AND created_at > now() - interval '1 day'",
            [actor.id],
          );
          if (recent.rows[0].count >= 10) throw new AccountAccessError(429, "TOO_MANY_REQUESTS");
        }
        if (subject !== "help" && subject !== "deletion") {
          if (uuidTarget && !canonical)
            throw new AccountAccessError(404, "REPORT_TARGET_UNAVAILABLE");
          const visible = await client.query(
            reportTargetQueries[subject],
            subject === "conversation" ||
              subject === "reel" ||
              subject === "reel_comment" ||
              subject === "warning" ||
              subject === "job_profile"
              ? [reference, actor.id]
              : [reference],
          );
          if (!visible.rowCount) throw new AccountAccessError(404, "REPORT_TARGET_UNAVAILABLE");
        }
        const requestId = randomUUID();
        await client.query(
          "INSERT INTO support_request(id,actor_id,subject,reference,details) VALUES($1,$2,$3,$4,$5)",
          [requestId, actor.id, subject, reference, subject === "deletion" ? "" : details.trim()],
        );
        // "Primili smo tvoj zahtjev" to the person who wrote (migration 0077).
        await queueNotice(client, "support-received", actor.id, { supportRequestId: requestId });
      });
    },
    /** The open requests, newest first, 30 a page; with `id` only that one, while it is open. */
    async pending(headers: Headers, page: number, id: string | null = null) {
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, current, true, "read");
        const result = await client.query<OpenSupportRequest>(
          `SELECT r.id,r.subject,r.reference,r.details,r.created_at AS "createdAt",
             u.id AS "actorId",u.name,u.email,u."createdAt" AS "registeredAt",
             CASE WHEN r.subject IN ('person','job_profile') THEN
               (SELECT json_build_object('id',p.id,'name',p.name) FROM auth_user p WHERE p.id=r.reference)
             WHEN r.subject='business' THEN
               (SELECT json_build_object('id',b.id,'name',b.title)
                FROM directory_business b WHERE b.id::text=lower(r.reference))
             WHEN r.subject='conversation' THEN
               (SELECT json_build_object('id',p.id,'name',p.name) FROM message_thread t JOIN auth_user p
                  ON p.id=CASE WHEN t.left_user_id=r.actor_id THEN t.right_user_id ELSE t.left_user_id END
                WHERE t.id::text=lower(r.reference)) END AS about,
             (SELECT json_build_object('title',b.title,'sequence',w.sequence)
              FROM business_warning w JOIN directory_business b ON b.id=w.business_id
              WHERE r.subject='warning' AND w.id::text=r.reference) AS warning,
             (SELECT json_build_object('businessId',rv.business_id,'title',b.title,
                'rating',rv.rating,'text',left(rv.body,400))
              FROM business_review rv JOIN directory_business b ON b.id=rv.business_id
              WHERE r.subject='review' AND rv.id::text=lower(r.reference)) AS review,
             COALESCE(
              (SELECT json_build_object('title',b.title || ' · ' || a.title,'text',left(a.description,400),
                 'adId',a.id,'hidden',a.hidden_at IS NOT NULL)
               FROM job_ad a JOIN directory_business b ON b.id=a.business_id
               WHERE r.subject='job_ad' AND a.id::text=r.reference),
              (SELECT json_build_object('title',p.headline || ' · ' || p.city,'text',p.about,
                 'adId',NULL,'hidden',false)
               FROM job_profile p WHERE r.subject='job_profile' AND p.user_id=r.reference)) AS job,
             (SELECT json_build_object('title',rater.title || ' → ' || rated.title,'text',pr.comment,
                'partnershipId',pr.partnership_id,'raterBusinessId',pr.rater_business_id,'hidden',pr.hidden)
              FROM business_partner_rating pr
              JOIN directory_business rater ON rater.id=pr.rater_business_id
              JOIN directory_business rated ON rated.id=pr.rated_business_id
              WHERE r.subject='partner_rating' AND pr.partnership_id::text=split_part(r.reference,'_',1)
                AND pr.rater_business_id::text=split_part(r.reference,'_',2)) AS "partnerRating",
             (SELECT json_build_object('title',b.title || ' · ' || rl.title,'text',c.body,
                'reelId',c.reel_id,'commentId',c.id)
              FROM business_reel_comment c JOIN business_reel rl ON rl.id=c.reel_id
              JOIN directory_business b ON b.id=rl.business_id
              WHERE r.subject='reel_comment' AND c.id::text=r.reference) AS "reelComment"
           FROM support_request r JOIN auth_user u ON u.id=r.actor_id
           WHERE r.resolved_at IS NULL AND ($2::uuid IS NULL OR r.id=$2)
           ORDER BY r.created_at DESC,r.id LIMIT 31 OFFSET $1`,
          [page * 30, id],
        );
        return {
          requests: result.rows.slice(0, 30),
          more: result.rows.length > 30,
          operatorId: operator.id,
        };
      });
    },
    /**
     * "Pošalji i zatvori": the administration's words to a question sent through Pomoć. They stay
     * with it and go to the person by e-mail and among the notifications (migration 0134).
     */
    async answer(headers: Headers, id: string, words: unknown) {
      const text = typeof words === "string" ? words.replace(/\r\n?/g, "\n").trim() : "";
      if (!requestUuid.test(id) || !text || text.length > supportAnswerLimit || text.includes("\0"))
        throw new AccountAccessError(400, "INVALID_REQUEST");
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, current, true);
        const answered = await client.query<{ actor: string }>(
          `UPDATE support_request SET answer=$3,resolved_at=now(),resolved_by=$1
           WHERE id=$2 AND subject='help' AND resolved_at IS NULL RETURNING actor_id AS actor`,
          [operator.id, id, text],
        );
        const recipient = answered.rows[0]?.actor;
        if (!recipient) {
          // The same answer sent again after a lost reply is already with the person.
          const sent = await client.query(
            "SELECT 1 FROM support_request WHERE id=$1 AND answer=$2",
            [id, text],
          );
          if (!sent.rowCount) throw new AccountAccessError(409, "REQUEST_CHANGED");
          return;
        }
        await client.query(
          "INSERT INTO account_activity(recipient_id,kind,subject_id,version,action) VALUES($1,'support',$2,1,'reply')",
          [recipient, id],
        );
        await queueNotice(client, "support-answered", recipient, { supportRequestId: id });
      });
    },
    /** "Moja pitanja": what the signed-in person asked through Pomoć and what came back. */
    async own(headers: Headers): Promise<OwnQuestion[]> {
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, current, false, "read");
        const { rows } = await client.query<OwnQuestion>(
          `SELECT id,reference,details,answer,created_at AS "askedAt",resolved_at AS "closedAt"
           FROM support_request WHERE actor_id=$1 AND subject='help'
           ORDER BY created_at DESC,id LIMIT 100`,
          [actor.id],
        );
        return rows;
      });
    },
    async resolve(headers: Headers, id: string) {
      if (!requestUuid.test(id)) throw new AccountAccessError(400, "INVALID_REQUEST");
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, current, true);
        // The erasure transaction fulfills deletion requests and records its own receipt.
        const result = await client.query(
          "UPDATE support_request SET resolved_at=now(),resolved_by=$1 WHERE id=$2 AND subject<>'deletion' AND resolved_at IS NULL",
          [actor.id, id],
        );
        if (!result.rowCount) {
          // A retry after a lost response must not turn a completed close into an error.
          // Deletion requests still require the separate erasure transaction.
          const closed = await client.query(
            "SELECT 1 FROM support_request WHERE id=$1 AND subject<>'deletion' AND resolved_at IS NOT NULL",
            [id],
          );
          if (!closed.rowCount) throw new AccountAccessError(409, "REQUEST_CHANGED");
        }
      });
    },
  };
}
/** When the account's open deletion request was sent, so the page shows it instead of the form. */
export async function openDeletionRequest(accountId: string): Promise<Date | null> {
  const pool = getAuthDatabasePool();
  if (!pool) return null;
  const { rows } = await pool.query<{ created_at: Date }>(
    "SELECT created_at FROM support_request WHERE actor_id=$1 AND subject='deletion' AND resolved_at IS NULL ORDER BY created_at LIMIT 1",
    [accountId],
  );
  return rows[0]?.created_at ?? null;
}
export function getSupportRequests() {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createSupportRequests(auth, pool) : null;
}
