import { readAuthConfiguration } from "./auth";
import { DirectoryAccessError, type DirectoryService, getDirectoryService } from "./directory";
import { readJson } from "./flat-json";

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}

function input(request: Request) {
  return readJson(
    request,
    16_384,
    () => {
      throw new DirectoryAccessError(400, "INVALID_DIRECTORY_INPUT");
    },
    () => {
      throw new DirectoryAccessError(413, "REQUEST_TOO_LARGE");
    },
  );
}

/**
 * The administration's interface for "Tačke na mapi", used by its own screen
 * (/administracija/tacke-na-mapi) and by nothing else.
 *
 *   GET  /api/admin/map-points   → { businesses, more }: published, with an address, no point
 *   POST /api/admin/map-points   {"items":[{"businessId","latitude","longitude","version"}]}
 *                                → { results }: "set" or "skipped" with the reason, per business
 *
 * Every request is the administrator's: the service asks for an approved account with the
 * administrator's role, a live session and the account the page was drawn for
 * (X-AhiBizz-Account-ID). A change comes from this site only (the exact origin) as JSON, and
 * who asks is settled before a business is touched. While the app is closed the route answers
 * 403 APP_CLOSED to everyone but the administration (server/closed-api.ts).
 */
export function createMapPointsHttpHandler(
  service: Pick<DirectoryService, "listWithoutMapPoint" | "setMapPoints">,
  baseURL: string,
) {
  return async function mapPoints(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (url.pathname !== "/api/admin/map-points" || url.search)
        return reply({ code: "NOT_FOUND" }, 404);
      if (request.method === "GET")
        return reply(await service.listWithoutMapPoint(request.headers));
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (request.headers.get("origin") !== new URL(baseURL).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      return reply(await service.setMapPoints(request.headers, await input(request)));
    } catch (error) {
      if (error instanceof DirectoryAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "DIRECTORY_UNAVAILABLE" }, 503);
    }
  };
}

export async function handleMapPointsRequest(request: Request) {
  try {
    const service = getDirectoryService(),
      configuration = readAuthConfiguration();
    if (service && configuration)
      return await createMapPointsHttpHandler(service, configuration.baseURL)(request);
  } catch {
    /* Report configuration failures without exposing private configuration. */
  }
  return reply({ code: "DIRECTORY_UNAVAILABLE" }, 503);
}
