import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { businessUuid } from "../../lib/business-today";
import {
  type ReelComment,
  type ReelCommentPage,
  reelCommentMaxLength,
  reelCommentsPerHour,
} from "../../lib/reels";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { countAttempt } from "../auth/attempt-limit";
import { type AuthService, getAuthDatabasePool, getAuthService } from "../auth/service";
import { shortAuthorName } from "../reviews/service";
import { publicReels } from "./service";

const notFound = () => new AccountAccessError(404, "REEL_NOT_FOUND");
const invalid = () => new AccountAccessError(400, "REEL_INPUT");
type Query = Pick<PoolClient, "query">;

/** One line of 1 to 300 characters without control characters, and the key of the send. */
export function parseReelComment(input: unknown): { key: string; text: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw invalid();
  const { key, text } = input as { key: unknown; text: unknown };
  if (
    Object.keys(input).length !== 2 ||
    !businessUuid(key) ||
    typeof text !== "string" ||
    /\p{Cc}/u.test(text) ||
    !text.trim() ||
    text.trim().length > reelCommentMaxLength
  )
    throw invalid();
  return { key: key.toLowerCase(), text: text.trim() };
}

/**
 * The author by the rule of reviews: full name, id and photo for a public profile, "Ime P."
 * without an id otherwise. $2 is the reader (null for a guest).
 */
const commentFields = `c.id, c.body AS text,
  to_char(c.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
  ($2::text IS NOT NULL AND c.author_user_id=$2) AS mine,
  json_build_object(
    'id', CASE WHEN p.is_public AND a.approval='approved' AND a."emailVerified" THEN a.id END,
    'name', CASE WHEN p.is_public AND a.approval='approved' AND a."emailVerified" THEN a.name
                 ELSE ${shortAuthorName} END,
    'photoVersion', CASE WHEN p.is_public AND a.approval='approved' AND a."emailVerified"
                         THEN photo.version END) AS author`;
/** A comment counts while its author may take part: the rule of reviews (reviews/projection.ts). */
export const commentAuthorEligibility = `a.approval='approved' AND a."emailVerified"=true AND a.role IN ('member','owner')`;
const fromComments = `FROM business_reel_comment c JOIN auth_user a ON a.id=c.author_user_id
  LEFT JOIN personal_profile p ON p.user_id=a.id
  LEFT JOIN personal_profile_image photo ON photo.user_id=a.id AND photo.kind='photo'`;

/** The Reel while the public can see it; `blocked` when the reader and its owner blocked each other. */
async function publicReel(client: Query, reelId: string, readerId: string | null) {
  const { rows } = await client.query<{ owner: string; blocked: boolean }>(
    `SELECT r.submitted_by AS owner, people_contact_blocked($2,r.submitted_by) AS blocked
     ${publicReels} AND r.id=$1`,
    [reelId, readerId],
  );
  if (!rows[0] || rows[0].blocked) throw notFound();
  return rows[0];
}

