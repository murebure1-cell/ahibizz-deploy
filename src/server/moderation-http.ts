import { openingState } from "../lib/opening";
import { readAuthConfiguration } from "./auth/config";
import { authIpAddressHeaders } from "./auth/ingress";
import { readFlatJson } from "./flat-json";
import { getModerationServices } from "./moderation";
import type { InspectionService } from "./moderation/inspection";
import type { OwnWarnings } from "./moderation/own";
import type { BusinessReports } from "./moderation/reports";
import type { ModerationService } from "./moderation/service";
import { moderationFailure } from "./moderation/transaction";
import { imageTypes, ModerationError, readPage, readSlot, refuse } from "./moderation/validation";
import type { ReviewReports } from "./reviews/reports";

/**
 * The moderation endpoints (spec docs/OPOMENE-I-RECENZIJE.md section 5):
 *
 * - /api/admin/moderation/…  the administration (role 'owner'); every write carries the
 *   operator in X-AhiBizz-Account-ID.
 * - /api/inspection/…        the inspector's own tasks.
 * - /api/moderation/own      the owner's warnings; /api/moderation/reports anyone's report.
 *
 * A write comes from this site only (the exact origin), as a small flat JSON object with known
 * keys, or as the raw bytes of one JPEG, PNG or WebP image of at most 4 MB. Images are answered
 * to the administration only, never cached and never sniffed. A refusal names a code and nothing
 * else; nothing a person wrote is ever written to a log.
 */
const noStore = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(body, { status, headers: { ...noStore, ...headers } });
const maxImage = 4 * 1024 * 1024;
const uuid = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const account = "[A-Za-z0-9_-]{1,128}";

function failure(error: unknown): Response {
  const refused = moderationFailure(error);
  const details = refused instanceof ModerationError ? refused.details : {};
  return reply({ ...details, code: refused.code }, refused.status);
}

