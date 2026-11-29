import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import type { InvestorApplicationInput } from "../src/lib/investment";
import type { AuthService } from "../src/server/auth/service";
import {
  createInvestorApplications,
  type InvestorSubmission,
  investorAttemptRules,
  investorRepeatMinutes,
} from "../src/server/investment/applications";
import { createInvestorApplicationHandler } from "../src/server/investment-http";

const baseURL = "https://fixture.invalid";
const route = `${baseURL}/api/investment/applications`;
const good = {
  name: "Emir Primjerović",
  email: "emir@primjer.ba",
  phone: "+387 61 000 000",
  town: "Sarajevo",
  amount: "10k_to_50k",
  models: ["mudaraba", "murabaha"],
  consent: true,
};

function fixture(answer: InvestorSubmission | Error = { sent: true }) {
  const stored: InvestorApplicationInput[] = [];
  const senders: (string | null)[] = [];
  const http = createInvestorApplicationHandler({
    baseURL: () => baseURL,
    submit: () => async (input, sender) => {
      if (answer instanceof Error) throw answer;
      if (answer.sent) stored.push(input);
      senders.push(sender ?? null);
      return answer;
    },
    sender: (request) => request.headers.get("x-fixture-client"),
  });
  return { http, stored, senders };
}

type Call = { body?: unknown; raw?: string; origin?: string | null; type?: string; url?: string };
function call(http: (request: Request) => Promise<Response>, init: Call = {}, method = "POST") {
  const headers = new Headers();
  const origin = init.origin === undefined ? baseURL : init.origin;
  if (origin !== null) headers.set("Origin", origin);
  const body = init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body));
  if (body !== undefined) headers.set("Content-Type", init.type ?? "application/json");
  return http(new Request(init.url ?? route, { method, headers, body }));
}
async function refused(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  assert.equal((await response.json()).code, code);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
}

test("anyone may send an application: it needs no session and is stored cleaned", async () => {
  const { http, stored } = fixture();
  const response = await call(http, { body: { ...good, email: " Emir@Primjer.ba " } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sent: true });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(stored, [
    {
      name: "Emir Primjerović",
      email: "emir@primjer.ba",
      phone: "+387 61 000 000",
      town: "Sarajevo",
      amount: "10k_to_50k",
      models: ["mudaraba", "murabaha"],
    },
  ]);
});

test("only this site's own origin may post, as JSON, without a query", async () => {
  const { http, stored } = fixture();
  for (const origin of [
    null,
    "null",
    "https://other.invalid",
    "http://fixture.invalid",
    "https://fixture.invalid:8443",
    "https://www.fixture.invalid",
    "https://fixture.invalid.other.invalid",
    `${baseURL}/`,
  ])
    await refused(await call(http, { body: good, origin }), 403, "INVALID_ORIGIN");
  for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"])
    await refused(await call(http, { body: good, type }), 415, "INVALID_CONTENT_TYPE");
  await refused(await call(http, { body: good, url: `${route}?a=1` }), 400, "INVALID_REQUEST");
  await refused(await call(http, {}, "GET"), 405, "METHOD_NOT_ALLOWED");
  await refused(await call(http, { body: good }, "PUT"), 405, "METHOD_NOT_ALLOWED");
  assert.deepEqual(stored, []);
});

test("a malformed, oversized or padded body is refused before anything is stored", async () => {
  const { http, stored } = fixture();
  for (const raw of ["", "{", "[]", "null", '"prijava"', '{"name":"a","name":"b"}'])
    await refused(await call(http, { raw }), 400, "INVALID_REQUEST");
  // A field the form does not have: nothing rides along into the table.
  for (const extra of [{ status: "accepted" }, { note: "x" }, { id: "1" }, { amountKm: 50000 }])
    await refused(await call(http, { body: { ...good, ...extra } }), 400, "INVALID_REQUEST");
  await refused(
    await call(http, { body: { ...good, name: "a".repeat(5000) } }),
    413,
    "REQUEST_TOO_LARGE",
  );
  assert.deepEqual(stored, []);
});

test("a refused field is named so the form can point at it, and nothing is stored", async () => {
  const { http, stored } = fixture();
  const response = await call(http, {
    body: { ...good, email: "emir", models: [], consent: false, name: "a".repeat(81) },
  });
  assert.equal(response.status, 422);
  assert.deepEqual(await response.json(), {
    code: "INVALID_FIELDS",
    fields: ["name", "email", "models", "consent"],
  });
  const missing = await call(http, { body: { name: "Emir Primjerović" } });
  assert.equal(missing.status, 422);
  assert.deepEqual((await missing.json()).fields, [
    "email",
    "phone",
    "town",
    "amount",
    "models",
    "consent",
  ]);
  assert.deepEqual(stored, []);
});