export function createReelCommentService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  /** The signed-in reader, or null for a guest and for a session that may not read as a member. */
  async function reader(headers: Headers): Promise<string | null> {
    if (!headers.get("cookie")) return null;
    try {
      const session = await access.session(headers);
      return await accountTransaction(
        pool,
        async (client) => (await access.authority(client, session, false, "read")).id,
      );
    } catch (error) {
      if (error instanceof AccountAccessError && (error.status === 401 || error.status === 403))
        return null;
      throw error;
    }
  }
  return {
    /** Newest first, 20 a page; comments of people the reader blocked, or who blocked her, are left out. */
    async list(headers: Headers, reelId: string, page: number): Promise<ReelCommentPage> {
      if (!businessUuid(reelId)) throw notFound();
      if (!Number.isInteger(page) || page < 1 || page > 1000) throw invalid();
      const readerId = await reader(headers);
      return accountTransaction(pool, async (client) => {
        await publicReel(client, reelId, readerId);
        const visible = `c.reel_id=$1 AND NOT people_contact_blocked($2,c.author_user_id) AND ${commentAuthorEligibility}`;
        const { rows } = await client.query<ReelComment>(
          `SELECT ${commentFields} ${fromComments} WHERE ${visible}
           ORDER BY c.created_at DESC, c.id DESC LIMIT 21 OFFSET $3`,
          [reelId, readerId, (page - 1) * 20],
        );
        const total = await client.query<{ total: number }>(
          `SELECT count(*)::integer AS total FROM business_reel_comment c
           JOIN auth_user a ON a.id=c.author_user_id WHERE ${visible}`,
          [reelId, readerId],
        );
        return {
          items: rows.slice(0, 20),
          page,
          hasMore: rows.length > 20,
          total: total.rows[0]?.total ?? 0,
        };
      });
    },
    /** A comment under a published Reel, public at once. The same key returns the same comment. */
    async create(
      headers: Headers,
      reelId: string,
      input: unknown,
    ): Promise<{ comment: ReelComment; created: boolean }> {
      if (!businessUuid(reelId)) throw notFound();
      const data = parseReelComment(input);
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, session);
        const read = async (where: string, values: unknown[]) =>
          (
            await client.query<ReelComment>(
              `SELECT ${commentFields} ${fromComments} WHERE ${where}`,
              values,
            )
          ).rows[0];
        const replay = await read("c.reel_id=$1 AND c.author_user_id=$2 AND c.request_key=$3", [
          reelId,
          actor.id,
          data.key,
        ]);
        if (replay) return { comment: replay, created: false };
        // To a member the Reel's owner blocked, or who blocked him, the Reel is as good as gone.
        await publicReel(client, reelId, actor.id);
        const limit = await countAttempt(client, `reels:comment:${actor.id}`, {
          windowSeconds: 3600,
          max: reelCommentsPerHour,
        });
        if (!limit.allowed) throw new AccountAccessError(429, "TOO_MANY_REQUESTS");
        const id = randomUUID();
        const inserted = await client.query(
          `INSERT INTO business_reel_comment(id,reel_id,author_user_id,request_key,body)
           VALUES($1,$2,$3,$4,$5) ON CONFLICT (author_user_id,request_key) DO NOTHING`,
          [id, reelId, actor.id, data.key, data.text],
        );
        // The key was already used under another Reel.
        if (!inserted.rowCount) throw new AccountAccessError(409, "REQUEST_CONFLICT");
        const comment = await read("c.id=$1 AND $2::text IS NOT NULL", [id, actor.id]);
        if (!comment) throw new AccountAccessError(503, "REEL_UNAVAILABLE");
        return { comment, created: true };
      });
    },
    /** Its author, the Reel's owner or the administration removes the row; a repeat changes nothing. */
    async remove(headers: Headers, reelId: string, commentId: string) {
      if (!businessUuid(reelId) || !businessUuid(commentId)) throw notFound();
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, session);
        const { rows } = await client.query<{ allowed: boolean }>(
          `SELECT (c.author_user_id=$3 OR r.submitted_by=$3 OR b.owner_user_id=$3 OR $4) AS allowed
           FROM business_reel_comment c JOIN business_reel r ON r.id=c.reel_id
           JOIN directory_business b ON b.id=r.business_id
           WHERE c.id=$1 AND c.reel_id=$2 FOR UPDATE OF c`,
          [commentId, reelId, actor.id, actor.role === "owner"],
        );
        if (rows[0] && !rows[0].allowed)
          throw new AccountAccessError(403, "REEL_COMMENT_NOT_YOURS");
        if (rows[0])
          await client.query("DELETE FROM business_reel_comment WHERE id=$1", [commentId]);
        return { deleted: true as const };
      });
    },
  };
}
export type ReelCommentService = ReturnType<typeof createReelCommentService>;

export function getReelCommentService(): ReelCommentService {
  const auth = getAuthService();
  const pool = getAuthDatabasePool();
  if (!auth || !pool) throw new AccountAccessError(503, "REEL_UNAVAILABLE");
  return createReelCommentService(auth, pool);
}
