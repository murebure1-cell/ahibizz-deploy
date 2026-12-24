import { getSearchBlockViewer } from "./account-blocks";
import { readAuthConfiguration } from "./auth";
import { AccountAccessError } from "./auth/accounts";
import { getConnectionsService } from "./connections";
import {
  DirectoryAccessError,
  type DirectoryService,
  getDirectoryService,
  getPublicDirectoryService,
  type PublicDirectoryService,
} from "./directory";
import { readBusinessOwner } from "./directory/business-owner";
import { readJson } from "./flat-json";
import { welcomeOwner } from "./welcome-message";

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}
function query(url: URL, allowed: string[]) {
  const result: Record<string, unknown> = {};
  for (const [key, value] of url.searchParams) {
    if (!allowed.includes(key) || Object.hasOwn(result, key))
      throw new DirectoryAccessError(400, "INVALID_DIRECTORY_INPUT");
    if (["page", "pageSize"].includes(key)) {
      if (!/^\d{1,3}$/.test(value)) throw new DirectoryAccessError(400, "INVALID_DIRECTORY_INPUT");
      result[key] = Number(value);
    } else if (key === "openNow" || key === "sisterLed" || key === "womenOnlyService") {
      if (value !== "1" && value !== "0")
        throw new DirectoryAccessError(400, "INVALID_DIRECTORY_INPUT");
      result[key] = value === "1";
    } else if (["latitude", "longitude", "radiusKm"].includes(key)) {
      if (!/^-?(?:0|[1-9]\d{0,2})(?:\.\d{1,6})?$/.test(value))
        throw new DirectoryAccessError(400, "INVALID_DIRECTORY_INPUT");
      result[key] = Number(value);
    } else result[key] = value;
  }
  return result;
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

function publicRead(request: Request): boolean {
  return (
    request.method === "GET" &&
    /^\/api\/directory\/(?:categories|businesses(?:\/[A-Za-z0-9-]{1,128})?)$/.test(
      new URL(request.url).pathname,
    )
  );
}

/** The owner's name as the business's page shows it: by the same rule, for the person who asks. */
async function ownerFor(businessId: string, headers: Headers) {
  const viewer = headers.get("cookie")
    ? await getConnectionsService()
        ?.readViewer(headers)
        .catch(() => null)
    : null;
  return readBusinessOwner(businessId, viewer?.id);
}

/**
 * `blockViewer` names the signed-in person who hides businesses of people they blocked, as on the
 * web pages. Such an answer is theirs alone: every reply is no-store and nothing here caches it.
 */
export function createPublicDirectoryHttpHandler(
  service: PublicDirectoryService,
  blockViewer = getSearchBlockViewer,
  readOwner = ownerFor,
) {
  return async (request: Request) => {
    try {
      if (!publicRead(request)) return reply({ code: "NOT_FOUND" }, 404);
      if (request.url.length > 8192) return reply({ code: "INVALID_DIRECTORY_INPUT" }, 400);
      const url = new URL(request.url);
      const path = url.pathname.slice("/api/directory".length);
      if (path === "/categories") {
        query(url, []);
        return reply(await service.categories());
      }
      if (path === "/businesses" && url.searchParams.has("istaknute")) {
        const { istaknute, page } = query(url, ["istaknute", "page"]);
        if (istaknute !== "sve" || (page !== undefined && typeof page !== "number"))
          return reply({ code: "INVALID_DIRECTORY_INPUT" }, 400);
        return reply(await service.homeAllPromotions(page, await blockViewer(request.headers)));
      }
      if (path === "/businesses") {
        const filters = query(url, [
          "q",
          "city",
          "page",
          "pageSize",
          "categoryId",
          "subcategoryId",
          "latitude",
          "longitude",
          "radiusKm",
          "openNow",
          "sisterLed",
          "womenOnlyService",
        ]);
        return reply(await service.listPublic(filters, false, await blockViewer(request.headers)));
      }
      query(url, []);
      const business = await service.readPublic(path.slice("/businesses/".length));
      return reply({
        business: { ...business, ownerPerson: await readOwner(business.id, request.headers) },
      });
    } catch (error) {
      if (error instanceof DirectoryAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "DIRECTORY_UNAVAILABLE" }, 503);
    }
  };
}

