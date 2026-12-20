import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { businessUuid } from "../../lib/business-today";
import type { PublicReel, ReelEngagement, SavedReelPage } from "../../lib/reels";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "../auth/service";
import { commentAuthorEligibility } from "./comments";
import { cardFields, publicReels, visibleToViewer } from "./service";

const cookieName = "ahi_reel_viewer";
const signaturePattern = /^[A-Za-z0-9_-]{43}$/;
const dayMillis = 86_400_000;
type EngagementCommand =
  | { action: "view" }
  | { action: "like"; liked: boolean }
  | { action: "save"; saved: boolean };

const notFound = () => new AccountAccessError(404, "REEL_NOT_FOUND");
const invalid = () => new AccountAccessError(400, "REEL_INPUT");

export function parseReelEngagement(input: unknown): EngagementCommand {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw invalid();
  const value = input as Record<string, unknown>;
  if (value.action === "view" && Object.keys(value).length === 1) return { action: "view" };
  if (
    value.action === "like" &&
    Object.keys(value).length === 2 &&
    typeof value.liked === "boolean"
  )
    return { action: "like", liked: value.liked };
  if (
    value.action === "save" &&
    Object.keys(value).length === 2 &&
    typeof value.saved === "boolean"
  )
    return { action: "save", saved: value.saved };
  throw invalid();
}

function signBrowser(secret: string, claim: string) {
  return createHmac("sha256", secret)
    .update("ahibizz:reel-browser:v1:")
    .update(claim)
    .digest("base64url");
}

