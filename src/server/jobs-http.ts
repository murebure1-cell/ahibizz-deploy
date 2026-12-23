import { AccountAccessError } from "./auth/accounts";
import { readAuthConfiguration } from "./auth/config";
import { getAuthDatabasePool, getAuthService } from "./auth/service";
import { readText } from "./flat-json";
import {
  createJobsService,
  JobsError,
  type JobsService,
  type PublicAdQuery,
  readPublicJobAd,
  readPublicJobAds,
} from "./jobs/service";

/**
 * Poslovi for the native app (docs/PROIZVOD.md 9c; the routes J1–J19 of the contract).
 *
 * GET  /api/jobs/public[?city=&workTime=&womenOnly=1&page=]  → { items, page, hasMore }   (anyone)
 * GET  /api/jobs/public/<ad>                                 → { ad }                     (anyone)
 * GET  /api/jobs/ads/<ad>/own                                → { application, saved, mine }
 * POST /api/jobs/ads/<ad>/save {saved}                       → { saved }
 * GET  /api/jobs/saved[?page=]                               → { items, page, hasMore }
 * POST /api/jobs/ads/<ad>/apply {}                           → { application }   (201 when new)
 * GET  /api/jobs/applications[?page=]                        → { items, page, hasMore }
 * POST /api/jobs/applications/<id>/withdraw|talk|decline {expectedVersion}
 * GET  /api/jobs/profile, POST /api/jobs/profile {…}         → { profile }
 * GET  /api/jobs/people[?city=&now=1&categoryId=&page=]      → { items, page, hasMore }
 * GET  /api/jobs/businesses/<business>                       → { business, ads }
 * POST /api/jobs/businesses/<business> {key, ad}             → { id }            (201 when new)
 * POST /api/jobs/ads/<ad> {expectedVersion, ad}              → { ad }
 * POST /api/jobs/ads/<ad>/close {expectedVersion}            → { closed: true }
 * GET  /api/jobs/ads/<ad>/candidates[?tab=&page=]            → { ad, items, page, hasMore }
 * POST /api/admin/jobs {action, adId}                        → {}                (administration)
 *
 * A change comes from this site, as JSON, and names the account its screen was showing.
 */
export const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

type Options = {
  service: () => JobsService | null;
  publicAds: (query: PublicAdQuery) => Promise<unknown>;
  publicAd: (adId: string) => Promise<unknown>;
  baseURL: () => string | null;
};

export async function readBody(request: Request): Promise<unknown> {
  const text = await readText(request, 4000, () => {
    throw new AccountAccessError(413, "REQUEST_TOO_LARGE");
  });
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new AccountAccessError(400, "INVALID_REQUEST");
  }
}
function failure(error: unknown): Response {
  if (error instanceof JobsError && error.field)
    return reply({ code: error.code, field: error.field }, error.status);
  if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
  return reply({ code: "JOBS_UNAVAILABLE" }, 503);
}
/** The query as named values; a name the route does not know, or one given twice, is refused. */
export function query<Name extends string>(
  url: URL,
  names: readonly Name[],
): Record<Name, string | null> {
  const keys = [...url.searchParams.keys()];
  if (new Set(keys).size !== keys.length || keys.some((key) => !names.includes(key as Name)))
    throw new AccountAccessError(400, "INVALID_REQUEST");
  return Object.fromEntries(names.map((name) => [name, url.searchParams.get(name)])) as Record<
    Name,
    string | null
  >;
}
export function page(value: string | null): number {
  if (value === null) return 1;
  if (!/^[1-9]\d{0,3}$/.test(value)) throw new JobsError(400, "INVALID_REQUEST", "page");
  return Number(value);
}
/** What every change must carry; null when it does. */
export function changeRefusal(request: Request, base: string): Response | null {
  if (request.headers.get("origin") !== new URL(base).origin)
    return reply({ code: "INVALID_ORIGIN" }, 403);
  if (
    request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
    "application/json"
  )
    return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
  return null;
}

