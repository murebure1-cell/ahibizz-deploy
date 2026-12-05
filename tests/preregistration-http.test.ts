import assert from "node:assert/strict";
import test from "node:test";
import { AccountAccessError } from "../src/server/auth/accounts";
import { createPreregistrationHttpHandler } from "../src/server/preregistration-http";

const baseURL = "https://ahibizz.example";
const adminId = "admin-fixture";

/** A stand-in for the service: it lets one account in and notes everything it is asked. */
function fixture(deny?: { status: number; code: string }) {
  const calls: string[] = [];
  const who = (headers: Headers) => {
    if (deny) throw new AccountAccessError(deny.status, deny.code);
    if (headers.get("X-AhiBizz-Account-ID") !== adminId)
      throw new AccountAccessError(401, "ACCOUNT_IDENTITY_CHANGED");
  };
  const plan = {
    lines: [],
    counts: {
      records: 1,
      accounts: 1,
      businesses: 1,
      categories: 0,
      already: 0,
      upgraded: 0,
      unpublishable: 0,
      notify: 1,
      held: 0,
    },
    blocked: false,
  };
  const handler = createPreregistrationHttpHandler(
    {
      async operator(headers) {
        calls.push("operator");
        who(headers);
        return { id: adminId };
      },
      async check(headers, bytes) {
        who(headers);
        calls.push(`check:${bytes.byteLength}`);
        return { status: "ready", plan, mails: [] };
      },
      async run(headers, bytes) {
        who(headers);
        calls.push(`run:${bytes.byteLength}`);
        return { status: "done", lines: [] };
      },
      async notices(headers) {
        who(headers);
        calls.push("notices");
        return { waiting: 3, sent: 1, held: 1, failed: [] };
      },
      async mails(headers) {
        who(headers);
        calls.push("mails");
        return [
          {
            numbers: [],
            sourceIds: ["00200000-0000-4000-8000-000000000201"],
            name: "Osoba Primjer",
            email: "osoba1@primjer.invalid",
            subject: "Tvoja djelatnost je dodana na AhiBizz",
            lines: ["Prva rečenica.", "Druga rečenica."],
          },
        ];
      },
      async sendNotices(headers, expected) {
        who(headers);
        calls.push(`send:${String(expected)}`);
        return { waiting: 0, sent: 4, held: 1, delivered: 3, failed: [], ready: 0 };
      },
      async erase(headers, email, confirmed) {
        who(headers);
        calls.push(`erase:${String(email)}:${String(confirmed)}`);
      },
    },
    baseURL,
  );
  const send = (
    action: string,
    init: {
      method?: string;
      origin?: string | null;
      type?: string | null;
      account?: string | null;
      body?: BodyInit;
    } = {},
  ) => {
    const headers = new Headers();
    if (init.origin !== null) headers.set("origin", init.origin ?? baseURL);
    if (init.type !== null) headers.set("content-type", init.type ?? "application/json");
    if (init.account !== null) headers.set("X-AhiBizz-Account-ID", init.account ?? adminId);
    const method = init.method ?? "POST";
    return handler(
      new Request(new URL(`/api/admin/preregistrations/${action}`, baseURL), {
        method,
        headers,
        body: method === "GET" ? undefined : (init.body ?? "{}"),
      }),
    );
  };
  return { calls, send };
}
const answer = async (response: Response) => ({
  status: response.status,
  body: (await response.json()) as Record<string, unknown>,
  cache: response.headers.get("cache-control"),
});

test("the administrator's file reaches the dry run and the import, and each answers what it did", async () => {
  const f = fixture();
  const file = JSON.stringify({
    format: "ahibizz-preregistration-import",
    version: 1,
    records: [],
  });
  const checked = await answer(await f.send("check", { body: file }));
  assert.equal(checked.status, 200);
  assert.equal(checked.body.status, "ready");
  assert.equal(checked.cache, "no-store");
  const run = await answer(await f.send("import", { body: file }));
  assert.deepEqual(run.body, { status: "done", lines: [] });
  // Who asks is settled before the file is read, on every request.
  assert.deepEqual(f.calls, ["operator", `check:${file.length}`, "operator", `run:${file.length}`]);
});

test("a change is taken only from this site, as JSON", async () => {
  const f = fixture();
  for (const action of ["check", "import", "notice", "erase"]) {
    for (const origin of ["https://other.example", `${baseURL}.evil.example`, null])
      assert.deepEqual(await answer(await f.send(action, { origin })), {
        status: 403,
        body: { code: "INVALID_ORIGIN" },
        cache: "no-store",
      });
    for (const type of ["text/plain", "multipart/form-data", null])
      assert.equal((await f.send(action, { type })).status, 415, action);
  }
  assert.deepEqual(f.calls, []);
});

