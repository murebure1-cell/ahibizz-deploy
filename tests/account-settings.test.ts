import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  AccountSettingsError,
  accountSettingsActorRequest,
  accountSettingsRequest,
  appearanceUpdate,
  readAccountSettings,
  saveAccountAppearance,
} from "../src/lib/account-settings";
import { appMenuGroups } from "../src/lib/app-menu";
import { type Appearance, defaultAppearance } from "../src/lib/appearance";
import {
  AccountAccessError,
  createAccountService,
  type SafeAccountProfile,
} from "../src/server/auth/accounts";

const account = {
  id: "member_1",
  name: "Probni član",
  email: "clan@example.invalid",
  emailVerified: true,
  role: "member",
  approval: "approved",
  locale: "bs",
  appearance: "light",
} as const;

test("settings accepts only the signed eligible actor and a matching save acknowledgement", () => {
  assert.deepEqual(readAccountSettings({ account }, account.id), account);
  assert.deepEqual(readAccountSettings({ account }, account.id, "light"), account);
  for (const value of [
    { account, privateToken: "hidden" },
    { account: { ...account, appearance: "unexpected" } },
    { account: { ...account, role: "administrator" } },
    { account: { ...account, session: "hidden" } },
    { account: null },
    {},
    null,
    [],
  ])
    assert.throws(() => readAccountSettings(value, account.id), AccountSettingsError);
  assert.throws(
    () => readAccountSettings({ account }, "another_actor"),
    (failure) => failure instanceof AccountSettingsError && failure.status === 401,
  );
  for (const changes of [
    { approval: "suspended" },
    { approval: "pending" },
    { emailVerified: false },
  ])
    assert.throws(
      () => readAccountSettings({ account: { ...account, ...changes } }, account.id),
      (failure) => failure instanceof AccountSettingsError && failure.status === 403,
    );
  assert.throws(() => readAccountSettings({ account }, account.id, "dark"), AccountSettingsError);
});

test("a preference command is scoped to appearance and the displayed saved value", () => {
  assert.deepEqual(appearanceUpdate("dark", "system"), {
    appearance: "dark",
    expectedAppearance: "system",
  });
  for (const value of ["unknown", null, [], undefined]) {
    assert.throws(() => appearanceUpdate(value as Appearance, "system"), AccountSettingsError);
    assert.throws(() => appearanceUpdate("light", value as Appearance), AccountSettingsError);
  }
});

test("malformed appearance expectations fail before account authority or database access", async () => {
  const never = () => {
    throw new Error("No authentication or database access is expected");
  };
  const service = createAccountService({
    auth: { api: { getSession: never } } as never,
    pool: { connect: never } as never,
  });
  for (const input of [
    { expectedAppearance: "system" },
    { appearance: "dark", expectedAppearance: "auto" },
    { appearance: "dark", expectedAppearance: null },
    { appearance: "dark", expectedAppearance: "system", role: "owner" },
  ])
    await assert.rejects(
      () => service.update(new Headers(), input),
      (failure) => failure instanceof Error && "status" in failure && failure.status === 400,
    );
});