export function createDirectoryHttpHandler({
  service,
  baseURL,
  welcome,
}: {
  service: DirectoryService;
  baseURL: string;
  /** Greets the owner of a business the administration has just let out; never fails the decision. */
  welcome?: (headers: Headers, business: { id: string; title: string }) => Promise<unknown>;
}) {
  const handlePublic = createPublicDirectoryHttpHandler(service);
  return async function directoryHttp(request: Request) {
    try {
      if (publicRead(request)) return handlePublic(request);
      const url = new URL(request.url);
      if (!url.pathname.startsWith("/api/directory/")) return reply({ code: "NOT_FOUND" }, 404);
      if (request.url.length > 8192) return reply({ code: "INVALID_DIRECTORY_INPUT" }, 400);
      const path = url.pathname.slice("/api/directory".length);
      const resource =
        /^\/(mine|businesses|review)\/([A-Za-z0-9-]{1,128})(?:\/(publish|archive|recover|sestra|zene))?$/.exec(
          path,
        );
      const area = resource?.[1],
        id = resource?.[2],
        action = resource?.[3];
      if (request.method === "GET") {
        if (path === "/mine")
          return reply(
            await service.listOwn(request.headers, query(url, ["q", "page", "pageSize", "status"])),
          );
        if (path === "/review")
          return reply(
            await service.pending(request.headers, query(url, ["q", "page", "pageSize"])),
          );
        if (path === "/admin")
          return reply(
            await service.listAdmin(
              request.headers,
              query(url, ["q", "page", "pageSize", "status", "id"]),
            ),
          );
        if (id && !action) {
          query(url, []);
          if (area === "mine")
            return reply({ business: await service.readOwn(request.headers, id) });
        }
        return reply({ code: "NOT_FOUND" }, 404);
      }
      const create = request.method === "POST" && (path === "/mine" || path === "/categories");
      const change =
        request.method === "PATCH" && id && !action && (area === "mine" || area === "review");
      const move = request.method === "POST" && id && action && area === "mine";
      const remove = request.method === "DELETE" && area === "mine" && id && !action;
      if (!create && !change && !move && !remove) return reply({ code: "NOT_FOUND" }, 404);
      query(url, []);
      if (request.headers.get("origin") !== new URL(baseURL).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const body = await input(request);
      if (create && path === "/categories")
        return reply({ category: await service.createCategory(request.headers, body) }, 201);
      if (create)
        return reply(
          {
            business: await service.create(
              request.headers,
              body,
              request.headers.get("idempotency-key") ?? "",
            ),
          },
          201,
        );
      if (!id) return reply({ code: "NOT_FOUND" }, 404);
      if (change && area === "review") {
        const business = await service.moderate(request.headers, id, body);
        if (
          (body as { status?: unknown }).status === "published" &&
          business.status === "published"
        )
          await welcome?.(request.headers, business).catch(() => null);
        return reply({ business });
      }
      if (change) return reply({ business: await service.update(request.headers, id, body) });
      if (remove) return reply(await service.remove(request.headers, id, body));
      if (action === "publish")
        return reply({ business: await service.publish(request.headers, id, body) });
      if (action === "archive")
        return reply({ business: await service.archive(request.headers, id, body) });
      if (action === "recover")
        return reply({ business: await service.recover(request.headers, id, body) });
      if (action === "sestra")
        return reply({ business: await service.setSisterLed(request.headers, id, body) });
      if (action === "zene")
        return reply({ business: await service.setWomenOnlyService(request.headers, id, body) });
      return reply({ code: "NOT_FOUND" }, 404);
    } catch (error) {
      if (error instanceof DirectoryAccessError && error.field)
        return reply({ code: error.code, field: error.field }, error.status);
      if (error instanceof DirectoryAccessError || error instanceof AccountAccessError)
        return reply({ code: error.code }, error.status);
      return reply({ code: "DIRECTORY_UNAVAILABLE" }, 503);
    }
  };
}
export function createDirectoryRequestHandler({
  publicService = getPublicDirectoryService,
  privateService = getDirectoryService,
  configuration = readAuthConfiguration,
  welcome = welcomeOwner,
  blockViewer = getSearchBlockViewer,
}: {
  publicService?: () => PublicDirectoryService | null;
  privateService?: () => DirectoryService | null;
  configuration?: () => { baseURL: string } | null;
  welcome?: typeof welcomeOwner;
  blockViewer?: typeof getSearchBlockViewer;
} = {}) {
  return async (request: Request) => {
    try {
      if (publicRead(request)) {
        const service = publicService();
        return service
          ? createPublicDirectoryHttpHandler(service, blockViewer)(request)
          : reply({ code: "DIRECTORY_UNAVAILABLE" }, 503);
      }
      const settings = configuration(),
        service = privateService();
      if (!settings || !service) return reply({ code: "DIRECTORY_UNAVAILABLE" }, 503);
      return createDirectoryHttpHandler({ service, baseURL: settings.baseURL, welcome })(request);
    } catch {
      return reply({ code: "DIRECTORY_UNAVAILABLE" }, 503);
    }
  };
}

export const handleDirectoryRequest = createDirectoryRequestHandler();