function sameOrigin(request: Request, baseURL: string) {
  if (request.headers.get("origin") !== new URL(baseURL).origin) refuse(403, "INVALID_ORIGIN");
}
function operatorBound(request: Request) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(request.headers.get("X-AhiBizz-Account-ID") ?? ""))
    refuse(401, "ACCOUNT_IDENTITY_CHANGED");
}
function contentType(request: Request) {
  return request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
}
async function json(request: Request): Promise<unknown> {
  if (contentType(request) !== "application/json") refuse(415, "INVALID_CONTENT_TYPE");
  return readFlatJson(
    request,
    () => refuse(400, "INVALID_REQUEST"),
    () => refuse(413, "REQUEST_TOO_LARGE"),
  );
}
/** An empty JSON object, the body of an action that needs nothing else. */
async function emptyBody(request: Request) {
  const value = await json(request);
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length)
    refuse(400, "INVALID_REQUEST");
}
export async function readModerationImage(request: Request): Promise<Uint8Array> {
  if (!imageTypes.has(contentType(request))) refuse(415, "INVALID_CONTENT_TYPE");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxImage) refuse(413, "REQUEST_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) refuse(400, "INVALID_REQUEST");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxImage) {
        await reader.cancel();
        refuse(413, "REQUEST_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (length === 0) refuse(400, "INVALID_REQUEST");
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
/** Query keys allowed on a GET; each at most once. */
function query(url: URL, allowed: readonly string[]) {
  const seen = new Set<string>();
  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key) || seen.has(key)) refuse(400, "INVALID_REQUEST");
    seen.add(key);
  }
}
function image(bytes: Buffer | Uint8Array, mime: string) {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      ...noStore,
      "Content-Type": mime,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
function route(path: string, pattern: string) {
  return new RegExp(`^${pattern}$`).exec(path);
}

type AdminService = Pick<
  ModerationService,
  | "queue"
  | "dismissReport"
  | "inspectors"
  | "inspectorList"
  | "markInspector"
  | "unmarkInspector"
  | "sendInspector"
  | "cancelInspection"
  | "closeInspection"
  | "account"
  | "warningBusinesses"
  | "warn"
  | "putWarningImage"
  | "image"
  | "suspendAccount"
>;
type Options<T> = { service: () => T | null; baseURL: () => string | null };

export function createModerationAdminHandler({ service, baseURL }: Options<AdminService>) {
  return async (request: Request): Promise<Response> => {
    try {
      if (request.url.length > 8192) refuse(400, "INVALID_REQUEST");
      const base = baseURL();
      const api = service();
      if (!base || !api) refuse(503, "MODERATION_UNAVAILABLE");
      const url = new URL(request.url);
      const path = url.pathname.replace(/^\/api\/admin\/moderation/, "");
      const { method, headers } = request;
      if (method === "GET") {
        if (path === "/queue") {
          query(url, ["state", "page"]);
          return reply(
            await api.queue(
              headers,
              url.searchParams.get("state"),
              readPage(url.searchParams.get("page")),
            ),
          );
        }
        if (path === "/businesses") {
          query(url, ["page", "q"]);
          return reply(
            await api.warningBusinesses(
              headers,
              readPage(url.searchParams.get("page")),
              url.searchParams.get("q"),
            ),
          );
        }
        if (path === "/inspectors") {
          query(url, ["city"]);
          return reply({ items: await api.inspectors(headers, url.searchParams.get("city")) });
        }
        query(url, []);
        if (path === "/inspectors/list") return reply({ items: await api.inspectorList(headers) });
        let match = route(path, `/accounts/(${account})`);
        if (match) return reply(await api.account(headers, match[1]));
        match = route(path, `/images/(inspection|warning)/(${uuid})/([1-4])`);
        if (match) {
          const found = await api.image(
            headers,
            match[1] as "inspection" | "warning",
            match[2],
            readSlot(match[3]),
          );
          return image(found.bytes, found.mime);
        }
        return reply({ code: "NOT_FOUND" }, 404);
      }
      if (!["POST", "PUT", "DELETE"].includes(method)) return reply({ code: "NOT_FOUND" }, 404);
      if (url.search) refuse(400, "INVALID_REQUEST");
      sameOrigin(request, base);
      operatorBound(request);
      if (method === "POST") {
        if (path === "/inspections")
          return reply(await api.sendInspector(headers, await json(request)));
        if (path === "/warnings") return reply(await api.warn(headers, await json(request)));
        let match = route(path, `/reports/(${uuid})/dismiss`);
        if (match) {
          await emptyBody(request);
          return reply(await api.dismissReport(headers, match[1]));
        }
        match = route(path, `/inspections/(${uuid})/(cancel|close)`);
        if (match) {
          await emptyBody(request);
          return reply(
            match[2] === "cancel"
              ? await api.cancelInspection(headers, match[1])
              : await api.closeInspection(headers, match[1]),
          );
        }
        match = route(path, `/accounts/(${account})/suspend`);
        if (match) return reply(await api.suspendAccount(headers, match[1], await json(request)));
        return reply({ code: "NOT_FOUND" }, 404);
      }
      const inspector = route(path, `/inspectors/(${account})`);
      if (inspector && method === "PUT") {
        const body = await json(request);
        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          Object.keys(body).some((key) => key !== "areas")
        )
          refuse(400, "INVALID_REQUEST");
        return reply(
          await api.markInspector(headers, inspector[1], (body as { areas?: unknown }).areas),
        );
      }
      if (inspector && method === "DELETE")
        return reply(await api.unmarkInspector(headers, inspector[1]));
      const photo = route(path, `/warnings/(${uuid})/images/([1-4])`);
      if (photo && method === "PUT") {
        const slot = readSlot(photo[2]);
        return reply(
          await api.putWarningImage(headers, photo[1], slot, await readModerationImage(request)),
        );
      }
      return reply({ code: "NOT_FOUND" }, 404);
    } catch (error) {
      return failure(error);
    }
  };
}

type TaskService = Pick<
  InspectionService,
  "tasks" | "task" | "putImage" | "deleteImage" | "finding"
>;
export function createInspectionHandler({ service, baseURL }: Options<TaskService>) {
  return async (request: Request): Promise<Response> => {
    try {
      if (request.url.length > 8192) refuse(400, "INVALID_REQUEST");
      const base = baseURL();
      const api = service();
      if (!base || !api) refuse(503, "MODERATION_UNAVAILABLE");
      const url = new URL(request.url);
      if (url.search) refuse(400, "INVALID_REQUEST");
      const path = url.pathname.replace(/^\/api\/inspection/, "");
      const { method, headers } = request;
      if (method === "GET") {
        if (path === "/tasks") return reply(await api.tasks(headers));
        const one = route(path, `/tasks/(${uuid})`);
        if (one) return reply({ task: await api.task(headers, one[1]) });
        return reply({ code: "NOT_FOUND" }, 404);
      }
      const photo = route(path, `/tasks/(${uuid})/images/([1-4])`);
      const finding = route(path, `/tasks/(${uuid})/finding`);
      if (!(photo && (method === "PUT" || method === "DELETE")) && !(finding && method === "POST"))
        return reply({ code: "NOT_FOUND" }, 404);
      sameOrigin(request, base);
      if (finding) return reply(await api.finding(headers, finding[1], await json(request)));
      const [, id, slotText] = photo as RegExpExecArray;
      const slot = readSlot(slotText);
      if (method === "DELETE") return reply(await api.deleteImage(headers, id, slot));
      return reply(await api.putImage(headers, id, slot, await readModerationImage(request)));
    } catch (error) {
      return failure(error);
    }
  };
}