export function createJobsHandler(options: Options) {
  return async function jobs(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const path = url.pathname.replace(/^\/api\/jobs\/?/, "").split("/");
      const [a, b, c] = path;
      if (a === "public" && path.length <= 2) {
        if (request.method !== "GET") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        if (path.length === 1)
          return reply(
            await options.publicAds(query(url, ["city", "workTime", "womenOnly", "page"])),
          );
        query(url, []);
        return reply(await options.publicAd(b as string));
      }
      const service = options.service();
      const base = options.baseURL();
      if (!service || !base) return reply({ code: "JOBS_UNAVAILABLE" }, 503);
      const get = request.method === "GET";
      if (!get) {
        if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        const refused = changeRefusal(request, base);
        if (refused) return refused;
        query(url, []);
      }
      const headers = request.headers;
      if (path.length === 1 && get) {
        if (a === "saved")
          return reply(await service.saved(headers, { page: page(query(url, ["page"]).page) }));
        if (a === "applications")
          return reply(
            await service.applications(headers, { page: page(query(url, ["page"]).page) }),
          );
        if (a === "people") {
          const q = query(url, ["city", "now", "categoryId", "page"]);
          return reply(await service.people(headers, { ...q, page: page(q.page) }));
        }
      }
      if (a === "profile" && path.length === 1) {
        if (get) query(url, []);
        return reply(
          get
            ? await service.profile(headers)
            : await service.saveProfile(headers, await readBody(request)),
        );
      }
      if (a === "businesses" && b && path.length === 2) {
        if (get) {
          query(url, []);
          return reply(await service.businessAds(headers, b));
        }
        const { id, created } = await service.createAd(headers, b, await readBody(request));
        return reply({ id }, created ? 201 : 200);
      }
      if (a === "ads" && b && path.length === 2 && !get)
        return reply(await service.editAd(headers, b, await readBody(request)));
      if (a === "ads" && b && path.length === 3) {
        if (c === "own" && get) {
          query(url, []);
          return reply(await service.own(headers, b));
        }
        if (c === "candidates" && get) {
          const q = query(url, ["tab", "page"]);
          return reply(await service.candidates(headers, b, { tab: q.tab, page: page(q.page) }));
        }
        if (c === "save" && !get)
          return reply(await service.save(headers, b, await readBody(request)));
        if (c === "close" && !get)
          return reply(await service.closeAd(headers, b, await readBody(request)));
        if (c === "apply" && !get) {
          const { application, created } = await service.apply(headers, b, await readBody(request));
          return reply({ application }, created ? 201 : 200);
        }
      }
      if (a === "applications" && b && path.length === 3 && !get) {
        if (c === "withdraw" || c === "talk" || c === "decline")
          return reply(await service[c](headers, b, await readBody(request)));
      }
      return reply({ code: "NOT_FOUND" }, 404);
    } catch (error) {
      return failure(error);
    }
  };
}

/** POST /api/admin/jobs: the administration hides an ad or shows it again. */
export function createJobsAdminHandler(options: Pick<Options, "service" | "baseURL">) {
  return async function jobsAdmin(request: Request): Promise<Response> {
    try {
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      const service = options.service();
      const base = options.baseURL();
      if (!service || !base) return reply({ code: "JOBS_UNAVAILABLE" }, 503);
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

export function getJobsService(): JobsService | null {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createJobsService(auth, pool) : null;
}
const unavailable = (): never => {
  throw new AccountAccessError(503, "JOBS_UNAVAILABLE");
};
const baseURL = () => readAuthConfiguration()?.baseURL ?? null;
export const handleJobsRequest = createJobsHandler({
  service: getJobsService,
  publicAds: async (q) => readPublicJobAds(getAuthDatabasePool() ?? unavailable(), q),
  publicAd: async (adId) => readPublicJobAd(getAuthDatabasePool() ?? unavailable(), adId),
  baseURL,
});
export const handleJobsAdminRequest = createJobsAdminHandler({ service: getJobsService, baseURL });
