import type { Pool } from "pg";
import { entersBeforeOpening, openingState } from "../lib/opening";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";

/**
 * The interfaces of the directory while the app is closed (the owner's decision of 2026-12-03).
 *
 * The pages of the app already send everyone but the administration to "Uskoro otvaramo"
 * (src/proxy.ts, server/opening-gate.ts). The interfaces under /api were never part of that:
 * the opening does not touch them, so a published business could be read through them by
 * anyone who knew the address. Since the import of pre-registrations publishes businesses
 * before the opening, for the administration's eyes only, every interface that reads or writes
 * the directory, or anything that hangs on a business or a person's public profile, answers
 * 403 `APP_CLOSED` to everyone but the administration while the app is closed. With the app
 * open it adds nothing and reads nothing.
 *
 * Who the administration is: `entersBeforeOpening`, from the session and the account's own row,
 * exactly as the pages decide it. Whatever cannot be read is not the administration.
 *
 * tests/closed-api.test.ts walks src/app/api and fails on a route that is neither wrapped here
 * nor named there as one that stays open (signing in, the own account, the administration's
 * own interfaces, health, the texts of the open pages).
 */
export type ClosedApiOptions = {
  closed?: () => boolean;
  /** Whether the request comes from the administration. */
  administration?: (headers: Headers) => Promise<boolean>;
};

/**
 * Whether a request comes from the administration, from a live session and the account's own
 * row; never from anything the browser says about itself.
 */
export function administrationCheck(
  service: () => {
    auth: Pick<AuthService, "api"> | null;
    pool: Pick<Pool, "query"> | null;
  },
) {
  return async (headers: Headers): Promise<boolean> => {
    try {
      const { auth, pool } = service();
      const session = await auth?.api.getSession({
        headers,
        query: { disableCookieCache: true, disableRefresh: true },
      });
      const id = session?.user?.id;
      if (!id || !pool) return false;
      const row = await pool.query<{
        role: string;
        founder: boolean;
        approval: string;
        emailVerified: boolean;
      }>(
        'SELECT role, founder, approval, "emailVerified" FROM auth_user WHERE id = $1 AND erased_at IS NULL LIMIT 1',
        [id],
      );
      return entersBeforeOpening(row.rows[0] ?? null);
    } catch {
      return false;
    }
  };
}
const fromAdministration = administrationCheck(() => ({
  auth: getAuthService(),
  pool: getAuthDatabasePool(),
}));

function refusal(): Response {
  return Response.json(
    { code: "APP_CLOSED" },
    {
      status: 403,
      headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    },
  );
}

/** The refusal for this request, or null when it may go on. */
export async function closedApiRefusal(
  request: Request,
  options: ClosedApiOptions = {},
): Promise<Response | null> {
  const closed =
    options.closed ?? (() => openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed);
  if (!closed()) return null;
  return (await (options.administration ?? fromAdministration)(request.headers)) ? null : refusal();
}

/** Wraps a route's handler: while the app is closed only the administration reaches it. */
export function administrationWhileClosed<Rest extends unknown[]>(
  handler: (request: Request, ...rest: Rest) => Response | Promise<Response>,
  options: ClosedApiOptions = {},
) {
  return async (request: Request, ...rest: Rest): Promise<Response> =>
    (await closedApiRefusal(request, options)) ?? handler(request, ...rest);
}
