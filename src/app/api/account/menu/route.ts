import {
  AccountAccessError,
  accountTransaction,
  createAccountAccess,
} from "../../../../server/auth/accounts";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
export const dynamic = "force-dynamic";
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(request: Request) {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!auth || !pool) return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
  try {
    const access = createAccountAccess(auth),
      scope = await access.session(request.headers);
    const summary = await accountTransaction(pool, async (client) => {
      const user = await access.authority(client, scope, false, "read");
      // The separate administration account (migration 0059) gets only the administration in
      // the menus (owner, 2026-12-03); presentation only, every interface checks the session.
      const result = await client.query<{ appearance: string | null; account_kind: string }>(
        `SELECT p.appearance, u.account_kind FROM auth_user u
         LEFT JOIN auth_account_preferences p ON p.user_id=u.id WHERE u.id=$1`,
        [user.id],
      );
      return {
        id: user.id,
        name: user.name,
        role: user.role,
        approval: user.approval,
        emailVerified: user.emailVerified,
        appearance: result.rows[0]?.appearance ?? "dark",
        administration: result.rows[0]?.account_kind === "administration",
      };
    });
    return reply({ account: summary });
  } catch (e) {
    return e instanceof AccountAccessError
      ? reply({ code: e.code }, e.status)
      : reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
  }
}
