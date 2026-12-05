import { preregistrationLimits } from "../lib/preregistration-import";
import { readAuthConfiguration } from "./auth";
import { AccountAccessError } from "./auth/accounts";
import { readFlatJson } from "./flat-json";
import { getPreregistrations, type Preregistrations } from "./preregistration/service";

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}

/** The prepared file as it was sent, refused once it grows past the agreed size. */
async function readFile(request: Request): Promise<Uint8Array> {
  const declared = request.headers.get("content-length");
  if (declared !== null && !(Number(declared) <= preregistrationLimits.file))
    throw new AccountAccessError(413, "FILE_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw new AccountAccessError(400, "INVALID_REQUEST");
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > preregistrationLimits.file) {
        await reader.cancel();
        throw new AccountAccessError(413, "FILE_TOO_LARGE");
      }
      parts.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes;
}

async function readCommand(request: Request, keys: readonly string[]) {
  const value = await readFlatJson(
    request,
    () => {
      throw new AccountAccessError(400, "INVALID_REQUEST");
    },
    () => {
      throw new AccountAccessError(413, "REQUEST_TOO_LARGE");
    },
  );
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    throw new AccountAccessError(400, "INVALID_REQUEST");
  return value as Record<string, unknown>;
}

/**
 * The administration's interface for pre-registrations, used by its own screen
 * (/administracija/pretprijave) and by nothing else.
 *
 *   POST /api/admin/preregistrations/check    the prepared file → what a run would create
 *   POST /api/admin/preregistrations/import   the prepared file → what was created
 *   GET  /api/admin/preregistrations/notice   → how many wait for the e-mail
 *   GET  /api/admin/preregistrations/mails    → the e-mail each waiting person would get
 *   POST /api/admin/preregistrations/notice   {"confirm": true, "expected": 12} → what was sent
 *   POST /api/admin/preregistrations/erase    {"email": "…", "confirm": true} → { erased: true }
 *
 * Every request is the administrator's: the service asks for an approved account with the
 * administrator's role, a live session and the account the page was drawn for
 * (X-AhiBizz-Account-ID), and it is asked before the request's body is read. A change comes
 * from this site only (the exact origin) as JSON. "check" writes nothing. Nothing a file or a
 * person holds is written to a log, and an error names a code and no detail.
 */
export function createPreregistrationHttpHandler(
  service: Pick<
    Preregistrations,
    "operator" | "check" | "run" | "notices" | "mails" | "sendNotices" | "erase"
  >,
  baseURL: string,
) {
  return async function preregistrations(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const action = /^\/api\/admin\/preregistrations\/([a-z]+)$/.exec(url.pathname)?.[1];
      if (
        !action ||
        !["check", "import", "notice", "mails", "erase"].includes(action) ||
        url.search
      )
        return reply({ code: "NOT_FOUND" }, 404);
      if (request.method === "GET") {
        if (action === "mails") return reply({ mails: await service.mails(request.headers) });
        if (action !== "notice") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        return reply(await service.notices(request.headers));
      }
      if (request.method !== "POST" || action === "mails")
        return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (request.headers.get("origin") !== new URL(baseURL).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      // Who asks comes first: nobody else's file is read or checked.
      await service.operator(request.headers);
      if (action === "check")
        return reply(await service.check(request.headers, await readFile(request)));
      if (action === "import")
        return reply(await service.run(request.headers, await readFile(request)));
      if (action === "notice") {
        const command = await readCommand(request, ["confirm", "expected"]);
        if (command.confirm !== true) throw new AccountAccessError(400, "INVALID_REQUEST");
        return reply(await service.sendNotices(request.headers, command.expected));
      }
      const command = await readCommand(request, ["email", "confirm"]);
      await service.erase(request.headers, command.email, command.confirm);
      return reply({ erased: true });
    } catch (error) {
      if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "PREREGISTRATION_UNAVAILABLE" }, 503);
    }
  };
}

export async function handlePreregistrationRequest(request: Request) {
  try {
    const service = getPreregistrations(),
      configuration = readAuthConfiguration();
    if (service && configuration)
      return await createPreregistrationHttpHandler(service, configuration.baseURL)(request);
  } catch {
    /* Report configuration failures without exposing private configuration. */
  }
  return reply({ code: "PREREGISTRATION_UNAVAILABLE" }, 503);
}
