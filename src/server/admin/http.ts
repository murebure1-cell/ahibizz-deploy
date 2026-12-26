import type { PoolClient } from "pg";
import { readAuthConfiguration } from "../auth";
import { AccountAccessError, type AccountService, getAccountService } from "../auth/accounts";
import { readJson } from "../flat-json";
import { logUnavailable } from "../system-log";

/**
 * The administration's own addresses: each is one read or one change, checked here the same way.
 * The session must be the administrator's and the screen drawn for that account; a change comes
 * only from our own page, as small JSON.
 */
type Context = { params: Promise<Record<string, string>> };
type Given = { url: URL; params: Record<string, string> };

const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };
export const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: noStore });
export function refuse(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}

/** A change comes only from our own page. */
export function ownPageOnly(request: Request) {
  const { baseURL } = readAuthConfiguration() ?? refuse(503, "ACCOUNT_UNAVAILABLE");
  if (request.headers.get("origin") !== new URL(baseURL).origin) refuse(403, "INVALID_ORIGIN");
}

/** For work that is more than one read or one change; it asks the service itself who asks. */
export function adminRoute(
  work: (service: AccountService, request: Request, given: Given) => Promise<Response>,
) {
  return async (request: Request, context: Context): Promise<Response> => {
    try {
      const service = getAccountService();
      if (!service) return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
      return await work(service, request, {
        url: new URL(request.url),
        params: await context.params,
      });
    } catch (error) {
      if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
      logUnavailable("Administration request", error);
      return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
    }
  };
}

/** GET: `{ [field]: what was read }`. */
export const adminRead = (
  field: string,
  read: (client: PoolClient, given: Given) => Promise<unknown>,
) =>
  adminRoute(async (service, request, given) =>
    reply({
      [field]: await service.adminRead(request.headers, (client) => read(client, given)),
    }),
  );

/** GET: a table as a CSV file. A plain link downloads it, so it names no expected account. */
export const adminDownload = (
  name: string,
  read: (client: PoolClient, given: Given) => Promise<string>,
) =>
  adminRoute(
    async (service, request, given) =>
      new Response(
        await service.adminRead(request.headers, (client) => read(client, given), false),
        {
          headers: {
            ...noStore,
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${name}"`,
            "X-Content-Type-Options": "nosniff",
          },
        },
      ),
  );

/** POST, PATCH, DELETE: one change, in one transaction with the check of who makes it. */
export const adminWrite = (
  write: (
    client: PoolClient,
    given: Given & { actorId: string; body: unknown },
  ) => Promise<unknown>,
) =>
  adminRoute(async (service, request, given) => {
    ownPageOnly(request);
    if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? ""))
      refuse(415, "INVALID_CONTENT_TYPE");
    const body = await readJson(
      request,
      16_384,
      () => refuse(400, "INVALID_REQUEST"),
      () => refuse(413, "REQUEST_TOO_LARGE"),
    );
    return reply(
      await service.adminWrite(request.headers, (client, actor) =>
        write(client, { ...given, actorId: actor.id, body }),
      ),
    );
  });
