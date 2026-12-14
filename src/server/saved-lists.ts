import type { Pool, PoolClient } from "pg";
import { favoriteId } from "../lib/favorites";
import {
  type SavedListPage,
  type SavedListSummary,
  type SavedListsResult,
  savedListLimits,
  savedListName,
} from "../lib/saved-lists";
import { readAccountJson } from "./account-http";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { readAuthConfiguration } from "./auth/config";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";
import { listDirectory, publicDto } from "./directory/read-service";
import type { PublicDirectoryBusiness } from "./directory/types";
import { publicEligibility } from "./favorites/service";

/**
 * Lists in "Sačuvano" (the owner's decision of 2026-12-11; migration 0092). Every read and write
 * asks for the signed-in account and touches only its own lists: each statement names the
 * account, so another account's list looks as if it did not exist (404). A business goes into a
 * list only while it is saved and anyone may see it; it is in at most one list of the account.
 */
function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}
const visible = `b.deleted_at IS NULL AND ${publicEligibility}`;

type Client = Pick<PoolClient, "query">;

/** The account's lists with their counts and up to four businesses each, newest list first. */
async function overview(client: Client, accountId: string): Promise<SavedListSummary[]> {
  const lists = (
    await client.query<{ id: string; name: string; count: number }>(
      `SELECT l.id,l.name,
        (SELECT count(*)::integer FROM saved_list_item i JOIN directory_business b ON b.id=i.business_id
          JOIN auth_user u ON u.id=b.owner_user_id WHERE i.list_id=l.id AND i.account_id=$1 AND ${visible}) AS count
       FROM saved_list l WHERE l.account_id=$1 ORDER BY l.updated_at DESC,l.id LIMIT ${savedListLimits.lists}`,
      [accountId],
    )
  ).rows;
  const picked = (
    await client.query<{ list_id: string; business_id: string }>(
      `SELECT list_id,business_id FROM (
         SELECT i.list_id,i.business_id,
           row_number() OVER (PARTITION BY i.list_id ORDER BY i.created_at DESC,i.business_id) AS n
         FROM saved_list_item i JOIN directory_business b ON b.id=i.business_id
           JOIN auth_user u ON u.id=b.owner_user_id
         WHERE i.account_id=$1 AND ${visible}) x
       WHERE n<=4 ORDER BY list_id,n`,
      [accountId],
    )
  ).rows;
  const businesses = new Map<string, PublicDirectoryBusiness>();
  const ids = [...new Set(picked.map((row) => row.business_id))];
  for (let page = 1; ids.length && page <= Math.ceil(ids.length / 50); page++) {
    const result = await listDirectory(
      client,
      { page, pageSize: 50 },
      `${publicEligibility} AND b.id=ANY($1::uuid[])`,
      [ids],
      true,
    );
    for (const item of result.items) businesses.set(item.id, publicDto(item));
    if (!result.hasMore) break;
  }
  return lists.map((list) => ({
    id: list.id,
    name: list.name,
    count: list.count,
    preview: picked
      .filter((row) => row.list_id === list.id)
      .map((row) => businesses.get(row.business_id))
      .filter((item): item is PublicDirectoryBusiness => Boolean(item)),
  }));
}

/** The account's own list, locked for a change; another account's list is not found. */
async function ownList(client: Client, accountId: string, id: string, lock = false) {
  if (!favoriteId(id)) fail(400, "INVALID_SAVED_LIST");
  const row = (
    await client.query<{ id: string; name: string }>(
      `SELECT id,name FROM saved_list WHERE id=$1 AND account_id=$2${lock ? " FOR UPDATE" : ""}`,
      [id.toLowerCase(), accountId],
    )
  ).rows[0];
  if (!row) fail(404, "SAVED_LIST_NOT_FOUND");
  return row;
}

/** Puts a saved, visible business into the list, out of any other list of the account. */
async function addTo(client: Client, accountId: string, listId: string, businessId: string) {
  if (!favoriteId(businessId)) fail(400, "INVALID_SAVED_LIST");
  const id = businessId.toLowerCase();
  const shown = await client.query(
    `SELECT 1 FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id WHERE b.id=$1 AND ${visible}`,
    [id],
  );
  if (shown.rowCount !== 1) fail(404, "BUSINESS_NOT_FOUND");
  const saved = await client.query(
    "SELECT 1 FROM business_favorite WHERE user_id=$1 AND business_id=$2 AND saved",
    [accountId, id],
  );
  if (saved.rowCount !== 1) fail(409, "BUSINESS_NOT_SAVED");
  const current = (
    await client.query<{ list_id: string }>(
      "SELECT list_id FROM saved_list_item WHERE account_id=$1 AND business_id=$2",
      [accountId, id],
    )
  ).rows[0];
  if (current?.list_id === listId) return;
  const full = (
    await client.query<{ n: number }>(
      "SELECT count(*)::integer AS n FROM saved_list_item WHERE list_id=$1 AND account_id=$2",
      [listId, accountId],
    )
  ).rows[0];
  if ((full?.n ?? 0) >= savedListLimits.items) fail(409, "SAVED_LIST_LIMIT");
  await client.query(
    `INSERT INTO saved_list_item(list_id,account_id,business_id) VALUES($1,$2,$3)
     ON CONFLICT(account_id,business_id) DO UPDATE SET list_id=EXCLUDED.list_id,created_at=now()`,
    [listId, accountId, id],
  );
  await client.query("UPDATE saved_list SET updated_at=now() WHERE id=$1 AND account_id=$2", [
    listId,
    accountId,
  ]);
}

