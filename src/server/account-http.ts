import { businessUuid } from "../lib/business-today";
import { membershipsCsv } from "./admin-memberships";
import { readStatisticsQuery, statisticsCsv } from "./admin-statistics";
import { readAuthConfiguration } from "./auth";
import {
  AccountAccessError,
  type AccountService,
  getAccountService,
  parseAccountListInput,
} from "./auth/accounts";
import { checkContribution } from "./community-rules";
import { logUnavailable } from "./unavailable-log";

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}

function csvReply(body: string, name: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function readAccountJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new AccountAccessError(400, "INVALID_REQUEST");
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      length += item.value.length;
      if (length > 4096) {
        await reader.cancel();
        throw new AccountAccessError(413, "REQUEST_TOO_LARGE");
      }
      parts.push(item.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new AccountAccessError(400, "INVALID_REQUEST");
  }
}

export function createAccountHttpHandler({
  service,
  baseURL,
}: {
  service: AccountService;
  baseURL: string;
}) {
  return async (request: Request) => {
    try {
      const url = new URL(request.url);
      const pathname = url.pathname;
      const target = /^\/api\/admin\/accounts\/([A-Za-z0-9_-]{1,128})$/.exec(pathname)?.[1];
      if (request.method === "GET") {
        if (pathname === "/api/account")
          return reply({ account: await service.read(request.headers) });
        if (pathname === "/api/account/overview" && !url.search)
          return reply({ overview: await service.overview(request.headers) });
        if (pathname === "/api/account/business-today") {
          const id = url.searchParams.get("djelatnost");
          if (url.searchParams.size && (url.searchParams.size !== 1 || !businessUuid(id)))
            throw new AccountAccessError(400, "INVALID_ACCOUNT_QUERY");
          return reply(await service.businessToday(request.headers, id));
        }
        if (pathname === "/api/admin/today" && !url.search)
          return reply({ queues: await service.adminToday(request.headers) });
        if (pathname === "/api/admin/overview" && !url.search)
          return reply({ overview: await service.adminOverview(request.headers) });
        if (pathname === "/api/admin/decisions" && !url.search)
          return reply({ decisions: await service.adminDecisions(request.headers) });
        if (pathname === "/api/admin/alerts" && !url.search)
          return reply({ alerts: await service.adminAlerts(request.headers) });
        if (pathname === "/api/admin/clanarine") {
          const download = url.search === "?izvoz=csv";
          if (url.search && !download) throw new AccountAccessError(400, "INVALID_ACCOUNT_QUERY");
          const data = await service.adminMemberships(request.headers, download);
          return download
            ? csvReply(membershipsCsv(data), "ahibizz-clanarine.csv")
            : reply({ memberships: data });
        }
        if (pathname === "/api/admin/statistics") {
          const query = readStatisticsQuery(url.searchParams);
          if (!query) throw new AccountAccessError(400, "INVALID_ACCOUNT_QUERY");
          const data = await service.adminStatistics(request.headers, query.days, query.csv);
          return query.csv
            ? csvReply(statisticsCsv(data), `ahibizz-statistika-${query.days}-dana.csv`)
            : reply({ statistics: data });
        }
        if (pathname === "/api/admin/accounts" || pathname === "/api/admin/accounts/ready") {
          const readyOnly = pathname.endsWith("/ready");
          if (!url.search && !readyOnly) return reply(await service.listPending(request.headers));
          if (request.url.length > 8192) throw new AccountAccessError(400, "INVALID_ACCOUNT_QUERY");
          const seen = new Set<string>();
          for (const key of url.searchParams.keys()) {
            if (!["approval", "page", "q"].includes(key) || seen.has(key))
              throw new AccountAccessError(400, "UNEXPECTED_FIELD");
            seen.add(key);
          }
          const page = url.searchParams.get("page");
          if (!page || !/^[1-9][0-9]*$/.test(page))
            throw new AccountAccessError(400, "INVALID_ACCOUNT_QUERY");
          const query = parseAccountListInput({
            approval: url.searchParams.get("approval"),
            page: Number(page),
            ...(url.searchParams.has("q") ? { q: url.searchParams.get("q") } : {}),
          });
          if (readyOnly && query.approval !== "pending")
            throw new AccountAccessError(400, "INVALID_ACCOUNT_QUERY");
          return reply(await service.listAccounts(request.headers, query, readyOnly));
        }
      }
      const passwordChange = pathname === "/api/account/password" && !url.search;
      if (request.method !== "PATCH" || (pathname !== "/api/account" && !target && !passwordChange))
        return reply({ code: "NOT_FOUND" }, 404);
      if (request.headers.get("origin") !== new URL(baseURL).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const value = await readAccountJson(request);
      if (passwordChange) {
        await service.changePassword(request.headers, value);
        return reply({ ok: true });
      }
      if (!target && value && typeof value === "object" && Object.hasOwn(value, "name")) {
        const denied = await checkContribution(request);
        if (denied) return denied;
      }
      if (target && value && typeof value === "object" && Object.hasOwn(value, "send"))
        return reply(await service.sendAccountMail(request.headers, target, value));
      return reply({
        account: target
          ? await service.decide(request.headers, target, value)
          : await service.update(request.headers, value),
      });
    } catch (error) {
      if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
      logUnavailable("Account request", error);
      return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
    }
  };
}

export async function handleAccountRequest(request: Request) {
  try {
    const configuration = readAuthConfiguration(),
      service = getAccountService();
    if (!configuration || !service) return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
    return createAccountHttpHandler({ service, baseURL: configuration.baseURL })(request);
  } catch (error) {
    logUnavailable("Account request", error);
    return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
  }
}