export function createModerationPublicHandler(options: {
  own: () => Pick<OwnWarnings, "own"> | null;
  reports: () => Pick<BusinessReports, "submit"> | null;
  baseURL: () => string | null;
  /** Whether the app is closed until the opening: a report is then refused and not stored. */
  closed: () => boolean;
  sender?: (request: Request) => string | null;
}) {
  return async (request: Request): Promise<Response> => {
    try {
      if (request.url.length > 8192) refuse(400, "INVALID_REQUEST");
      const url = new URL(request.url);
      if (url.search) refuse(400, "INVALID_REQUEST");
      const path = url.pathname.replace(/^\/api\/moderation/, "");
      if (path === "/own" && request.method === "GET") {
        const own = options.own();
        if (!own) refuse(503, "MODERATION_UNAVAILABLE");
        return reply({ items: await own.own(request.headers) });
      }
      if (path !== "/reports" || request.method !== "POST")
        return reply({ code: "NOT_FOUND" }, 404);
      if (options.closed()) refuse(503, "APP_CLOSED");
      const base = options.baseURL();
      const reports = options.reports();
      if (!base || !reports) refuse(503, "MODERATION_UNAVAILABLE");
      sameOrigin(request, base);
      const result = await reports.submit(
        request.headers,
        await json(request),
        options.sender?.(request) ?? null,
      );
      if (!result.sent)
        return reply({ code: result.bound === "everyone" ? "REPORTS_FULL" : "RATE_LIMITED" }, 429, {
          "Retry-After": String(result.retryAfter),
        });
      return reply({ sent: true });
    } catch (error) {
      return failure(error);
    }
  };
}

type ReviewReportsAdmin = Pick<ReviewReports, "list" | "image" | "remove" | "keep" | "inspect">;
/**
 * The administration's reported reviews (`/api/admin/review-reports`, spec section 5.8): the
 * list, the owner's attachment, and removing, keeping or inspecting. Writes as above.
 */
export function createReviewReportsAdminHandler({ service, baseURL }: Options<ReviewReportsAdmin>) {
  return async (request: Request): Promise<Response> => {
    try {
      if (request.url.length > 8192) refuse(400, "INVALID_REQUEST");
      const base = baseURL();
      const api = service();
      if (!base || !api) refuse(503, "MODERATION_UNAVAILABLE");
      const url = new URL(request.url);
      const path = url.pathname.replace(/^\/api\/admin\/review-reports/, "");
      const { method, headers } = request;
      if (method === "GET") {
        if (path === "" || path === "/") {
          query(url, ["state", "page"]);
          return reply(
            await api.list(
              headers,
              url.searchParams.get("state"),
              readPage(url.searchParams.get("page")),
            ),
          );
        }
        query(url, []);
        const attachment = route(path, `/(${uuid})/image`);
        if (attachment) {
          const found = await api.image(headers, attachment[1]);
          return image(found.bytes, found.mime);
        }
        return reply({ code: "NOT_FOUND" }, 404);
      }
      const action = route(path, `/(${uuid})/(remove|keep|inspect)`);
      if (method !== "POST" || !action) return reply({ code: "NOT_FOUND" }, 404);
      if (url.search) refuse(400, "INVALID_REQUEST");
      sameOrigin(request, base);
      operatorBound(request);
      const body = await json(request);
      if (action[2] === "remove") return reply(await api.remove(headers, action[1], body));
      if (action[2] === "keep") return reply(await api.keep(headers, action[1], body));
      return reply(await api.inspect(headers, action[1], body));
    } catch (error) {
      return failure(error);
    }
  };
}

const configuredBase = () => readAuthConfiguration()?.baseURL ?? null;
export const handleModerationAdmin = createModerationAdminHandler({
  service: () => getModerationServices()?.admin ?? null,
  baseURL: configuredBase,
});
export const handleInspection = createInspectionHandler({
  service: () => getModerationServices()?.inspection ?? null,
  baseURL: configuredBase,
});
export const handleModerationPublic = createModerationPublicHandler({
  own: () => getModerationServices()?.own ?? null,
  reports: () => getModerationServices()?.reports ?? null,
  baseURL: configuredBase,
  closed: () => openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
  sender: (request) => {
    const [header] = authIpAddressHeaders(readAuthConfiguration()?.ingress);
    return header ? request.headers.get(header) : null;
  },
});
export const handleReviewReportsAdmin = createReviewReportsAdminHandler({
  service: () => getModerationServices()?.reviewReports ?? null,
  baseURL: configuredBase,
});
