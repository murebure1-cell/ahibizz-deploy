import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  readSavedListPage,
  readSavedListsOverview,
  savedListLimits,
  savedListName,
} from "../src/lib/saved-lists";
import type { AuthService } from "../src/server/auth/service";
import {
  createSavedListsHttpHandler,
  createSavedListsService,
  type SavedListsService,
} from "../src/server/saved-lists";

const alice = "alice_account_1",
  bob = "bob_account_2";
const aliceList = "11111111-1111-4111-8111-111111111111",
  business = "22222222-2222-4222-8222-222222222222";

test("a list's name is trimmed, 1 to 50 characters and has no control characters", () => {
  assert.equal(savedListName("  Vikend u Mostaru  "), "Vikend u Mostaru");
  assert.equal(savedListName("Ćevapi 🥙"), "Ćevapi 🥙");
  // The field counts characters, not UTF-16 units: fifty emoji are fifty characters.
  assert.equal(savedListName("🥙".repeat(50)), "🥙".repeat(50));
  assert.equal(savedListName("a".repeat(51)), null);
  for (const bad of ["", "   ", "Lista\u0000", "Red\nnovi", 7, null, undefined, ["Lista"]])
    assert.equal(savedListName(bad), null, String(bad));
  assert.deepEqual(savedListLimits, { lists: 50, items: 200, name: 50 });
});

test("the browser accepts only its own account's lists, in their limits", () => {
  const list = { id: aliceList, name: "Primjer lista", count: 1, preview: [] };
  assert.deepEqual(readSavedListsOverview({ accountId: alice, lists: [list] }, alice), {
    accountId: alice,
    lists: [list],
  });
  for (const bad of [
    { accountId: bob, lists: [list] },
    { accountId: alice, lists: [{ ...list, name: " Primjer" }] },
    { accountId: alice, lists: [list, list] },
    { accountId: alice, lists: [{ ...list, count: -1 }] },
    {
      accountId: alice,
      lists: [{ ...list, preview: [{ id: business, title: "X", ownerId: bob }] }],
    },
    { accountId: alice, lists: Array.from({ length: 51 }, () => list) },
  ])
    assert.throws(() => readSavedListsOverview(bad, alice));
  assert.throws(() =>
    readSavedListPage(
      {
        accountId: alice,
        list: { id: aliceList, name: "Primjer", count: 0 },
        items: [],
        page: 2,
        hasMore: false,
      },
      alice,
      1,
    ),
  );
});

