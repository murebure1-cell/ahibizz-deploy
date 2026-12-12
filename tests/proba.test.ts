import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { verifyPassword } from "better-auth/crypto";
import nodemailer from "nodemailer";
import {
  probaAddress,
  probaLiveHosts,
  probaMode,
  probaRefusalText,
  probaSeedRefusal,
  probaWithoutMail,
} from "../scripts/proba-mode.mjs";
import robots from "../src/app/robots";
import { COMMUNITY_RULES_VERSION } from "../src/lib/community-rules";
import { isPackageId, packageBusinessLimit } from "../src/lib/packages";
import { readAuthConfiguration } from "../src/server/auth/config";
import { createSmtpSender } from "../src/server/auth/mail";

// The trial app ("proba", docs/handover/PROBA.md): what switches it on, what its seed refuses
// and what it never does. The seed's full run against a real database is recorded in the handoff.
const seed = await import(new URL("../scripts/proba-seed.mjs", import.meta.url).href);
const world = await import(new URL("../scripts/proba-data.mjs", import.meta.url).href);
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const script = (name: string) => fileURLToPath(new URL(`../scripts/${name}`, import.meta.url));

// A fixture value: it only has to be long enough and recognisable if it ever leaked.
const password = "fixture-proba-password-27";
const on = {
  AHIBIZZ_PROBA: "1",
  BETTER_AUTH_URL: "https://proba.fixture.invalid",
  AHIBIZZ_PROBA_PASSWORD: password,
};

/** A child process gets only what a test names: no database address or preload of this run. */
function childEnvironment(values: Record<string, string | undefined>) {
  const env: Record<string, string | undefined> = { SystemRoot: process.env.SystemRoot, ...values };
  return env as NodeJS.ProcessEnv;
}

type Answer = (text: string) => unknown[];
function fakeClient(answer: Answer = () => []) {
  const queries: string[] = [];
  return {
    queries,
    async query(text: string) {
      queries.push(text);
      return { rows: answer(text) };
    },
  };
}
const writes = (queries: string[]) =>
  queries.filter((text) => /\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE)\b/i.test(text));

function withEnvironment(t: TestContext, values: Record<string, string | undefined>) {
  const before = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(before))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  });
  for (const [key, value] of Object.entries(values))
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
}

test("the trial is on only with AHIBIZZ_PROBA=1 and never on an address of the live app", () => {
  assert.equal(probaMode(on), true);
  for (const value of [undefined, "", "0", "true", "on", " 1", "1 "])
    assert.equal(probaMode({ ...on, AHIBIZZ_PROBA: value }), false, JSON.stringify(value));
  assert.deepEqual(
    [...probaLiveHosts].sort(),
    ["ahibizz-deploy.octadeploy.com", "ahibizz.com", "app.ahibizz.com", "www.ahibizz.com"].sort(),
  );
  for (const host of probaLiveHosts)
    for (const address of [
      `https://${host}`,
      `https://${host.toUpperCase()}/x`,
      `https://${host}.`,
    ])
      assert.equal(probaMode({ ...on, BETTER_AUTH_URL: address }), false, address);
  assert.equal(probaMode({ ...on, BETTER_AUTH_URL: "https://proba.ahibizz.com" }), true);
});

