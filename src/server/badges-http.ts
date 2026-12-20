import { AccountAccessError } from "./auth/accounts";
import { readAuthConfiguration } from "./auth/config";
import { getAuthDatabasePool, getAuthService } from "./auth/service";
import { BadgesError, type BadgesService, createBadgesService } from "./badges/service";
import { changeRefusal, readBody, reply } from "./jobs-http";

/**
 * Bedževi djelatnosti for the native app (docs/PROIZVOD.md 9b; routes B2–B4 of the contract).
 * The public reading (B1) is the field `badges` of the directory's business object.
 *
 * GET  /api/badges/businesses/<business>       → { business, earned, next, history, unseen }
 * POST /api/badges/businesses/<business>/seen {} → { seen: true }
 * POST /api/admin/badges {action, businessId, badge, reason} → {}   (administration)
 *
 * A change comes from this site, as JSON, and names the account its screen was showing.
 */
type Options = { service: () => BadgesService | null; baseURL: () => string | null };

function failure(error: unknown): Response {
  if (error instanceof BadgesError && error.field)
    return reply({ code: error.code, field: error.field }, error.status);
  if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
  return reply({ code: "BADGES_UNAVAILABLE" }, 503);
}

export function createBadgesHandler(options: Options) {
  return async function badges(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const [a, b, c, ...rest] = url.pathname.replace(/^\/api\/badges\/?/, "").split("/");
      const get = request.method === "GET";
      if (!get && request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (url.search) return reply({ code: "INVALID_REQUEST" }, 400);
      const service = options.service();
      const base = options.baseURL();
      if (!service || !base) return reply({ code: "BADGES_UNAVAILABLE" }, 503);
      if (a !== "businesses" || !b || rest.length) return reply({ code: "NOT_FOUND" }, 404);
      if (get)
        return c === undefined
          ? reply(await service.own(request.headers, b))
          : reply({ code: "NOT_FOUND" }, 404);
      if (c !== "seen") return reply({ code: "NOT_FOUND" }, 404);
      return (
        changeRefusal(request, base) ??
        reply(await service.seen(request.headers, b, await readBody(request)))
      );
    } catch (error) {
      return failure(error);
    }
  };
}

/** POST /api/admin/badges: the administration takes a badge away or gives it back. */
export function createBadgesAdminHandler(options: Options) {
  return async function badgesAdmin(request: Request): Promise<Response> {
    try {
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      const service = options.service();
      const base = options.baseURL();
      if (!service || !base) return reply({ code: "BADGES_UNAVAILABLE" }, 503);
      if (new URL(request.url).search) return reply({ code: "INVALID_REQUEST" }, 400);
      return (
        changeRefusal(request, base) ??
        reply(await service.adminRevoke(request.headers, await readBody(request)))
      );
    } catch (error) {
      return failure(error);
    }
  };
}

function getBadgesService(): BadgesService | null {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createBadgesService(auth, pool) : null;
}
const options = {
  service: getBadgesService,
  baseURL: () => readAuthConfiguration()?.baseURL ?? null,
};
export const handleBadgesRequest = createBadgesHandler(options);
export const handleBadgesAdminRequest = createBadgesAdminHandler(options);
