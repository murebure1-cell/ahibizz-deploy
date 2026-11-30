import { readAuthConfiguration } from "./auth";
import { AccountAccessError } from "./auth/accounts";
import { readFlatJson } from "./flat-json";
import { getOpeningMail, type OpeningMail } from "./opening-mail/service";

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}

/**
 * The administration's interface for "AhiBizz je otvoren", used by its own screen
 * (/administracija/otvaranje) and by nothing else.
 *
 *   GET  /api/admin/opening-mail   → who would get which form, and how many got it
 *   POST /api/admin/opening-mail   {"confirm": true, "expected": 12} → what was sent
 *
 * Every request is the administrator's (an approved account with the administrator's role, a
 * live session, X-AhiBizz-Account-ID for the account the page was drawn for), asked before the
 * body is read. A send comes from this site only (the exact origin) as JSON. While the app is
 * closed for the public the service refuses it (APP_CLOSED). An error names a code only.
 */
export function createOpeningMailHttpHandler(
  service: Pick<OpeningMail, "operator" | "status" | "send">,
  baseURL: string,
) {
  return async function openingMail(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (url.pathname !== "/api/admin/opening-mail" || url.search)
        return reply({ code: "NOT_FOUND" }, 404);
      if (request.method === "GET") return reply(await service.status(request.headers));
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (request.headers.get("origin") !== new URL(baseURL).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      // Who asks comes first: nothing of the request is read for anybody else.
      await service.operator(request.headers);
      const command = await readFlatJson(
        request,
        () => {
          throw new AccountAccessError(400, "INVALID_REQUEST");
        },
        () => {
          throw new AccountAccessError(413, "REQUEST_TOO_LARGE");
        },
      );
      if (
        !command ||
        typeof command !== "object" ||
        Array.isArray(command) ||
        Object.keys(command).some((key) => !["confirm", "expected"].includes(key)) ||
        (command as Record<string, unknown>).confirm !== true
      )
        throw new AccountAccessError(400, "INVALID_REQUEST");
      return reply(
        await service.send(request.headers, (command as Record<string, unknown>).expected),
      );
    } catch (error) {
      if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "OPENING_MAIL_UNAVAILABLE" }, 503);
    }
  };
}

export async function handleOpeningMailRequest(request: Request) {
  try {
    const service = getOpeningMail(),
      configuration = readAuthConfiguration();
    if (service && configuration)
      return await createOpeningMailHttpHandler(service, configuration.baseURL)(request);
  } catch {
    /* Report configuration failures without exposing private configuration. */
  }
  return reply({ code: "OPENING_MAIL_UNAVAILABLE" }, 503);
}