export function reelBrowser(headers: Headers, secret: string, secure: boolean, now = Date.now()) {
  const token = headers
    .get("cookie")
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  const [id, expiry, mac, extra] = token?.split(".") ?? [];
  if (
    extra === undefined &&
    businessUuid(id) &&
    expiry &&
    /^\d{10,11}$/.test(expiry) &&
    Number(expiry) > Math.floor(now / 1000) &&
    mac &&
    signaturePattern.test(mac) &&
    timingSafeEqual(Buffer.from(mac), Buffer.from(signBrowser(secret, `${id}.${expiry}`)))
  ) {
    return { id, cookie: null };
  }
  const browser = randomUUID();
  // Rotate at a UTC day boundary so a browser doesn't acquire two viewer keys in the same day.
  const expirySeconds = ((Math.floor(now / dayMillis) + 2) * dayMillis) / 1000;
  const maxAge = expirySeconds - Math.floor(now / 1000);
  const issued = `${browser}.${expirySeconds}`;
  return {
    id: null,
    cookie: `${cookieName}=${issued}.${signBrowser(secret, issued)}; Path=/api/reels/engagement/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
  };
}

function viewKey(secret: string, reelId: string, day: string, viewer: string) {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["ahibizz:reel-view:v1", reelId, day, viewer]))
    .digest();
}

type Query = Pick<PoolClient, "query">;
async function state(
  client: Query,
  id: string,
  accountId: string | null,
  lock = false,
): Promise<ReelEngagement> {
  const { rows } = await client.query<Omit<ReelEngagement, "accountId">>(
    `SELECT r.view_count::double precision AS views,
       (SELECT count(*)::double precision FROM business_reel_like l WHERE l.reel_id=r.id) AS likes,
       EXISTS (SELECT 1 FROM business_reel_like l WHERE l.reel_id=r.id AND l.user_id=$2) AS liked,
       ($2::text IS NOT NULL AND NOT people_contact_blocked($2,r.submitted_by)) AS "canLike",
       EXISTS (SELECT 1 FROM business_reel_saved s WHERE s.reel_id=r.id AND s.user_id=$2) AS saved,
       (SELECT count(*)::integer FROM business_reel_comment c
         JOIN auth_user a ON a.id=c.author_user_id WHERE c.reel_id=r.id
         AND NOT people_contact_blocked($2,c.author_user_id) AND ${commentAuthorEligibility}) AS comments
     ${publicReels} AND r.id=$1 ${lock ? "FOR NO KEY UPDATE OF r" : ""}`,
    [id, accountId],
  );
  if (!rows[0]) throw notFound();
  return { ...rows[0], accountId };
}

async function recordView(client: Query, id: string, viewer: string, secret: string, now: number) {
  const day = new Date(now).toISOString().slice(0, 10);
  const oldDay = new Date(now - dayMillis).toISOString().slice(0, 10);
  const counted = await client.query(
    `WITH fresh AS (
       INSERT INTO business_reel_view(reel_id,day,viewer_key) VALUES($1,$2::date,$3)
       ON CONFLICT DO NOTHING RETURNING reel_id
     )
     UPDATE business_reel SET view_count=view_count+1 WHERE id=(SELECT reel_id FROM fresh)`,
    [id, day, viewKey(secret, id, day, viewer)],
  );
  if (!counted.rowCount) return;
  await client.query(
    `DELETE FROM business_reel_view WHERE (reel_id,day,viewer_key) IN (
       SELECT reel_id,day,viewer_key FROM business_reel_view
       WHERE reel_id=$1 AND day<$2::date ORDER BY day,viewer_key LIMIT 128
     )`,
    [id, oldDay],
  );
}

async function ownReel(client: Query, id: string, accountId: string) {
  const { rowCount } = await client.query(
    `SELECT 1 FROM business_reel r JOIN directory_business b ON b.id=r.business_id
      WHERE r.id=$1 AND (r.submitted_by=$2 OR b.owner_user_id=$2)`,
    [id, accountId],
  );
  return Boolean(rowCount);
}

export function createReelEngagementService(auth: AuthService, pool: Pool, secret: string) {
  const access = createAccountAccess(auth);
  const isGuestError = (error: unknown) =>
    error instanceof AccountAccessError && (error.status === 401 || error.status === 403);

  async function viewerSession(headers: Headers, requireAccount: boolean) {
    if (requireAccount && !headers.has("X-AhiBizz-Account-ID"))
      throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
    if (!requireAccount && !headers.get("cookie")) return null;
    try {
      return await access.session(headers);
    } catch (error) {
      if (!requireAccount && isGuestError(error)) return null;
      throw error;
    }
  }
  async function readOrWrite(
    headers: Headers,
    id: string,
    command: EngagementCommand | null,
    secure: boolean,
    now = Date.now(),
  ) {
    if (!businessUuid(id)) throw notFound();
    const requireAccount = command?.action === "like" || command?.action === "save";
    const session = await viewerSession(headers, requireAccount);
    const browser = requireAccount ? null : reelBrowser(headers, secret, secure, now);
    if (!session && (!command || !browser?.id))
      return { stats: await state(pool, id, null), cookie: browser?.cookie ?? null };

    return accountTransaction(pool, async (client) => {
      let accountId: string | null = null;
      if (session) {
        try {
          accountId = (await access.authority(client, session, false, "read")).id;
        } catch (error) {
          if (requireAccount || !isGuestError(error)) throw error;
        }
      }
      const cookie = accountId ? null : (browser?.cookie ?? null);
      const viewer = accountId
        ? `account:${accountId}`
        : browser?.id
          ? `guest:${browser.id}`
          : null;
      if (!command || (command.action === "view" && !viewer))
        return { stats: await state(client, id, accountId), cookie };

      const before = await state(client, id, accountId, true);
      if (command.action === "like") {
        if (!accountId) throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
        if (!before.canLike) throw new AccountAccessError(403, "REEL_LIKE_UNAVAILABLE");
        await client.query(
          command.liked
            ? "INSERT INTO business_reel_like(reel_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING"
            : "DELETE FROM business_reel_like WHERE reel_id=$1 AND user_id=$2",
          [id, accountId],
        );
      } else if (command.action === "save") {
        if (!accountId) throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
        await client.query(
          command.saved
            ? "INSERT INTO business_reel_saved(user_id,reel_id) VALUES($2,$1) ON CONFLICT DO NOTHING"
            : "DELETE FROM business_reel_saved WHERE reel_id=$1 AND user_id=$2",
          [id, accountId],
        );
      } else if (viewer && !(accountId && (await ownReel(client, id, accountId)))) {
        // The count is public on the cards: the business owner and whoever submitted the reel
        // watching it are not views.
        await recordView(client, id, viewer, secret, now);
      }
      return { stats: await state(client, id, accountId), cookie };
    });
  }
  /** "Sačuvano": the member's saved Reels that are still published, newest save first. */
  async function saved(headers: Headers, page: number): Promise<SavedReelPage> {
    const session = await viewerSession(headers, true);
    if (!session) throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
    return accountTransaction(pool, async (client) => {
      const accountId = (await access.authority(client, session, false, "read")).id;
      const mine = `${publicReels} AND ${visibleToViewer("$1")}
        AND EXISTS (SELECT 1 FROM business_reel_saved s WHERE s.reel_id=r.id AND s.user_id=$1)`;
      const { rows } = await client.query<PublicReel>(
        `SELECT ${cardFields} ${mine}
         ORDER BY (SELECT s.created_at FROM business_reel_saved s
                   WHERE s.reel_id=r.id AND s.user_id=$1) DESC, r.id DESC
         LIMIT 21 OFFSET $2`,
        [accountId, (page - 1) * 20],
      );
      const total = await client.query<{ total: number }>(
        `SELECT count(*)::integer AS total ${mine}`,
        [accountId],
      );
      return {
        items: rows.slice(0, 20),
        page,
        hasMore: rows.length > 20,
        total: total.rows[0]?.total ?? 0,
      };
    });
  }
  return { readOrWrite, saved };
}

export function readSavedReels(headers: Headers, page: number, secret: string) {
  const auth = getAuthService();
  const pool = getAuthDatabasePool();
  if (!auth || !pool) throw new AccountAccessError(503, "REEL_UNAVAILABLE");
  return createReelEngagementService(auth, pool, secret).saved(headers, page);
}

export function readReelEngagement(
  headers: Headers,
  id: string,
  command: EngagementCommand | null,
  config: { secret: string; baseURL: string },
) {
  const auth = getAuthService();
  const pool = getAuthDatabasePool();
  if (!auth || !pool) throw new AccountAccessError(503, "REEL_UNAVAILABLE");
  return createReelEngagementService(auth, pool, config.secret).readOrWrite(
    headers,
    id,
    command,
    config.baseURL.startsWith("https:"),
  );
}