function command(input: unknown, allowed: string[], required: string[]) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail(400, "INVALID_SAVED_LIST");
  const value = input as Record<string, unknown>;
  const keys = Object.keys(value);
  if (keys.some((key) => !allowed.includes(key)) || required.some((key) => !(key in value)))
    fail(400, "INVALID_SAVED_LIST");
  return value;
}

export function createSavedListsService({ auth, pool }: { auth: AuthService; pool: Pool }) {
  const access = createAccountAccess(auth);
  async function run<T>(
    headers: Headers,
    write: boolean,
    body: (client: PoolClient, accountId: string) => Promise<T>,
  ) {
    const scope = await access.session(headers);
    // A change names the account the page shows, so a page left open after switching accounts
    // never writes into the other one.
    if (write && !headers.get("X-AhiBizz-Account-ID")) fail(401, "ACCOUNT_IDENTITY_CHANGED");
    return accountTransaction(pool, async (client) => {
      const user = await access.authority(client, scope, false, write ? "write" : "read");
      return body(client, user.id);
    });
  }
  const changed = async (
    client: Client,
    accountId: string,
    listId?: string,
  ): Promise<SavedListsResult> => ({
    accountId,
    lists: await overview(client, accountId),
    ...(listId ? { listId } : {}),
  });
  return {
    overview(headers: Headers) {
      return run(headers, false, async (client, accountId) => changed(client, accountId));
    },
    async list(headers: Headers, id: string, page = 1): Promise<SavedListPage> {
      if (!Number.isInteger(page) || page < 1 || page > 10) fail(400, "INVALID_SAVED_LIST");
      return run(headers, false, async (client, accountId) => {
        const list = await ownList(client, accountId, id);
        const count = (
          await client.query<{ n: number }>(
            `SELECT count(*)::integer AS n FROM saved_list_item i JOIN directory_business b ON b.id=i.business_id
              JOIN auth_user u ON u.id=b.owner_user_id WHERE i.list_id=$1 AND i.account_id=$2 AND ${visible}`,
            [list.id, accountId],
          )
        ).rows[0];
        const result = await listDirectory(
          client,
          { page, pageSize: 20 },
          `${publicEligibility} AND EXISTS(SELECT 1 FROM saved_list_item i WHERE i.business_id=b.id AND i.list_id=$1 AND i.account_id=$2)`,
          [list.id, accountId],
          true,
        );
        return {
          accountId,
          list: { id: list.id, name: list.name, count: count?.n ?? 0 },
          items: result.items.map(publicDto),
          page,
          hasMore: result.hasMore,
        };
      });
    },
    async create(headers: Headers, input: unknown) {
      const value = command(input, ["name", "businessId"], ["name"]);
      const name = savedListName(value.name);
      if (!name || (value.businessId !== undefined && !favoriteId(value.businessId)))
        fail(400, "INVALID_SAVED_LIST");
      return run(headers, true, async (client, accountId) => {
        const lists = (
          await client.query<{ n: number }>(
            "SELECT count(*)::integer AS n FROM saved_list WHERE account_id=$1",
            [accountId],
          )
        ).rows[0];
        if ((lists?.n ?? 0) >= savedListLimits.lists) fail(409, "SAVED_LIST_LIMIT");
        const id = (
          await client.query<{ id: string }>(
            "INSERT INTO saved_list(account_id,name) VALUES($1,$2) RETURNING id",
            [accountId, name],
          )
        ).rows[0]?.id;
        if (!id) fail(503, "SAVED_LISTS_UNAVAILABLE");
        if (typeof value.businessId === "string")
          await addTo(client, accountId, id, value.businessId);
        return changed(client, accountId, id);
      });
    },
    async rename(headers: Headers, id: string, input: unknown) {
      const name = savedListName(command(input, ["name"], ["name"]).name);
      if (!name) fail(400, "INVALID_SAVED_LIST");
      return run(headers, true, async (client, accountId) => {
        const list = await ownList(client, accountId, id, true);
        await client.query(
          "UPDATE saved_list SET name=$1,updated_at=now() WHERE id=$2 AND account_id=$3",
          [name, list.id, accountId],
        );
        return changed(client, accountId, list.id);
      });
    },
    remove(headers: Headers, id: string) {
      return run(headers, true, async (client, accountId) => {
        const list = await ownList(client, accountId, id, true);
        await client.query("DELETE FROM saved_list WHERE id=$1 AND account_id=$2", [
          list.id,
          accountId,
        ]);
        return changed(client, accountId);
      });
    },
    add(headers: Headers, id: string, businessId: string) {
      return run(headers, true, async (client, accountId) => {
        const list = await ownList(client, accountId, id, true);
        await addTo(client, accountId, list.id, businessId);
        return changed(client, accountId, list.id);
      });
    },
    async take(headers: Headers, id: string, businessId: string) {
      if (!favoriteId(businessId)) fail(400, "INVALID_SAVED_LIST");
      return run(headers, true, async (client, accountId) => {
        const list = await ownList(client, accountId, id, true);
        await client.query(
          "DELETE FROM saved_list_item WHERE list_id=$1 AND account_id=$2 AND business_id=$3",
          [list.id, accountId, businessId.toLowerCase()],
        );
        await client.query("UPDATE saved_list SET updated_at=now() WHERE id=$1 AND account_id=$2", [
          list.id,
          accountId,
        ]);
        return changed(client, accountId, list.id);
      });
    },
  };
}
export type SavedListsService = ReturnType<typeof createSavedListsService>;

