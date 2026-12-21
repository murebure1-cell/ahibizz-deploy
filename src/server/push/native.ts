import type { Pool, PoolClient } from "pg";
import {
  type OwnRequestOptions,
  onlyKey,
  openOwnRequest,
  ownFailure,
  ownReply,
  readOwnChange,
} from "../account-own-request";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import {
  type AuthService,
  getAuthDatabasePool,
  getAuthService,
  readAuthConfiguration,
} from "../auth/service";

export type NativePushChange = { action: "register" | "unregister" | "status"; token: string };

/** One thing about one FCM registration token; anything else is refused. */
export function readNativePushChange(payload: unknown): NativePushChange | null {
  const [action, token] = onlyKey(payload) ?? [];
  if (action !== "register" && action !== "unregister" && action !== "status") return null;
  if (typeof token !== "string" || !/^[A-Za-z0-9_:-]{32,2048}$/.test(token)) return null;
  return { action, token };
}

/**
 * The rules for a native device, inside the caller's transaction and after its authority check.
 * A token names one installed app. It stands for this account and for the others signed in on the
 * same phone (`onPhone`, their sign-ins as the phone's own cookies prove them); an account that is
 * no longer on the phone loses it. At most twelve devices per account, as for browsers.
 */
export async function applyNativePush(
  db: Pick<PoolClient, "query">,
  accountId: string,
  sessionId: string,
  change: NativePushChange,
  onPhone: string[] = [],
): Promise<{ enabled: boolean }> {
  if (change.action === "unregister") {
    // Switched off or signed out: the phone goes quiet, for every account on it.
    await db.query(
      "DELETE FROM native_push_device WHERE token=$1 AND (user_id=$2 OR session_id=ANY($3::text[]))",
      [change.token, accountId, onPhone],
    );
    return { enabled: false };
  }
  if (change.action === "register") {
    // Sign-ins that ended do not count toward the cap, and what was queued for another account
    // on this phone goes with that account's row.
    await db.query(
      `DELETE FROM native_push_device d WHERE (d.token=$2 AND d.user_id<>$1 AND NOT d.session_id=ANY($3::text[])) OR (d.user_id=$1 AND EXISTS (
         SELECT 1 FROM auth_session s WHERE s.id=d.session_id AND s."expiresAt"<=now()))`,
      [accountId, change.token, onPhone],
    );
    const others = (
      await db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM native_push_device WHERE user_id=$1 AND token<>$2",
        [accountId, change.token],
      )
    ).rows[0]?.n;
    if ((others ?? 0) >= 12) throw new AccountAccessError(409, "TOO_MANY_DEVICES");
    await db.query(
      `INSERT INTO native_push_device(token,user_id,session_id) VALUES($1,$2,$3)
       ON CONFLICT(token,user_id) DO UPDATE SET session_id=EXCLUDED.session_id,enabled=true,
         seen_at=clock_timestamp()`,
      [change.token, accountId, sessionId],
    );
    // The other accounts on this phone hear at once, not only after "Prebaci".
    if (onPhone.length)
      await db.query(
        `INSERT INTO native_push_device(token,user_id,session_id)
         SELECT DISTINCT ON (s."userId") $1,s."userId",s.id FROM auth_session s
         WHERE s.id=ANY($2::text[]) AND s."userId"<>$3 AND s."expiresAt">now()
         ORDER BY s."userId",s."expiresAt" DESC
         ON CONFLICT(token,user_id) DO UPDATE SET session_id=EXCLUDED.session_id`,
        [change.token, onPhone, accountId],
      );
  }
  const found = await db.query(
    "SELECT 1 FROM native_push_device WHERE token=$1 AND user_id=$2 AND session_id=$3 AND enabled",
    [change.token, accountId, sessionId],
  );
  return { enabled: found.rowCount === 1 };
}

/** The sign-ins the phone's cookies hold; without the list only the active account is touched. */
async function phoneSignIns(auth: AuthService, headers: Headers): Promise<string[]> {
  try {
    const list = await auth.api.listDeviceSessions({ headers });
    return Array.isArray(list) ? list.map((entry) => entry.session.id) : [];
  } catch {
    return [];
  }
}

/**
 * The native app's own device, for push through Firebase Cloud Messaging.
 *
 * POST /api/account/native-push {"register": "<FCM token>"}    → { enabled: true }
 * POST /api/account/native-push {"status": "<FCM token>"}      → { enabled: boolean }
 * POST /api/account/native-push {"unregister": "<FCM token>"}  → { enabled: false }
 *
 * The same rules as every request about one's own account: from this site, as JSON, with the
 * account the screen was showing, by an approved person whose sign-in is still valid.
 */
export function createNativePushHandler(options: OwnRequestOptions & { pool: () => Pool | null }) {
  return async function nativePush(request: Request): Promise<Response> {
    try {
      const pool = options.pool();
      if (!pool) return ownReply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
      if (request.method !== "POST") return ownReply({ code: "METHOD_NOT_ALLOWED" }, 405);
      const opened = await openOwnRequest(request, options);
      if (opened instanceof Response) return opened;
      const change = readNativePushChange(await readOwnChange(request));
      if (!change) return ownReply({ code: "INVALID_REQUEST" }, 400);
      const access = createAccountAccess(opened.auth);
      const signed = await access.session(request.headers);
      const onPhone = await phoneSignIns(opened.auth, request.headers);
      return ownReply(
        await accountTransaction(pool, async (db) => {
          const actor = await access.authority(db, signed);
          return applyNativePush(db, actor.id, signed.id, change, onPhone);
        }),
      );
    } catch (error) {
      return ownFailure(error);
    }
  };
}

export const handleNativePushRequest = createNativePushHandler({
  auth: getAuthService,
  baseURL: () => readAuthConfiguration()?.baseURL ?? null,
  pool: getAuthDatabasePool,
});