test("too many sends answer with the wait, and a failure names no detail", async () => {
  const limited = await call(fixture({ sent: false, retryAfter: 1800, bound: "sender" }).http, {
    body: good,
  });
  await refused(limited, 429, "RATE_LIMITED");
  assert.equal(limited.headers.get("retry-after"), "1800");
  // The day's ceiling for everyone has its own code, so the form can say "try tomorrow".
  const full = await call(fixture({ sent: false, retryAfter: 40000, bound: "everyone" }).http, {
    body: good,
  });
  await refused(full, 429, "APPLICATIONS_FULL");
  assert.equal(full.headers.get("retry-after"), "40000");
  // The client is passed on only as the handler's own reader names it; a body never names it.
  const named = fixture();
  await call(named.http, { body: good });
  await named.http(
    new Request(route, {
      method: "POST",
      headers: {
        Origin: baseURL,
        "Content-Type": "application/json",
        "x-fixture-client": "203.0.113.7",
      },
      body: JSON.stringify(good),
    }),
  );
  assert.deepEqual(named.senders, [null, "203.0.113.7"]);
  const failed = await call(fixture(new Error("emir@primjer.ba could not be stored")).http, {
    body: good,
  });
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { code: "UNAVAILABLE" });
  const off = createInvestorApplicationHandler({ baseURL: () => baseURL, submit: () => null });
  await refused(await call(off, { body: good }), 503, "UNAVAILABLE");
  const unconfigured = createInvestorApplicationHandler({
    baseURL: () => null,
    submit: () => async () => ({ sent: true }),
  });
  await refused(await call(unconfigured, { body: good }), 503, "UNAVAILABLE");
});

/**
 * A stand-in for the database that understands only the statements the service sends: the
 * attempt counter, the transaction's own words, the lock, the look for a recent application
 * from the same address and the insert.
 */
function memory() {
  let now = Date.parse("2026-11-29T12:00:00Z");
  const counters = new Map<string, { count: number; startedMs: number }>();
  const rows: { email: string; createdMs: number; values: unknown[] }[] = [];
  const statements: string[] = [];
  const query = async (text: string, values: unknown[] = []) => {
    statements.push(text);
    if (/INSERT INTO auth_attempt_limit/.test(text)) {
      const [key, at, windowMs] = values as [string, number, number];
      const current = counters.get(key);
      const next =
        !current || at - current.startedMs >= windowMs
          ? { count: 1, startedMs: at }
          : { count: current.count + 1, startedMs: current.startedMs };
      counters.set(key, next);
      return { rows: [{ count: next.count, startedMs: String(next.startedMs) }], rowCount: 1 };
    }
    if (/FROM investor_application\s+WHERE email = \$1/.test(text)) {
      const [email, minutes] = values as [string, number];
      const found = rows.some(
        (row) => row.email === email && now - row.createdMs < minutes * 60_000,
      );
      return { rows: found ? [{}] : [], rowCount: found ? 1 : 0 };
    }
    if (/INSERT INTO investor_application/.test(text)) {
      rows.push({ email: String(values[2]), createdMs: now, values });
      return { rows: [], rowCount: 1 };
    }
    if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL)|pg_advisory_xact_lock/.test(text))
      return { rows: [], rowCount: 0 };
    throw new Error(`unexpected statement: ${text}`);
  };
  const pool = { query, connect: async () => ({ query, release() {} }) } as unknown as Pool;
  return {
    pool,
    rows,
    counters,
    statements,
    now: () => now,
    pass: (minutes: number) => {
      now += minutes * 60_000;
    },
  };
}

const input: InvestorApplicationInput = {
  name: "Emir Primjerović",
  email: "emir@primjer.ba",
  phone: "+387 61 000 000",
  town: "Sarajevo",
  amount: "10k_to_50k",
  models: ["mudaraba", "murabaha"],
};
const service = (db: ReturnType<typeof memory>) =>
  createInvestorApplications({} as AuthService, db.pool, {
    secret: "fixture-secret-for-tests-only",
    now: db.now,
  });

test("a repeated send from the same address shortly after makes no second row", async () => {
  const db = memory();
  const applications = service(db);
  assert.deepEqual(await applications.submit(input), { sent: true });
  // A double press, a retry after a lost answer, and the same address with other answers.
  assert.deepEqual(await applications.submit(input), { sent: true });
  assert.deepEqual(await applications.submit({ ...input, town: "Tuzla" }), { sent: true });
  assert.equal(db.rows.length, 1);
  assert.deepEqual(db.rows[0]?.values.slice(1), [
    "Emir Primjerović",
    "emir@primjer.ba",
    "+387 61 000 000",
    "Sarajevo",
    "10k_to_50k",
    ["mudaraba", "murabaha"],
  ]);
  // Another person is not held back by it, and the same person may apply again later.
  await applications.submit({ ...input, email: "lejla@primjer.ba" });
  assert.equal(db.rows.length, 2);
  db.pass(investorRepeatMinutes + 1);
  await applications.submit(input);
  assert.equal(db.rows.length, 3);
});