/** Everything a list holds for its account, for "Preuzmi svoje podatke". */
export async function exportSavedLists(client: Client, accountId: string, limit: number) {
  const favorites = (
    await client.query(
      `SELECT b.title AS "business",f.updated_at AS "savedAt" FROM business_favorite f
       JOIN directory_business b ON b.id=f.business_id
       WHERE f.user_id=$1 AND f.saved ORDER BY f.updated_at,f.business_id LIMIT ${limit}`,
      [accountId],
    )
  ).rows;
  const lists = (
    await client.query(
      `SELECT l.name,l.created_at AS "createdAt",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('business',b.title,'addedAt',i.created_at)
                    ORDER BY i.created_at,i.business_id)
                  FROM saved_list_item i JOIN directory_business b ON b.id=i.business_id
                  WHERE i.list_id=l.id AND i.account_id=l.account_id),'[]'::jsonb) AS businesses
       FROM saved_list l WHERE l.account_id=$1 ORDER BY l.created_at,l.id LIMIT ${limit}`,
      [accountId],
    )
  ).rows;
  return { businesses: favorites, lists };
}

const reply = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", Pragma: "no-cache" },
  });

/**
 * /api/saved-lists: GET the lists; GET /{id}?page= one list; POST a new list ({name,
 * businessId?}); PATCH /{id} a new name; DELETE /{id} the list; PUT and DELETE
 * /{id}/businesses/{businessId} a business into or out of it. Every change comes from the app's
 * own origin, as with the saved businesses.
 */
export function createSavedListsHttpHandler({
  service,
  baseURL,
}: {
  service: SavedListsService;
  baseURL: string;
}) {
  return async (request: Request) => {
    try {
      if (request.url.length > 4096) fail(400, "INVALID_SAVED_LIST");
      const url = new URL(request.url);
      const match =
        /^\/api\/saved-lists(?:\/([a-f0-9-]{36})(?:\/businesses\/([a-f0-9-]{36}))?)?\/?$/i.exec(
          url.pathname,
        );
      if (!match) return reply({ code: "NOT_FOUND" }, 404);
      const [, listId, businessId] = match;
      const method = request.method;
      if (method === "GET") {
        if (businessId) return reply({ code: "NOT_FOUND" }, 404);
        if (!listId) {
          if (url.search) fail(400, "INVALID_SAVED_LIST");
          return reply(await service.overview(request.headers));
        }
        const pages = url.searchParams.getAll("page");
        if (
          [...url.searchParams.keys()].some((key) => key !== "page") ||
          pages.length > 1 ||
          (pages[0] !== undefined && !/^[1-9]\d?$/.test(pages[0]))
        )
          fail(400, "INVALID_SAVED_LIST");
        return reply(await service.list(request.headers, listId, Number(pages[0] ?? "1")));
      }
      if (url.search) fail(400, "INVALID_SAVED_LIST");
      if (request.headers.get("origin") !== new URL(baseURL).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      const json = async () => {
        if (
          request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
          "application/json"
        )
          throw new AccountAccessError(415, "INVALID_CONTENT_TYPE");
        return readAccountJson(request);
      };
      if (!listId && method === "POST")
        return reply(await service.create(request.headers, await json()));
      if (listId && !businessId && method === "PATCH")
        return reply(await service.rename(request.headers, listId, await json()));
      if (listId && !businessId && method === "DELETE")
        return reply(await service.remove(request.headers, listId));
      if (listId && businessId && method === "PUT")
        return reply(await service.add(request.headers, listId, businessId));
      if (listId && businessId && method === "DELETE")
        return reply(await service.take(request.headers, listId, businessId));
      return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
    } catch (error) {
      if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "SAVED_LISTS_UNAVAILABLE" }, 503);
    }
  };
}

export async function handleSavedListsRequest(request: Request) {
  try {
    const config = readAuthConfiguration(),
      auth = getAuthService(),
      pool = getAuthDatabasePool();
    if (!config || !auth || !pool) return reply({ code: "SAVED_LISTS_UNAVAILABLE" }, 503);
    return createSavedListsHttpHandler({
      service: createSavedListsService({ auth, pool }),
      baseURL: config.baseURL,
    })(request);
  } catch {
    return reply({ code: "SAVED_LISTS_UNAVAILABLE" }, 503);
  }
}
