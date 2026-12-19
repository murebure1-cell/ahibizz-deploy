import { AccountAccessError } from "./auth/accounts";
import { readAuthConfiguration } from "./auth/config";
import { getAuthDatabasePool, getAuthService } from "./auth/service";
import { changeRefusal, page, query, readBody, reply } from "./jobs-http";
import {
  createPartnershipsService,
  PartnershipsError,
  type PartnershipsService,
  readPublicPartnerRatings,
  readPublicPartners,
} from "./partnerships/service";

/**
 * Saradnje i ocjena partnera for the native app (docs/PROIZVOD.md 9d; routes S1–S11 of the
 * contract).
 *
 * GET  /api/partnerships/public/<business>                 → { summary, supplies, buysFrom }   (anyone)
 * GET  /api/partnerships/public/<business>/ratings[?page=] → { summary, items, page, hasMore } (anyone)
 * GET  /api/partnerships/businesses/<business>             → { business, confirmed, waiting }
 * POST /api/partnerships/businesses/<business> {partnerBusinessId, role, items} → { id } (201 when new)
 * GET  /api/partnerships/<id>                              → { partnership }
 * POST /api/partnerships/<id>/confirm|decline|remind|end {expectedVersion}      → { partnership }
 * POST /api/partnerships/<id>/rating {expectedVersion, grades, recommends, comment} → { rating }
 * POST /api/admin/partnerships {action, partnershipId, raterBusinessId}         → {} (administration)
 *
 * A change comes from this site, as JSON, and names the account its screen was showing.
 */
type Options = {
  service: () => PartnershipsService | null;
  publicPartners: (businessId: string) => Promise<unknown>;
  publicRatings: (businessId: string, page: number) => Promise<unknown>;
  baseURL: () => string | null;
};

function failure(error: unknown): Response {
  if (error instanceof PartnershipsError && error.field)
    return reply({ code: error.code, field: error.field }, error.status);
  if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
  return reply({ code: "PARTNERSHIPS_UNAVAILABLE" }, 503);
}
const steps = ["confirm", "decline", "remind", "end"] as const;

export function createPartnershipsHandler(options: Options) {
  return async function partnerships(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const path = url.pathname.replace(/^\/api\/partnerships\/?/, "").split("/");
      const [a, b, c] = path;
      const get = request.method === "GET";
      // The two public readings come first and never look at who asks.
      if (a === "public" && b && (path.length === 2 || (path.length === 3 && c === "ratings"))) {
        if (!get) return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        if (path.length === 3)
          return reply(await options.publicRatings(b, page(query(url, ["page"]).page)));
        query(url, []);
        return reply(await options.publicPartners(b));
      }
      const service = options.service();
      const base = options.baseURL();
      if (!service || !base) return reply({ code: "PARTNERSHIPS_UNAVAILABLE" }, 503);
      if (!get) {
        if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        const refused = changeRefusal(request, base);
        if (refused) return refused;
      }
      query(url, []);
      const headers = request.headers;
      if (a === "businesses" && b && path.length === 2) {
        if (get) return reply(await service.own(headers, b));
        const { id, created } = await service.propose(headers, b, await readBody(request));
        return reply({ id }, created ? 201 : 200);
      }
      if (a && a !== "businesses" && a !== "public") {
        if (path.length === 1 && get) return reply(await service.read(headers, a));
        if (path.length === 2 && !get) {
          const step = steps.find((name) => name === b);
          if (step) return reply(await service[step](headers, a, await readBody(request)));
          if (b === "rating") return reply(await service.rate(headers, a, await readBody(request)));
        }
      }
      return reply({ code: "NOT_FOUND" }, 404);
    } catch (error) {
      return failure(error);
    }
  };
}

/** POST /api/admin/partnerships: the administration hides a partner rating or shows it again. */
export function createPartnershipsAdminHandler(options: Pick<Options, "service" | "baseURL">) {
  return async function partnershipsAdmin(request: Request): Promise<Response> {
    try {
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      const service = options.service();
      const base = options.baseURL();
      if (!service || !base) return reply({ code: "PARTNERSHIPS_UNAVAILABLE" }, 503);
      if (new URL(request.url).search) return reply({ code: "INVALID_REQUEST" }, 400);
      return (
        changeRefusal(request, base) ??
        reply(await service.adminHide(request.headers, await readBody(request)))
      );
    } catch (error) {
      return failure(error);
    }
  };
}

export function getPartnershipsService(): PartnershipsService | null {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createPartnershipsService(auth, pool) : null;
}
const database = () => {
  const pool = getAuthDatabasePool();
  if (!pool) throw new AccountAccessError(503, "PARTNERSHIPS_UNAVAILABLE");
  return pool;
};
const baseURL = () => readAuthConfiguration()?.baseURL ?? null;
export const handlePartnershipsRequest = createPartnershipsHandler({
  service: getPartnershipsService,
  publicPartners: async (businessId) => readPublicPartners(database(), businessId),
  publicRatings: async (businessId, at) => readPublicPartnerRatings(database(), businessId, at),
  baseURL,
});
export const handlePartnershipsAdminRequest = createPartnershipsAdminHandler({
  service: getPartnershipsService,
  baseURL,
});