test("sends are counted in our own attempt table, per address and per stored row", async () => {
  const db = memory();
  const applications = service(db);
  for (let attempt = 0; attempt < investorAttemptRules.address.max; attempt++)
    assert.equal((await applications.submit(input)).sent, true);
  const refused = await applications.submit(input);
  assert.equal(refused.sent, false);
  assert.ok(!refused.sent && refused.retryAfter > 0 && refused.retryAfter <= 3600);
  assert.equal(!refused.sent && refused.bound, "sender");
  assert.equal(db.rows.length, 1);
  // The counters use auth_attempt_limit, never the sign-in library's table, and their keys
  // hold no address.
  assert.ok(db.statements.some((text) => /auth_attempt_limit/.test(text)));
  assert.ok(db.statements.every((text) => !/auth_rate_limit/.test(text)));
  const keys = [...db.counters.keys()];
  assert.equal(keys.length, 2);
  assert.ok(keys.every((key) => key.startsWith("investor-application:")));
  assert.ok(keys.every((key) => !key.includes("emir") && !key.includes("primjer")));
  // Six sends from one address stored one row: the shared count stands at one, not six, so
  // repeating and being refused takes nothing from anybody else.
  assert.equal(db.counters.get("investor-application:everyone")?.count, 1);
  // Another address is not held back by it.
  assert.equal((await applications.submit({ ...input, email: "lejla@primjer.ba" })).sent, true);
  assert.equal(db.counters.get("investor-application:everyone")?.count, 2);
  // The window ends: the same address may send again.
  db.pass(61);
  assert.equal((await applications.submit(input)).sent, true);

  const crowded = memory();
  const open = service(crowded);
  // The one bound everyone shares is a day's ceiling on stored rows, not an hourly gate.
  assert.equal(investorAttemptRules.everyone.windowSeconds, 24 * 60 * 60);
  for (let n = 0; n < investorAttemptRules.everyone.max; n++)
    assert.equal((await open.submit({ ...input, email: `osoba${n}@primjer.ba` })).sent, true);
  const over = await open.submit({ ...input, email: "jos-jedna@primjer.ba" });
  assert.deepEqual(
    { sent: over.sent, bound: !over.sent && over.bound },
    { sent: false, bound: "everyone" },
  );
  assert.equal(crowded.rows.length, investorAttemptRules.everyone.max);
  // Someone who has just applied still gets "sent" for a repeat, also while the day is full.
  assert.deepEqual(await open.submit({ ...input, email: "osoba0@primjer.ba" }), { sent: true });
  // An hour later the day is still full; a day later there is room again.
  crowded.pass(61);
  assert.equal((await open.submit({ ...input, email: "sat-kasnije@primjer.ba" })).sent, false);
  crowded.pass(24 * 60);
  assert.equal((await open.submit({ ...input, email: "sutra@primjer.ba" })).sent, true);
});

test("where the client is known it has a bound of its own, under a key that does not name it", async () => {
  const db = memory();
  const applications = service(db);
  const client = "203.0.113.7";
  for (let n = 0; n < investorAttemptRules.sender.max; n++)
    assert.equal(
      (await applications.submit({ ...input, email: `adresa${n}@primjer.ba` }, client)).sent,
      true,
    );
  const next = await applications.submit({ ...input, email: "jos@primjer.ba" }, client);
  assert.deepEqual(
    { sent: next.sent, bound: !next.sent && next.bound },
    { sent: false, bound: "sender" },
  );
  assert.equal(db.rows.length, investorAttemptRules.sender.max);
  // Another client, and a send with no client named, are not held back by it.
  assert.equal(
    (await applications.submit({ ...input, email: "drugi@primjer.ba" }, "198.51.100.4")).sent,
    true,
  );
  assert.equal((await applications.submit({ ...input, email: "bez@primjer.ba" })).sent, true);
  const keys = [...db.counters.keys()];
  assert.equal(
    keys.filter((key) => /^investor-application:sender:[a-f0-9]{64}$/.test(key)).length,
    2,
  );
  assert.ok(keys.every((key) => !key.includes("203.0.113") && !key.includes("198.51")));
});

test("the feature sends no e-mail and writes nothing a person sent to a log", async () => {
  const { readFileSync } = await import("node:fs");
  for (const file of [
    "src/server/investment/applications.ts",
    "src/server/investment-http.ts",
    "src/app/api/investment/applications/route.ts",
    "src/app/(public)/administracija/investitori/page.tsx",
    "src/app/(public)/administracija/investitori/[id]/page.tsx",
    "src/components/landing/InvestorForm.tsx",
    "src/components/admin/InvestorSearch.tsx",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /console\.|nodemailer|sendMail|server\/mail|\/mail\//, file);
  }
});