test("the seed refuses without the setting, on the live address and without a usable password", () => {
  assert.equal(probaSeedRefusal(on), null);
  assert.equal(probaSeedRefusal({ ...on, AHIBIZZ_PROBA: undefined }), "off");
  assert.equal(probaSeedRefusal({ ...on, AHIBIZZ_PROBA: "true" }), "off");
  assert.equal(probaSeedRefusal({ ...on, BETTER_AUTH_URL: "https://ahibizz.com" }), "live_address");
  assert.equal(
    probaSeedRefusal({ ...on, BETTER_AUTH_URL: "https://www.ahibizz.com/prijava" }),
    "live_address",
  );
  assert.equal(probaSeedRefusal({ ...on, BETTER_AUTH_URL: undefined }), "address_missing");
  assert.equal(probaSeedRefusal({ ...on, BETTER_AUTH_URL: "proba" }), "address_missing");
  assert.equal(probaSeedRefusal({ ...on, AHIBIZZ_PROBA_PASSWORD: undefined }), "password_missing");
  assert.equal(probaSeedRefusal({ ...on, AHIBIZZ_PROBA_PASSWORD: "" }), "password_missing");
  assert.equal(
    probaSeedRefusal({ ...on, AHIBIZZ_PROBA_PASSWORD: "x".repeat(11) }),
    "password_length",
  );
  assert.equal(
    probaSeedRefusal({ ...on, AHIBIZZ_PROBA_PASSWORD: "x".repeat(129) }),
    "password_length",
  );
  assert.equal(probaSeedRefusal({ ...on, AHIBIZZ_PROBA_PASSWORD: "x".repeat(12) }), null);
  // What goes to the log names the setting and never a value.
  for (const text of Object.values(probaRefusalText)) assert.doesNotMatch(text, /=\S|:\/\//);
});

test("a refused seed does not touch the database", async () => {
  const refusals: Array<[Record<string, string | undefined>, string]> = [
    [{ ...on, AHIBIZZ_PROBA: undefined }, "off"],
    [{ ...on, BETTER_AUTH_URL: "https://ahibizz.com" }, "live_address"],
    [{ ...on, BETTER_AUTH_URL: "https://www.ahibizz.com" }, "live_address"],
    [{ ...on, AHIBIZZ_PROBA_PASSWORD: undefined }, "password_missing"],
    [{ ...on, AHIBIZZ_PROBA_PASSWORD: "kratka" }, "password_length"],
  ];
  for (const [env, reason] of refusals) {
    const client = fakeClient();
    assert.deepEqual(await seed.seedProba({ client, env }), { status: "refused", reason });
    assert.deepEqual(client.queries, [], reason);
    assert.deepEqual(
      await seed.refreshProbaReels({ client, env: { ...env, AHIBIZZ_PROBA: "0" } }),
      {
        status: "off",
        refreshed: 0,
      },
    );
    assert.deepEqual(client.queries, [], reason);
  }
});

test("the seed refuses a database that already holds accounts and writes nothing there", async () => {
  const client = fakeClient((text) =>
    /FROM auth_user/.test(text) ? [{ count: 3 }] : /platform_settings/.test(text) ? [] : [],
  );
  assert.deepEqual(await seed.seedProba({ client, env: on }), {
    status: "refused",
    reason: "foreign_accounts",
  });
  assert.deepEqual(writes(client.queries), []);
  assert.equal(client.queries.at(-1), "ROLLBACK");
  assert.match(client.queries[0] ?? "", /^BEGIN/);
});

test("before the migrations the trial accepts only an empty database or its own", async () => {
  const state = (accounts: boolean, marked: boolean, count: number) =>
    fakeClient((text) =>
      /to_regclass/.test(text)
        ? [{ accounts, settings: accounts }]
        : /platform_settings/.test(text)
          ? marked
            ? [{}]
            : []
          : [{ count }],
    );
  const cases: Array<[ReturnType<typeof state>, string]> = [
    [state(false, false, 0), "empty"],
    [state(true, false, 0), "empty"],
    [state(true, true, 14), "own"],
    [state(true, false, 1), "refused"],
  ];
  for (const [client, status] of cases) {
    const result = await seed.guardProbaDatabase({ client, env: on });
    assert.equal(result.status, status);
    assert.deepEqual(writes(client.queries), [], status);
    assert.ok(client.queries.every((text) => /^SELECT /.test(text)));
  }
  assert.equal(
    (await seed.guardProbaDatabase({ client: state(true, false, 1), env: on })).reason,
    "foreign_database",
  );
  // Without the setting, and on the live app's address, the guard does not even look.
  for (const env of [
    { ...on, AHIBIZZ_PROBA: undefined },
    { ...on, BETTER_AUTH_URL: "https://ahibizz.com" },
  ]) {
    const client = state(true, false, 5);
    assert.deepEqual(await seed.guardProbaDatabase({ client, env }), { status: "off" });
    assert.deepEqual(client.queries, []);
  }
});

test("a second run finds its mark and changes nothing", async () => {
  const client = fakeClient((text) => (/platform_settings/.test(text) ? [{}] : []));
  assert.deepEqual(await seed.seedProba({ client, env: on }), { status: "already" });
  assert.deepEqual(writes(client.queries), []);
  assert.equal(client.queries.at(-1), "ROLLBACK");
  assert.ok(client.queries.some((text) => text.includes("pg_advisory_xact_lock")));
  // The accounts are not even counted once the mark is there.
  assert.ok(!client.queries.some((text) => /FROM auth_user/.test(text)));
  // Reels are set back to "now" only in a database the seed has filled.
  const empty = fakeClient();
  assert.deepEqual(await seed.refreshProbaReels({ client: empty, env: on }), {
    status: "unseeded",
    refreshed: 0,
  });
  assert.deepEqual(writes(empty.queries), []);
});

test("the seed never deletes and never prints or stores the password in the clear", async () => {
  const source = read("scripts/proba-seed.mjs");
  assert.doesNotMatch(source, /\b(DELETE\s+FROM|TRUNCATE|DROP\s+(TABLE|SCHEMA|DATABASE))\b/i);
  // The password is read once, to be hashed; nothing logs the environment or a setting's value.
  assert.equal(source.match(/AHIBIZZ_PROBA_PASSWORD/g)?.length, 2);
  assert.match(source, /seedAccounts\(ctx, env\.AHIBIZZ_PROBA_PASSWORD\)/);
  assert.doesNotMatch(source, /console\.\w+\([^)]*(env|password)/i);
  const hash: string = await seed.hashProbaPassword(password);
  assert.ok(!hash.includes(password));
  assert.match(hash, /^[0-9a-f]{32}:[0-9a-f]{128}$/);
  // The app's own sign-in accepts it.
  assert.equal(await verifyPassword({ hash, password }), true);
  assert.equal(await verifyPassword({ hash, password: `${password}x` }), false);
  assert.notEqual(await seed.hashProbaPassword(password), hash);
});

test("the seed command says why it did not run, without a value, and never fails the start", () => {
  const run = (env: Record<string, string>) =>
    spawnSync(process.execPath, [script("proba-seed.mjs")], {
      env: childEnvironment(env),
      encoding: "utf8",
      timeout: 20_000,
    });
  const off = run({ AHIBIZZ_PROBA_PASSWORD: password });
  assert.equal(off.status, 0, off.stderr);
  assert.match(off.stdout, /Proba is off/);
  const live = run({ ...on, BETTER_AUTH_URL: "https://ahibizz.com" });
  assert.equal(live.status, 0, live.stderr);
  assert.match(live.stdout, /refused: BETTER_AUTH_URL is an address of the live app/);
  const { AHIBIZZ_PROBA_PASSWORD: _, ...withoutPassword } = on;
  const missing = run(withoutPassword);
  assert.equal(missing.status, 0, missing.stderr);
  assert.match(missing.stdout, /AHIBIZZ_PROBA_PASSWORD is not set/);
  const noDatabase = run(on);
  assert.equal(noDatabase.status, 0, noDatabase.stderr);
  assert.match(noDatabase.stdout, /DATABASE_URL is not set/);
  for (const result of [off, live, missing, noDatabase])
    assert.ok(!`${result.stdout}${result.stderr}`.includes(password));
});

test("the seeded members accepted the community rules that are in force", () => {
  assert.equal(seed.probaRulesVersion, COMMUNITY_RULES_VERSION);
});

test("the invented world stays invented, honest and inside the product's rules", () => {
  const accounts = Object.entries(world.accounts) as Array<
    [string, { name: string; email: string; package?: string }]
  >;
  assert.ok(accounts.length >= 10);
  for (const [key, account] of accounts) {
    assert.equal(account.email, `${key}@proba.test`);
    assert.ok(probaAddress(account.email));
    assert.match(seed.probaAccountId(key), /^proba[a-z0-9]{27}$/);
    if (account.package) assert.ok(isPackageId(account.package), account.package);
    // Nobody holds more businesses than her membership allows.
    const held = world.businesses.filter((business: { owner: string }) => business.owner === key);
    const membership = isPackageId(account.package) ? account.package : "basic";
    assert.ok(held.length <= packageBusinessLimit(membership), key);
  }
  assert.equal(new Set(accounts.map(([key]) => seed.probaAccountId(key))).size, accounts.length);
  const sizes = JSON.parse(read("db/proba/foto/popis.json")) as Record<string, [number, number]>;
  const photo = (name: string) => {
    assert.ok(sizes[name], name);
    assert.ok(existsSync(new URL(`../db/proba/foto/${name}.webp`, import.meta.url)), name);
  };
  const keys = new Set<string>();
  for (const business of world.businesses) {
    assert.ok(!keys.has(business.key), business.key);
    keys.add(business.key);
    assert.ok(business.owner in world.accounts, business.key);
    // Nobody may take an invented business for a real one.
    assert.match(business.description, /Primjer: ova djelatnost je izmišljena za probu\.$/);
    assert.match(business.phone, /^\+387 \d\d 000 \d{3}$/);
    for (const name of [business.logo, business.cover, ...(business.gallery ?? [])])
      if (name) photo(name);
    if (business.proposal) photo(business.proposal.photo);
  }
  // Every state of the administration's list of businesses is there.
  const states = new Set(world.businesses.map((business: { status?: string }) => business.status));
  for (const state of [undefined, "pending", "draft", "archived"]) assert.ok(states.has(state));
  assert.ok(world.businesses.some((business: { revision?: unknown }) => business.revision));
  assert.ok(world.businesses.some((business: { noPoint?: boolean }) => business.noPoint));
  // A verification is the administration's decision alone: a verified business without any
  // placement and promoted businesses without a verification show that neither follows the other.
  const promoted = new Set(
    world.placements.map((placement: { business: string }) => placement.business),
  );
  const verified = world.businesses.filter((business: { verified?: boolean }) => business.verified);
  assert.ok(verified.some((business: { key: string }) => !promoted.has(business.key)));
  assert.ok(
    world.businesses.some(
      (business: { key: string; verified?: boolean }) =>
        promoted.has(business.key) && !business.verified,
    ),
  );
  for (const reel of world.reels)
    if (reel.video) {
      assert.ok(existsSync(new URL(`../db/proba/reels/${reel.video}.mp4`, import.meta.url)));
      photo(reel.video);
    }
  for (const [business, author] of world.reviews) {
    assert.ok(keys.has(business), business);
    assert.notEqual(
      world.businesses.find((b: { key: string }) => b.key === business).owner,
      author,
    );
  }
  // Credits of the seed are test credits and nothing in the data names a price of a membership.
  assert.doesNotMatch(read("scripts/proba-data.mjs"), /\d+[.,]\d\d\s*(KM|BAM|€)/);
  assert.match(read("scripts/proba-seed.mjs"), /'test', 'admin'/);
  assert.doesNotMatch(read("scripts/proba-seed.mjs"), /'live'/);
});

const startSource = readFileSync(new URL("../scripts/start.mjs", import.meta.url));
const record = `
import { appendFileSync } from "node:fs";
function record(event) {
  appendFileSync(process.env.START_TEST_EVENTS, JSON.stringify(event) + "\\n");
}
`;

function startFixture(t: TestContext) {
  const root = mkdtempSync(path.join(tmpdir(), "ahibizz-proba-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, "scripts"));
  writeFileSync(path.join(root, "package.json"), '{"type":"module"}');
  writeFileSync(path.join(root, "scripts/start.mjs"), startSource);
  for (const name of ["proba-noindex.mjs", "proba-mode.mjs"])
    writeFileSync(path.join(root, "scripts", name), readFileSync(script(name)));
  writeFileSync(
    path.join(root, "scripts/migrate.mjs"),
    `${record}record({ step: "migration" });
process.exitCode = Number(process.env.START_TEST_MIGRATION_EXIT ?? 0);
`,
  );
  writeFileSync(
    path.join(root, "scripts/proba-seed.mjs"),
    `${record}const guard = process.argv.includes("--guard");
record({ step: guard ? "guard" : "seed" });
process.exitCode = Number(
  (guard ? process.env.START_TEST_GUARD_EXIT : process.env.START_TEST_SEED_EXIT) ?? 0,
);
`,
  );
  writeFileSync(
    path.join(root, "server.js"),
    `${record}import http from "node:http";
record({ step: "server", noindex: http.ServerResponse.prototype.writeHead.name === "probaWriteHead" });
`,
  );
  return (overrides: Record<string, string | undefined> = {}) => {
    const events = path.join(root, "events.jsonl");
    rmSync(events, { force: true });
    const result = spawnSync(process.execPath, [path.join(root, "scripts/start.mjs")], {
      cwd: root,
      env: childEnvironment({
        PORT: "43128",
        START_TEST_EVENTS: events,
        DATABASE_URL: "postgresql://fixture.invalid/db",
        BETTER_AUTH_URL: "https://proba.fixture.invalid",
        ...overrides,
      }),
      encoding: "utf8",
      timeout: 20_000,
    });
    assert.ifError(result.error);
    const seen = existsSync(events)
      ? readFileSync(events, "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as { step: string; noindex?: boolean })
      : [];
    return { ...result, events: seen };
  };
}

test("the start runs the seed between the migrations and the server only for the trial", (t) => {
  const start = startFixture(t);
  const plain = start();
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(plain.events, [{ step: "migration" }, { step: "server", noindex: false }]);
  for (const value of ["0", "true", ""]) {
    const other = start({ AHIBIZZ_PROBA: value });
    assert.deepEqual(
      other.events.map((event) => event.step),
      ["migration", "server"],
      JSON.stringify(value),
    );
  }
  const trial = start({ AHIBIZZ_PROBA: "1" });
  assert.equal(trial.status, 0, trial.stderr);
  assert.deepEqual(trial.events, [
    { step: "guard" },
    { step: "migration" },
    { step: "seed" },
    { step: "server", noindex: true },
  ]);
  // A database that is neither empty nor the trial's own: nothing is migrated, nothing starts.
  const foreign = start({ AHIBIZZ_PROBA: "1", START_TEST_GUARD_EXIT: "78" });
  assert.equal(foreign.status, 78);
  assert.deepEqual(foreign.events, [{ step: "guard" }]);
  // A seed that fails is in the log; the app still starts.
  const failed = start({ AHIBIZZ_PROBA: "1", START_TEST_SEED_EXIT: "1" });
  assert.equal(failed.status, 0, failed.stderr);
  assert.deepEqual(
    failed.events.map((event) => event.step),
    ["guard", "migration", "seed", "server"],
  );
  // No seed after a failed migration, and none without a database.
  const broken = start({ AHIBIZZ_PROBA: "1", START_TEST_MIGRATION_EXIT: "9" });
  assert.equal(broken.status, 9);
  assert.deepEqual(broken.events, [{ step: "guard" }, { step: "migration" }]);
  const bare = start({ AHIBIZZ_PROBA: "1", DATABASE_URL: undefined });
  assert.deepEqual(
    bare.events.map((event) => event.step),
    ["server"],
  );
  // The flag on the live app's address changes nothing in what the server answers.
  const live = start({ AHIBIZZ_PROBA: "1", BETTER_AUTH_URL: "https://ahibizz.com" });
  assert.deepEqual(live.events.at(-1), { step: "server", noindex: false });
});

test("every answer of the trial server carries noindex, and none without the setting", () => {
  const program = `
import http from "node:http";
const server = http.createServer((request, response) => {
  if (request.url === "/implicit") return response.end("ok");
  response.writeHead(200, { "content-type": "text/plain" });
  response.end("ok");
});
server.listen(0, "127.0.0.1", async () => {
  const { port } = server.address();
  const seen = [];
  for (const path of ["/", "/implicit"])
    seen.push((await fetch("http://127.0.0.1:" + port + path)).headers.get("x-robots-tag"));
  console.log(JSON.stringify(seen));
  server.close();
});
`;
  const answer = (env: Record<string, string>) => {
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        new URL("../scripts/proba-noindex.mjs", import.meta.url).href,
        "--input-type=module",
        "-e",
        program,
      ],
      { env: childEnvironment(env), encoding: "utf8", timeout: 20_000 },
    );
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout) as Array<string | null>;
  };
  assert.deepEqual(answer(on), ["noindex, nofollow", "noindex, nofollow"]);
  assert.deepEqual(answer({}), [null, null]);
  assert.deepEqual(answer({ ...on, AHIBIZZ_PROBA: "true" }), [null, null]);
  assert.deepEqual(answer({ ...on, BETTER_AUTH_URL: "https://www.ahibizz.com" }), [null, null]);
});

test("robots.txt of the trial closes everything; the live one is as it was", (t) => {
  withEnvironment(t, { AHIBIZZ_PROBA: "1", BETTER_AUTH_URL: "https://proba.fixture.invalid" });
  assert.deepEqual(robots(), { rules: { userAgent: "*", disallow: "/" } });
  process.env.AHIBIZZ_PROBA = "0";
  const live = robots().rules as { allow?: string; disallow?: string[] };
  assert.equal(live.allow, "/");
  assert.ok(live.disallow?.includes("/administracija"));
  process.env.AHIBIZZ_PROBA = "1";
  process.env.BETTER_AUTH_URL = "https://ahibizz.com";
  assert.equal((robots().rules as { allow?: string }).allow, "/");
});

test("a message to a seeded address counts as sent on the trial and is sent everywhere else", async (t) => {
  let sent = 0;
  t.mock.method(nodemailer, "createTransport", () => ({
    async sendMail() {
      sent++;
    },
  }));
  const send = createSmtpSender({
    host: "unused.invalid",
    port: 465,
    secure: true,
    user: "fixture",
    password: "fixture",
    from: "no-reply@example.invalid",
  });
  const message = (to: string) =>
    ({
      kind: "verification",
      to,
      url: "https://proba.fixture.invalid/api/auth/verify-email",
    }) as const;
  withEnvironment(t, { AHIBIZZ_PROBA: "1", BETTER_AUTH_URL: "https://proba.fixture.invalid" });
  await send(message("clan@proba.test"));
  await send(message("CLAN@PROBA.TEST"));
  assert.equal(sent, 0);
  // The owner's own account, registered on the trial with a real address, gets its mail.
  await send(message("recipient@mail-fixture.invalid"));
  assert.equal(sent, 1);
  delete process.env.AHIBIZZ_PROBA;
  await send(message("clan@proba.test"));
  assert.equal(sent, 2);
});

test("the trial runs without mail settings and then sends nothing; a half-filled set is still a mistake", async (t) => {
  const base = {
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://ahibizz_ci:fixture-only@127.0.0.1:5432/ahibizz_ci?sslmode=disable",
    BETTER_AUTH_URL: "https://proba.fixture.invalid",
    BETTER_AUTH_SECRET: "fixture-only-secret-with-at-least-thirty-two-characters",
  };
  const mail = {
    SMTP_HOST: "smtp.fixture.invalid",
    SMTP_PORT: "465",
    SMTP_USER: "fixture-mailer",
    SMTP_PASSWORD: "fixture-only-mail-password",
    SMTP_FROM: "no-reply@fixture.invalid",
  };
  // Only the trial may do without mail, and never on an address of the live app.
  assert.equal(readAuthConfiguration(base), null);
  assert.equal(
    readAuthConfiguration({ ...base, AHIBIZZ_PROBA: "1", BETTER_AUTH_URL: "https://ahibizz.com" }),
    null,
  );
  assert.equal(probaWithoutMail({ ...base, AHIBIZZ_PROBA: "1" }), true);
  assert.equal(probaWithoutMail({ ...base, ...mail, AHIBIZZ_PROBA: "1" }), false);
  assert.equal(probaWithoutMail({ ...base, AHIBIZZ_PROBA: "1", SMTP_HOST: mail.SMTP_HOST }), false);
  const trial = readAuthConfiguration({ ...base, AHIBIZZ_PROBA: "1" });
  assert.equal(trial?.baseURL, "https://proba.fixture.invalid");
  assert.match(trial?.smtp.host ?? "", /\.invalid$/);
  // With its mail settings the trial keeps them; with only some of them it stays unavailable.
  assert.equal(
    readAuthConfiguration({ ...base, ...mail, AHIBIZZ_PROBA: "1" })?.smtp.host,
    mail.SMTP_HOST,
  );
  assert.equal(
    readAuthConfiguration({ ...base, AHIBIZZ_PROBA: "1", SMTP_HOST: mail.SMTP_HOST }),
    null,
  );

  let sent = 0;
  t.mock.method(nodemailer, "createTransport", () => ({
    async sendMail() {
      sent++;
    },
  }));
  if (!trial) throw new Error("the trial configuration is missing");
  const send = createSmtpSender(trial.smtp);
  const message = {
    kind: "verification",
    to: "recipient@mail-fixture.invalid",
    url: "https://proba.fixture.invalid/api/auth/verify-email",
  } as const;
  withEnvironment(t, { AHIBIZZ_PROBA: "1", BETTER_AUTH_URL: "https://proba.fixture.invalid" });
  await send(message);
  assert.equal(sent, 0);
});

test("the Proba label is drawn from tokens, without gold, and only when the page says so", () => {
  const css = read("src/app/proba.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  assert.doesNotMatch(css, /gold|zlat/i);
  for (const selector of css.match(/^[^{}]+(?=\{)/gm) ?? [])
    for (const part of selector.split(",")) assert.match(part.trim(), /^html\[data-proba\] /, part);
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /probaMode\(\)\s*\?/);
  assert.match(layout, /t\("Proba"\)/);
});