/** Every statement on the lists names the account, so no query can reach another's list. */
test("each statement on the lists is scoped to the signed-in account", () => {
  const source = readFileSync(new URL("../src/server/saved-lists.ts", import.meta.url), "utf8");
  const statements = [...source.matchAll(/(["`])((?:SELECT|INSERT|UPDATE|DELETE)[\s\S]*?)\1/g)]
    .map((match) => match[2] ?? "")
    .filter((sql) => /saved_list/.test(sql));
  assert.ok(statements.length >= 10, "the module's statements are found");
  for (const sql of statements) assert.match(sql, /account_id/, sql);
  // Nothing on the lists is ever read for anyone else: no administration path, no public read.
  assert.doesNotMatch(source, /role\s*=\s*'owner'|founder/);
});

/**
 * A database that keeps two accounts' lists in memory and answers the service's statements:
 * enough to show that one account cannot read, rename, empty or delete the other's list.
 */
function fakeDatabase() {
  const lists = [{ id: aliceList, account: alice, name: "Aliceina lista" }];
  const writes: string[] = [];
  const client = {
    async query(sql: string, values: unknown[] = []) {
      const text = sql.replace(/\s+/g, " ");
      if (/^(BEGIN|SET LOCAL|COMMIT|ROLLBACK)/.test(text)) return { rows: [], rowCount: 0 };
      if (/FROM auth_user WHERE id = \$1/.test(text))
        return {
          rowCount: 1,
          rows: [
            {
              id: values[0],
              name: "Primjer",
              email: "primjer@fixture.invalid",
              emailVerified: true,
              role: "member",
              approval: "approved",
            },
          ],
        };
      if (/locked_session/.test(text)) return { rowCount: 1, rows: [{ id: values[0] }] };
      if (/^SELECT id,name FROM saved_list WHERE id=\$1 AND account_id=\$2/.test(text)) {
        const rows = lists
          .filter((list) => list.id === values[0] && list.account === values[1])
          .map(({ id, name }) => ({ id, name }));
        return { rows, rowCount: rows.length };
      }
      if (/^(UPDATE|DELETE|INSERT)/.test(text)) writes.push(text);
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  return { pool: { connect: async () => client }, writes };
}
function fakeAuth() {
  return {
    api: {
      async getSession({ headers }: { headers: Headers }) {
        const user = headers.get("cookie")?.replace("korisnik=", "");
        if (!user) return null;
        return {
          session: { id: `session-${user}`, userId: user, token: `token-${user}` },
          user: { id: user },
        };
      },
    },
  } as unknown as AuthService;
}
const signed = (user: string) =>
  new Headers({ cookie: `korisnik=${user}`, "X-AhiBizz-Account-ID": user });

test("another account's list looks as if it did not exist and is never changed", async () => {
  const { pool, writes } = fakeDatabase();
  const service = createSavedListsService({
    auth: fakeAuth(),
    pool: pool as unknown as Parameters<typeof createSavedListsService>[0]["pool"],
  });
  const missing = { status: 404, code: "SAVED_LIST_NOT_FOUND" };
  await assert.rejects(service.list(signed(bob), aliceList), missing);
  await assert.rejects(service.rename(signed(bob), aliceList, { name: "Moja sada" }), missing);
  await assert.rejects(service.remove(signed(bob), aliceList), missing);
  await assert.rejects(service.add(signed(bob), aliceList, business), missing);
  await assert.rejects(service.take(signed(bob), aliceList, business), missing);
  assert.deepEqual(writes, []);
  // The owner reaches it; a guest reaches nothing.
  await service.rename(signed(alice), aliceList, { name: "Vikend" });
  assert.ok(writes.some((sql) => /^UPDATE saved_list SET name=\$1/.test(sql)));
  await assert.rejects(service.overview(new Headers()), { status: 401 });
  // A change without the account the page shows is refused before anything is read.
  await assert.rejects(service.remove(new Headers({ cookie: `korisnik=${alice}` }), aliceList), {
    status: 401,
    code: "ACCOUNT_IDENTITY_CHANGED",
  });
});

test("the interface routes each change, from the app's own origin and as JSON", async () => {
  const calls: string[] = [];
  const result = { accountId: alice, lists: [] };
  const service = new Proxy(
    {},
    {
      get:
        (_target, name: string) =>
        async (_headers: Headers, ...rest: unknown[]) => {
          calls.push([name, ...rest.map((value) => JSON.stringify(value))].join(" "));
          return result;
        },
    },
  ) as SavedListsService;
  const http = createSavedListsHttpHandler({ service, baseURL: "https://ahibizz.example" });
  const call = (method: string, path: string, body?: unknown, headers: HeadersInit = {}) =>
    http(
      new Request(`https://ahibizz.example${path}`, {
        method,
        headers: {
          origin: "https://ahibizz.example",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  assert.equal((await call("GET", "/api/saved-lists")).status, 200);
  assert.equal((await call("GET", `/api/saved-lists/${aliceList}?page=2`)).status, 200);
  assert.equal((await call("POST", "/api/saved-lists", { name: "Nova" })).status, 200);
  assert.equal((await call("PATCH", `/api/saved-lists/${aliceList}`, { name: "Ime" })).status, 200);
  assert.equal((await call("DELETE", `/api/saved-lists/${aliceList}`)).status, 200);
  assert.equal(
    (await call("PUT", `/api/saved-lists/${aliceList}/businesses/${business}`)).status,
    200,
  );
  assert.equal(
    (await call("DELETE", `/api/saved-lists/${aliceList}/businesses/${business}`)).status,
    200,
  );
  assert.deepEqual(calls, [
    "overview",
    `list "${aliceList}" 2`,
    'create {"name":"Nova"}',
    `rename "${aliceList}" {"name":"Ime"}`,
    `remove "${aliceList}"`,
    `add "${aliceList}" "${business}"`,
    `take "${aliceList}" "${business}"`,
  ]);
  calls.length = 0;
  // Another origin, a form instead of JSON, an unknown address or method, a bad page: refused
  // before the service is asked.
  assert.equal(
    (await call("POST", "/api/saved-lists", { name: "X" }, { origin: "https://drugi.example" }))
      .status,
    403,
  );
  assert.equal(
    (
      await call("POST", "/api/saved-lists", undefined, {
        "content-type": "application/x-www-form-urlencoded",
      })
    ).status,
    415,
  );
  assert.equal((await call("GET", "/api/saved-lists/nije-id")).status, 404);
  assert.equal((await call("POST", `/api/saved-lists/${aliceList}`, { name: "X" })).status, 405);
  assert.equal((await call("GET", `/api/saved-lists/${aliceList}?page=0`)).status, 400);
  assert.equal((await call("GET", "/api/saved-lists?drugo=1")).status, 400);
  assert.deepEqual(calls, []);
});