test("nobody but the administration is served, and nothing of the request is read for them", async () => {
  for (const [deny, status, code] of [
    [{ status: 401, code: "AUTHENTICATION_REQUIRED" }, 401, "AUTHENTICATION_REQUIRED"],
    [{ status: 403, code: "OWNER_REQUIRED" }, 403, "OWNER_REQUIRED"],
    [{ status: 403, code: "ACCOUNT_PENDING_APPROVAL" }, 403, "ACCOUNT_PENDING_APPROVAL"],
  ] as const) {
    const f = fixture(deny);
    for (const action of ["check", "import", "notice", "erase"]) {
      const response = await answer(
        await f.send(action, { body: JSON.stringify({ confirm: true, expected: 3 }) }),
      );
      assert.deepEqual([response.status, response.body], [status, { code }], action);
    }
    assert.equal((await f.send("notice", { method: "GET" })).status, status);
    // Only the question "who asks" was put; no file was checked and nothing was sent or erased.
    assert.ok(
      f.calls.every((call) => call === "operator"),
      f.calls.join(),
    );
  }
  // A page drawn for another account is refused the same way.
  const f = fixture();
  assert.equal((await f.send("import", { account: "someone-else" })).status, 401);
  assert.equal((await f.send("import", { account: null })).status, 401);
  assert.deepEqual(f.calls, ["operator", "operator"]);
});

test("the sending step needs the confirmation and the number that was seen", async () => {
  const f = fixture();
  assert.deepEqual(await answer(await f.send("notice", { method: "GET" })), {
    status: 200,
    body: { waiting: 3, sent: 1, held: 1, failed: [] },
    cache: "no-store",
  });
  for (const body of [
    "{}",
    JSON.stringify({ expected: 3 }),
    JSON.stringify({ confirm: "true", expected: 3 }),
    JSON.stringify({ confirm: true, expected: 3, everyone: true }),
    "[]",
    "nije json",
  ])
    assert.equal((await f.send("notice", { body })).status, 400, body);
  assert.ok(!f.calls.some((call) => call.startsWith("send:")));
  const sent = await answer(
    await f.send("notice", { body: JSON.stringify({ confirm: true, expected: 3 }) }),
  );
  assert.equal(sent.status, 200);
  assert.equal(sent.body.delivered, 3);
  assert.equal(f.calls.at(-1), "send:3");
});

test("erasing is asked for by address with the administrator's tick", async () => {
  const f = fixture();
  const erased = await answer(
    await f.send("erase", {
      body: JSON.stringify({ email: "osoba1@primjer.invalid", confirm: true }),
    }),
  );
  assert.deepEqual([erased.status, erased.body], [200, { erased: true }]);
  assert.equal(f.calls.at(-1), "erase:osoba1@primjer.invalid:true");
  assert.equal(
    (await f.send("erase", { body: JSON.stringify({ email: "a@b.invalid", all: true }) })).status,
    400,
  );
});

test("unknown addresses and methods, a query and an oversized file are refused", async () => {
  const f = fixture();
  assert.equal((await f.send("export")).status, 404);
  assert.equal((await f.send("check?dry=0")).status, 404);
  assert.equal((await f.send("check", { method: "GET" })).status, 405);
  assert.equal((await f.send("notice", { method: "DELETE" })).status, 405);
  // The preview of the waiting e-mails is read, never posted to.
  assert.equal((await f.send("mails")).status, 405);
  const large = new Uint8Array(12 * 1024 * 1024 + 1).fill(32);
  const refused = await answer(await f.send("import", { body: large }));
  assert.deepEqual([refused.status, refused.body], [413, { code: "FILE_TOO_LARGE" }]);
  assert.ok(!f.calls.some((call) => call.startsWith("run:")));
});

test("the waiting e-mails are read by the administrator only, as text and nothing else", async () => {
  const f = fixture();
  const shown = await answer(await f.send("mails", { method: "GET" }));
  assert.equal(shown.status, 200);
  assert.equal(shown.cache, "no-store");
  assert.deepEqual(Object.keys(shown.body), ["mails"]);
  assert.deepEqual(f.calls, ["mails"]);
  const stranger = fixture({ status: 403, code: "ACCOUNT_ACCESS_DENIED" });
  assert.equal((await stranger.send("mails", { method: "GET" })).status, 403);
});

test("an unexpected failure names no detail", async () => {
  const handler = createPreregistrationHttpHandler(
    {
      async operator() {
        throw new Error("osoba1@primjer.invalid could not be read from 10.0.0.5");
      },
      check: async () => ({ status: "invalid", problems: [] }),
      run: async () => ({ status: "invalid", problems: [] }),
      notices: async () => ({ waiting: 0, sent: 0, held: 0, failed: [] }),
      mails: async () => [],
      sendNotices: async () => ({
        waiting: 0,
        sent: 0,
        held: 0,
        delivered: 0,
        failed: [],
        ready: 0,
      }),
      erase: async () => undefined,
    },
    baseURL,
  );
  const response = await handler(
    new Request(new URL("/api/admin/preregistrations/check", baseURL), {
      method: "POST",
      headers: { origin: baseURL, "content-type": "application/json" },
      body: "{}",
    }),
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "PREREGISTRATION_UNAVAILABLE" });
});