test("settings transport uses no-store same-origin and reports rejected or malformed receipts", async () => {
  const original = globalThis.fetch;
  const calls: { input: RequestInfo | URL; options?: RequestInit }[] = [];
  try {
    globalThis.fetch = async (input, options) => {
      calls.push({ input, options });
      return Response.json({ account });
    };
    const body = JSON.stringify(appearanceUpdate("dark", "light"));
    const bound = accountSettingsActorRequest(account.id);
    await bound({ method: "PATCH", body, headers: new Headers({ "X-Test": "preserved" }) });
    assert.equal(calls[0]?.input, "/api/account");
    assert.equal(calls[0]?.options?.cache, "no-store");
    assert.equal(calls[0]?.options?.credentials, "same-origin");
    assert.equal(calls[0]?.options?.body, body);
    assert.equal(new Headers(calls[0]?.options?.headers).get("content-type"), "application/json");
    assert.equal(new Headers(calls[0]?.options?.headers).get("X-Test"), "preserved");
    assert.equal(new Headers(calls[0]?.options?.headers).get("X-AhiBizz-Account-ID"), account.id);
    globalThis.fetch = async () => Response.json({ code: "APPEARANCE_CONFLICT" }, { status: 409 });
    await assert.rejects(
      () => accountSettingsRequest({ method: "PATCH", body }),
      (failure) =>
        failure instanceof AccountSettingsError && failure.code === "APPEARANCE_CONFLICT",
    );
    globalThis.fetch = async () => new Response("invalid", { status: 200 });
    await assert.rejects(
      () => accountSettingsRequest(),
      (failure) => failure instanceof AccountSettingsError && failure.status === 503,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("the displayed settings actor overrides foreign headers and invalid identities never dispatch", async () => {
  const calls: RequestInit[] = [];
  const request = accountSettingsActorRequest(account.id, async (options = {}) => {
    calls.push(options);
    return { account };
  });
  const controller = new AbortController();
  await request({
    signal: controller.signal,
    headers: { "X-AhiBizz-Account-ID": "another_actor", "If-Match": '"1"' },
  });
  assert.equal(new Headers(calls[0]?.headers).get("X-AhiBizz-Account-ID"), account.id);
  assert.equal(new Headers(calls[0]?.headers).get("If-Match"), '"1"');
  assert.equal(calls[0]?.signal, controller.signal);
  for (const id of ["", "invalid actor", "../another", "x".repeat(129)])
    await assert.rejects(
      () => accountSettingsActorRequest(id, request)(),
      (error) => error instanceof AccountSettingsError && error.code === "ACCOUNT_IDENTITY_CHANGED",
    );
  assert.equal(calls.length, 1);
});

test("account identity is checked under authority locks before a same-value preference command", async () => {
  const statements: string[] = [];
  const client = {
    async query(sql: string) {
      statements.push(sql);
      if (sql.includes("FROM auth_user WHERE")) return { rows: [{ ...account, id: "member_B" }] };
      if (sql.includes("WITH locked_session")) return { rowCount: 1, rows: [{ id: "session_B" }] };
      if (sql.includes("LEFT JOIN auth_account_preferences"))
        return { rows: [{ ...account, id: "member_B" }] };
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  const service = createAccountService({
    auth: {
      api: {
        async getSession() {
          return {
            session: { id: "session_B", userId: "member_B", token: "fixture" },
            user: { id: "member_B" },
          };
        },
      },
    } as never,
    pool: { connect: async () => client } as never,
  });
  const headers = new Headers({ "X-AhiBizz-Account-ID": account.id });
  for (const [lock, action] of [
    ["FOR SHARE", () => service.read(headers)],
    [
      "FOR UPDATE",
      () => service.update(headers, { appearance: "dark", expectedAppearance: "light" }),
    ],
  ] as const) {
    statements.length = 0;
    await assert.rejects(
      action,
      (error) =>
        error instanceof AccountAccessError &&
        error.status === 401 &&
        error.code === "ACCOUNT_IDENTITY_CHANGED",
    );
    assert.ok(statements.some((sql) => sql.includes("auth_user WHERE") && sql.includes(lock)));
    assert.ok(statements.some((sql) => sql.includes("locked_session") && sql.includes(lock)));
    assert.equal(
      statements.some((sql) => sql.includes("LEFT JOIN auth_account_preferences")),
      false,
    );
    assert.equal(
      statements.some((sql) => /^(INSERT|UPDATE|DELETE)/.test(sql)),
      false,
    );
    assert.equal(statements.at(-1), "ROLLBACK");
  }
  assert.equal(
    (await service.read(new Headers())).id,
    "member_B",
    "Legacy reads remain compatible",
  );
});

test("malformed expected account headers fail before authentication or database access", async () => {
  const never = () => {
    throw new Error("Malformed actor must not dispatch");
  };
  const service = createAccountService({
    auth: { api: { getSession: never } } as never,
    pool: { connect: never } as never,
  });
  for (const id of ["", "invalid actor", "../another", "x".repeat(129)]) {
    const headers = new Headers({ "X-AhiBizz-Account-ID": id });
    await assert.rejects(
      () => service.update(headers, { appearance: "dark", expectedAppearance: "system" }),
      (error) => error instanceof AccountAccessError && error.status === 400,
    );
  }
});

test("navigation confirms the kind, founder and inspector mark from the authenticated profile row", async () => {
  let actor: SafeAccountProfile | undefined = account;
  let navigationRow: Record<string, unknown> | undefined;
  let unavailable = false;
  const client = {
    async query(sql: string) {
      if (sql.includes("FROM auth_user WHERE")) return { rows: actor ? [actor] : [] };
      if (sql.includes("WITH locked_session")) return { rowCount: 1 };
      if (sql.includes("u.account_kind, u.founder")) {
        // The mark is the inspection service's own rule: a row in `inspector` for this account.
        assert.ok(
          sql.includes("EXISTS (SELECT 1 FROM inspector WHERE user_id = u.id) AS inspector"),
        );
        if (unavailable) throw new Error("fixture read failed");
        return { rows: navigationRow ? [navigationRow] : [] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const service = createAccountService({
    auth: {
      api: {
        getSession: async () => ({
          session: { id: "session", userId: account.id, token: "fixture" },
          user: { id: account.id },
        }),
      },
    } as never,
    pool: { connect: async () => client } as never,
  });
  for (const [kind, founder, role, inspector] of [
    ["personal", true, "owner", false],
    ["personal", true, "member", false],
    ["personal", false, "member", false],
    ["personal", false, "member", true],
    ["administration", false, "owner", false],
  ] as const) {
    const profile = { ...account, role };
    actor = profile;
    navigationRow = { ...profile, account_kind: kind, founder, inspector };
    const navigation = await service.readNavigation(new Headers());
    assert.deepEqual(navigation, { profile, kind, founder, inspector });
    const menu = appMenuGroups(navigation.profile.role, {
      installed: false,
      playEdition: false,
      supportAvailable: false,
      administration: navigation.kind === "administration",
    });
    assert.equal(
      menu.some((group) => group.id === "delete"),
      kind === "personal",
    );
  }
  // Anything but the database's own true is no mark.
  navigationRow = { ...account, account_kind: "personal", founder: false, inspector: "t" };
  assert.equal((await service.readNavigation(new Headers())).inspector, false);
  const unread = (error: unknown) =>
    error instanceof AccountAccessError && error.code === "ACCOUNT_UNAVAILABLE";
  navigationRow = undefined;
  await assert.rejects(() => service.readNavigation(new Headers()), unread);
  navigationRow = { ...account, account_kind: "unknown", founder: false };
  await assert.rejects(() => service.readNavigation(new Headers()), unread);
  unavailable = true;
  await assert.rejects(() => service.readNavigation(new Headers()), unread);
  actor = undefined;
  await assert.rejects(
    () => service.readNavigation(new Headers()),
    (error) => error instanceof AccountAccessError && error.code === "AUTHENTICATION_REQUIRED",
  );
});

test("the header theme switch saves the choice on the signed-in account against the value it read", async () => {
  const account = {
    id: "user_1",
    name: "Amra",
    email: "amra@example.test",
    emailVerified: true,
    role: "member",
    approval: "approved",
    locale: "bs",
    appearance: "system",
  };
  const calls: RequestInit[] = [];
  const saved = await saveAccountAppearance("light", async (options = {}) => {
    calls.push(options);
    if (options.method === "PATCH") {
      assert.equal(new Headers(options.headers).get("X-AhiBizz-Account-ID"), "user_1");
      assert.deepEqual(JSON.parse(String(options.body)), {
        appearance: "light",
        expectedAppearance: "system",
      });
      return { account: { ...account, appearance: "light" } };
    }
    return { account };
  });
  assert.equal(saved, "light");
  assert.equal(calls.length, 2);

  // A guest keeps the choice on the device; nothing is written.
  let writes = 0;
  assert.equal(
    await saveAccountAppearance("dark", async (options = {}) => {
      if (options.method === "PATCH") writes += 1;
      throw new AccountSettingsError(401, "UNAUTHENTICATED");
    }),
    null,
  );
  assert.equal(writes, 0);
  // The same theme on the account needs no write.
  assert.equal(
    await saveAccountAppearance("system", async (options = {}) => {
      if (options.method === "PATCH") writes += 1;
      return { account };
    }),
    "system",
  );
  assert.equal(writes, 0);
});

test("an account without a saved theme reads and keeps the app's default theme, never a literal dark", async () => {
  // The fifth version starts in the light theme (src/lib/appearance.ts, owner 2026-12-11); /nalog
  // applies the account's theme, so a hard-coded 'dark' there turned the page dark.
  const statements: string[] = [];
  const client = {
    async query(sql: string) {
      statements.push(sql);
      if (sql.includes("FROM auth_user WHERE")) return { rows: [account] };
      if (sql.includes("WITH locked_session")) return { rowCount: 1, rows: [{ id: "session_1" }] };
      if (sql.includes("LEFT JOIN auth_account_preferences"))
        return { rows: [{ ...account, appearance: defaultAppearance }] };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const service = createAccountService({
    auth: {
      api: {
        async getSession() {
          return {
            session: { id: "session_1", userId: account.id, token: "fixture" },
            user: { id: account.id },
          };
        },
      },
    } as never,
    pool: { connect: async () => client } as never,
  });
  const headers = new Headers({ "X-AhiBizz-Account-ID": account.id });
  await service.read(headers);
  // Saving only the language must not write a theme the person never chose.
  await service.update(headers, { locale: "en" });
  const reads = statements.filter((sql) => sql.includes("LEFT JOIN auth_account_preferences"));
  const insert = statements.find((sql) => sql.startsWith("INSERT INTO auth_account_preferences"));
  assert.ok(reads.length >= 2 && insert);
  for (const sql of [...reads, insert]) {
    assert.ok(sql.includes(`'${defaultAppearance}'`), sql);
    assert.equal(sql.includes("'dark'"), false, sql);
  }
  assert.equal(defaultAppearance, "light");
});

test("every place that first saves a person's preferences gives the app's default theme", () => {
  const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  for (const file of [
    "server/auth/initial-owner.ts",
    "server/account-choices.ts",
    "server/account-blocks.ts",
    "server/message-policy.ts",
  ]) {
    const source = read(file);
    assert.doesNotMatch(source, /'dark'/, file);
    // The operator command loads initial-owner.ts on plain Node, so there the value is written out.
    if (file === "server/auth/initial-owner.ts")
      assert.ok(source.includes(`COALESCE(p.appearance,'${defaultAppearance}')`), file);
    else assert.match(source, /'\$\{defaultAppearance\}'/, file);
  }
  assert.equal(defaultAppearance, "light");
});
