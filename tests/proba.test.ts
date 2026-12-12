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
import { businessAmenities } from "../src/lib/business-details";
import { COMMUNITY_RULES_VERSION } from "../src/lib/community-rules";
import { verificationTicket } from "../src/lib/help-center";
import { isPackageId, packageBusinessLimit, packageUnitLimit } from "../src/lib/packages";
import { RENTAL_BRANDS } from "../src/lib/rentals";
import { readAuthConfiguration } from "../src/server/auth/config";
import { createSmtpSender } from "../src/server/auth/mail";

// The trial app ("proba", docs/handover/PROBA.md): what switches it on, what its seed refuses
// and what it never does. The seed's full run against a real database is recorded in the handoff.
const seed = await import(new URL("../scripts/proba-seed.mjs", import.meta.url).href);
const world = await import(new URL("../scripts/proba-data.mjs", import.meta.url).href);
const { dodaci } = await import(new URL("../scripts/proba-dodaci.mjs", import.meta.url).href);
const supplementKeys: string[] = dodaci.map((dodatak: { key: string }) => dodatak.key);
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
  // The mark names every supplement: this is what the start every six hours finds.
  const mark = { value: { seededAt: "2026-12-12T08:00:00.000Z", dodaci: supplementKeys } };
  const client = fakeClient((text) => (/platform_settings/.test(text) ? [mark] : []));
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
  // In a filled one the Reels are all it touches: nothing a person did in the trial since
  // (a cancelled request, a review, a changed profile) is set back, and nothing is added.
  const filled = fakeClient((text) =>
    /platform_settings/.test(text) ? [mark] : /RETURNING/.test(text) ? [{ id: "reel" }] : [],
  );
  const refreshed = await seed.refreshProbaReels({ client: filled, env: on });
  assert.equal(refreshed.status, "refreshed");
  assert.ok(refreshed.refreshed > 0);
  const touched = writes(filled.queries);
  assert.ok(touched.some((text) => /^UPDATE business_reel /.test(text)));
  for (const text of touched)
    if (/^UPDATE/.test(text)) {
      assert.match(text, /^UPDATE business_reel SET status = 'published'/);
      assert.match(text, /WHERE id = \$1 AND status IN \('published', 'expired'\)/);
    } else {
      assert.match(text, /^INSERT INTO business_reel_part /);
      assert.match(text, /ON CONFLICT \(reel_id, part_index\) DO NOTHING/);
    }
});

/**
 * A database as the first seed left it and the trial has used since: the mark names no
 * supplement. `refuse` makes the database turn one statement down, as it does when the trial
 * already holds a row of its own in that place.
 */
function seededBefore(refuse?: { when: RegExp; code: string }) {
  const calls: Array<{ text: string; values: unknown[] }> = [];
  const mark = { seededAt: "2026-12-12T08:00:00.000Z", accounts: 14, businesses: 19 };
  let refused = 0;
  return {
    calls,
    mark,
    refused: () => refused,
    async query(text: string, values: unknown[] = []) {
      calls.push({ text, values });
      if (refuse?.when.test(text) && refused === 0) {
        refused++;
        throw Object.assign(new Error("fixture: the database turned the row down"), {
          code: refuse.code,
        });
      }
      if (/FROM platform_settings/.test(text)) return { rows: [{ value: mark }] };
      if (/FROM directory_category/.test(text))
        return { rows: [{ id: "category", slug: "servisi-rent-a-car", parent_id: "parent" }] };
      if (/RETURNING/.test(text))
        return { rows: [{ id: "row", slot: 1, version: 3, made: new Date(), ends: new Date() }] };
      return { rows: [] };
    },
  };
}

test("a seeded database gets a new supplement once, beside what the trial holds", async () => {
  const client = seededBefore();
  const result = await seed.seedProba({ client, env: on });
  assert.equal(result.status, "supplemented");
  assert.deepEqual(result.dodaci, supplementKeys);
  assert.equal(result.skipped, 0);
  const texts = client.calls.map((call) => call.text);
  assert.match(texts[0] ?? "", /^BEGIN/);
  assert.equal(texts.at(-1), "COMMIT");
  // The base is not seeded again: no category migration, no conversations, credits or Reels,
  // and nobody counts the accounts of a database that carries the mark.
  for (const table of [
    "directory_category",
    "credit_ledger",
    "promotion_order",
    "business_reel",
    "home_featured",
    "business_warning",
    "investor_application",
    "inspector",
  ])
    assert.ok(!texts.some((text) => new RegExp(`INSERT INTO ${table}\\b`).test(text)), table);
  assert.ok(!texts.some((text) => /count\(\*\).*FROM auth_user/.test(text)));
  // Every new row is tried on its own, so one the trial already has cannot stop the rest; a
  // change to a seeded value says in its own condition that the value must still be the seeded
  // one. Nothing else is written, and no state of an appointment, a stay or a rental is changed.
  const guarded = [
    /^UPDATE directory_business b SET version = b\.version \+ 1\s+WHERE [\s\S]*d\.amenities = \$2::text\[\]/,
    /^UPDATE directory_business_details SET amenities = \$2::text\[\], business_version = \$3/,
    /^UPDATE business_menu SET meat = \$3::jsonb[\s\S]*WHERE business_id = \$1 AND meat = \$2::jsonb/,
    /^UPDATE personal_profile SET skills = \$2::text\[\][\s\S]*AND skills = '\{\}'/,
    /^UPDATE platform_settings SET value = \$2::jsonb, updated_at = now\(\) WHERE key = \$1$/,
    /^UPDATE directory_business SET gallery_order = \$2::integer\[\]\s+WHERE [\s\S]*gallery_order = '\{\}'/,
    /^UPDATE stay_unit SET max_guests = \$2::smallint\s+WHERE [\s\S]*max_guests IS NULL/,
  ];
  let inside = false;
  let tried = 0;
  for (const text of texts) {
    if (text === "SAVEPOINT proba_dodatak") {
      assert.equal(inside, false);
      inside = true;
      tried++;
    } else if (/^(RELEASE|ROLLBACK TO) SAVEPOINT proba_dodatak$/.test(text)) inside = false;
    else if (writes([text]).length && !inside)
      assert.ok(
        guarded.some((pattern) => pattern.test(text)),
        text,
      );
    assert.doesNotMatch(text, /\b(DELETE\s+FROM|TRUNCATE)\b/i);
    assert.doesNotMatch(
      text,
      /UPDATE (stay_booking|rental_booking|booking_entry SET status|business_review SET (rating|body|withdrawn|hidden)|auth_user|support_request)\b/,
    );
  }
  assert.equal(inside, false);
  assert.ok(tried > 60, String(tried));
  // The mark keeps what it said and now names the supplement, so the next start adds nothing.
  const marked = client.calls.find((call) => /^UPDATE platform_settings/.test(call.text));
  const value = JSON.parse(String(marked?.values[1]));
  assert.equal(marked?.values[0], seed.probaMarkerKey);
  assert.equal(value.seededAt, client.mark.seededAt);
  assert.deepEqual(value.dodaci, supplementKeys);
  assert.deepEqual([value.accounts, value.businesses], [result.accounts, result.businesses]);
  // The new account's password is hashed here too; the value itself goes nowhere.
  const accountRow = client.calls.find((call) => /^INSERT INTO auth_account/.test(call.text));
  assert.match(String(accountRow?.values[2]), /^[0-9a-f]{32}:[0-9a-f]{128}$/);
  for (const call of client.calls)
    for (const item of call.values) assert.ok(!String(item).includes(password));
});

test("a row the trial already holds in its own way is left out and the rest goes on", async () => {
  // A member wrote her own review of that business in the trial: one review per member.
  const client = seededBefore({ when: /^INSERT INTO business_review \(/, code: "23505" });
  const result = await seed.seedProba({ client, env: on });
  assert.equal(result.status, "supplemented");
  assert.equal(client.refused(), 1);
  assert.equal(result.skipped, 1);
  const texts = client.calls.map((call) => call.text);
  const at = texts.findIndex((text) => /^INSERT INTO business_review \(/.test(text));
  assert.equal(texts[at - 1], "SAVEPOINT proba_dodatak");
  assert.equal(texts[at + 1], "ROLLBACK TO SAVEPOINT proba_dodatak");
  // Its reply was not written, the next review was, and the whole was kept.
  assert.ok(texts.slice(at + 2).some((text) => /^INSERT INTO business_review \(/.test(text)));
  assert.equal(texts.at(-1), "COMMIT");
  // Anything that is not a rule of the database about the row stops the seed and keeps nothing.
  const broken = seededBefore({ when: /^INSERT INTO stay_unit/, code: "57014" });
  await assert.rejects(seed.seedProba({ client: broken, env: on }), /fixture/);
  assert.equal(broken.calls.at(-1)?.text, "ROLLBACK");
  assert.ok(!broken.calls.some((call) => call.text === "COMMIT"));
  assert.ok(!broken.calls.some((call) => /^UPDATE platform_settings/.test(call.text)));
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

type Hours = Array<{ weekday: number; windows: Array<{ startMinute: number; endMinute: number }> }>;
type Invented = {
  key: string;
  owner: string;
  description: string;
  phone: string;
  hours: Hours;
  amenities: string[];
  logo?: string;
  cover?: string;
  gallery?: string[];
  days?: number;
  lat?: number;
  lng?: number;
  status?: string;
  verified?: boolean;
};
type Supplement = {
  key: string;
  accounts?: Record<string, { name: string; email: string; days?: number; package?: string }>;
  businesses?: Invented[];
  gallery?: Array<[string, string[]]>;
  amenities?: Array<[string, string[]]>;
  meat?: Array<[string, Array<{ kind: string; supplier: string }>]>;
  skills?: Array<[string, string[]]>;
  reviews?: Array<{
    business: string;
    author?: string;
    guest?: { name: string; email: string };
    rating: number;
    days: number;
    body: string;
    reply?: { days: number; body: string };
    proof?: string;
  }>;
  staff?: Array<[string, Array<[string, string, boolean]>]>;
  bookings?: Array<{
    business: string;
    customer: string;
    service: string;
    staff?: string;
    day: number;
    hour: number;
    steps: Array<[string, string]>;
  }>;
  rulesConsent?: string[];
  galleryOrder?: Array<[string, number[]]>;
  stayRules?: {
    business: string;
    maxGuests?: Array<[string, number]>;
    rules?: { cancelDays: number; cancelNote: string; extra: string };
  };
  threads?: Array<{
    business?: string;
    from: string;
    to?: string;
    read?: boolean;
    messages: Array<[string, string, { photo: string; small: string }?]>;
  }>;
  news?: Array<{
    key: string;
    title: string;
    body: string;
    button?: { label: string; target: string };
    translations?: Record<string, { title: string; body: string; button?: string }>;
  }>;
  stays?: {
    business: string;
    series?: string;
    units: Array<{ key: string; type: string; beds: number; price: number; photos: number[] }>;
    bookings: Array<{
      unit: string;
      guest?: string;
      from: number;
      to: number;
      steps: string[];
      adults?: number;
      children?: number;
      cancelNote?: string;
    }>;
  };
  rentals?: {
    business: string;
    vehicles: Array<{
      key: string;
      brand: string;
      fuel: string;
      transmission: string;
      seats: number;
      photo: number;
      price: number;
      unit: string;
    }>;
    bookings: Array<{
      vehicle: string;
      guest?: string;
      from: [number, number];
      to: [number, number];
      steps: string[];
    }>;
  };
  supportRequests?: Array<{ key: string; actor: string; subject: string; topic?: string }>;
};
const supplements = dodaci as Supplement[];

/** The state a stay or a rental is left in, and whether it holds its days for anybody else. */
function requestState(steps: string[]) {
  assert.match(steps.join(" "), /^(block|request( approve( cancel)?| decline| cancel)?)$/);
  const last = steps.at(-1);
  const state =
    last === "request"
      ? "requested"
      : last === "decline"
        ? "declined"
        : last === "cancel"
          ? "cancelled"
          : "confirmed";
  return { state, holds: state === "requested" || state === "confirmed" };
}
/** No two of the spans that hold their days meet; a span ends where the next may begin. */
function apart(spans: Array<{ from: number; to: number }>) {
  const sorted = [...spans].sort((a, b) => a.from - b.from);
  return sorted.every((span, index) => index === 0 || (sorted[index - 1]?.to ?? 0) <= span.from);
}

test("every supplement keeps the rules of the invented world", () => {
  assert.ok(supplements.length >= 1);
  assert.equal(new Set(supplementKeys).size, supplementKeys.length);
  for (const key of supplementKeys) assert.match(key, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  const sizes = JSON.parse(read("db/proba/foto/popis.json")) as Record<string, [number, number]>;
  const photo = (name: string) => {
    assert.ok(sizes[name], name);
    assert.ok(existsSync(new URL(`../db/proba/foto/${name}.webp`, import.meta.url)), name);
  };
  const amenityIds = new Set<string>(businessAmenities.map((amenity) => amenity.id));
  // What is known so far: the base, then every supplement in its order.
  const accounts = new Map<string, { days?: number; package?: string }>(
    Object.entries(world.accounts),
  );
  const businesses = new Map<string, Invented>(
    world.businesses.map((business: Invented) => [business.key, business]),
  );
  const gallery = new Map<string, string[]>(
    world.businesses.map((business: Invented) => [business.key, [...(business.gallery ?? [])]]),
  );
  const amenities = new Map<string, string[]>(
    world.businesses.map((business: Invented) => [business.key, business.amenities]),
  );
  const phones = new Set<string>(world.businesses.map((business: Invented) => business.phone));
  const reviewed = new Set<string>(
    world.reviews.map(([business, author]: [string, string]) => `${business}:${author}`),
  );
  const hoursTaken = new Set<string>(
    world.bookings.map(
      (booking: { business: string; hour: number }) => `${booking.business}:${booking.hour}`,
    ),
  );
  const requests = new Set<string>(
    world.supportRequests.map((request: { key: string }) => request.key),
  );
  const staff = new Set<string>();
  const sections = new Set<string>();
  type Stays = NonNullable<Supplement["stays"]>;
  const stayUnits = new Map<string, Stays["units"]>();
  const stayBookings = new Map<string, Stays["bookings"]>();
  const staySeries = new Set<string>();
  const newsKeys = new Set<string>();
  const threadPairs = new Set<string>(
    world.threads.map((thread: { business?: string; from: string; to?: string }) => {
      const other = thread.business
        ? world.businesses.find((b: Invented) => b.key === thread.business).owner
        : thread.to;
      return `${thread.business ?? ""}:${[thread.from, other].sort().join(":")}`;
    }),
  );
  const member = (key: string | undefined, what: string) =>
    assert.ok(key !== undefined && accounts.has(key), `${what}: ${key}`);
  const owned = (key: string, what: string) => {
    const business = businesses.get(key);
    assert.ok(business, `${what}: ${key}`);
    return business;
  };
  const membership = (key: string) => {
    const held = accounts.get(key)?.package;
    return isPackageId(held) ? held : "basic";
  };

  for (const dodatak of supplements) {
    for (const section of Object.keys(dodatak)) if (section !== "key") sections.add(section);
    for (const [key, account] of Object.entries(dodatak.accounts ?? {})) {
      assert.ok(!accounts.has(key), key);
      assert.equal(account.email, `${key}@proba.test`);
      assert.ok(probaAddress(account.email));
      assert.match(seed.probaAccountId(key), /^proba[a-z0-9]{27}$/);
      if (account.package) assert.ok(isPackageId(account.package), account.package);
      accounts.set(key, account);
    }
    for (const business of dodatak.businesses ?? []) {
      assert.ok(!businesses.has(business.key), business.key);
      member(business.owner, business.key);
      assert.match(business.description, /Primjer: ova djelatnost je izmišljena za probu\.$/);
      assert.match(business.phone, /^\+387 \d\d 000 \d{3}$/);
      assert.ok(!phones.has(business.phone), business.phone);
      phones.add(business.phone);
      for (const name of [business.logo, business.cover, ...(business.gallery ?? [])])
        if (name) photo(name);
      for (const id of business.amenities) assert.ok(amenityIds.has(id), id);
      // The small map on the profile needs a point; a verification is never part of a supplement.
      assert.equal(typeof business.lat, "number", business.key);
      assert.equal(typeof business.lng, "number", business.key);
      assert.equal(business.verified, undefined, business.key);
      businesses.set(business.key, business);
      gallery.set(business.key, [...(business.gallery ?? [])]);
      amenities.set(business.key, business.amenities);
    }
    for (const [key, photos] of dodatak.gallery ?? []) {
      owned(key, "gallery");
      const all = gallery.get(key) ?? [];
      for (const name of photos) {
        photo(name);
        assert.ok(!all.includes(name), `${key}: ${name}`);
        all.push(name);
      }
      // A gallery has eight places.
      assert.ok(all.length <= 8, key);
    }
    for (const [key, ids] of dodatak.amenities ?? []) {
      owned(key, "amenities");
      assert.equal(new Set(ids).size, ids.length, key);
      for (const id of ids) assert.ok(amenityIds.has(id), id);
      // A supplement adds amenities and takes none away.
      for (const id of amenities.get(key) ?? []) assert.ok(ids.includes(id), `${key}: ${id}`);
    }
    for (const [key, suppliers] of dodatak.meat ?? []) {
      assert.equal(key, world.menu.business);
      for (const row of suppliers) assert.ok(row.kind.trim() && row.supplier.trim());
    }
    for (const [key, skills] of dodatak.skills ?? []) {
      member(key, "skills");
      assert.ok(skills.length > 0, key);
    }
    for (const review of dodatak.reviews ?? []) {
      const business = owned(review.business, "review");
      assert.ok(Boolean(review.author) !== Boolean(review.guest), review.body);
      if (review.author) {
        member(review.author, "review");
        // Nobody reviews her own business, and nobody before she joined.
        assert.notEqual(business.owner, review.author);
        assert.ok(review.days < (accounts.get(review.author)?.days ?? 0), review.body);
      } else if (review.guest) {
        assert.match(review.guest.email, /^gost\.[a-z]+@proba\.test$/);
        assert.ok(probaAddress(review.guest.email));
        assert.ok(!accounts.has(review.guest.email.split("@")[0] ?? ""));
      }
      // One review of a business by one person, among the seeded ones too.
      const pair = `${review.business}:${review.author ?? review.guest?.email}`;
      assert.ok(!reviewed.has(pair), pair);
      reviewed.add(pair);
      assert.ok(Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5);
      assert.ok(review.days >= 0 && review.days < (business.days ?? 0), pair);
      // The owner answers after the review, and not in the future.
      if (review.reply) assert.ok(review.reply.days >= 0 && review.reply.days < review.days, pair);
      if (review.proof) photo(review.proof);
    }
    for (const [key, people] of dodatak.staff ?? []) {
      owned(key, "staff");
      for (const [name, title] of people) {
        assert.ok(name.trim() && title.trim());
        assert.ok(!staff.has(`${key}:${name}`), name);
        staff.add(`${key}:${name}`);
      }
    }
    for (const booking of dodatak.bookings ?? []) {
      const business = owned(booking.business, "booking");
      member(booking.customer, "booking");
      assert.notEqual(business.owner, booking.customer);
      // An hour of its own in that business, so no two appointments meet whatever the day is.
      const hour = `${booking.business}:${booking.hour}`;
      assert.ok(!hoursTaken.has(hour), hour);
      hoursTaken.add(hour);
      // Inside the opening hours of every working day (a Sunday moves away, probaDay).
      for (const day of business.hours.filter((entry) => entry.weekday !== 7))
        if (day.windows.length)
          assert.ok(
            day.windows.some(
              (window) =>
                window.startMinute <= booking.hour * 60 &&
                booking.hour * 60 + 60 <= window.endMinute,
            ),
            hour,
          );
      if (booking.staff) assert.ok(staff.has(`${booking.business}:${booking.staff}`), hour);
      assert.deepEqual(booking.steps[0], ["create", "requested"]);
    }
    for (const key of dodatak.rulesConsent ?? []) member(key, "consent");
    for (const [key, order] of dodatak.galleryOrder ?? []) {
      owned(key, "order");
      // Every photo of the gallery has its place in the order, once.
      const places = (gallery.get(key) ?? []).map((_, index) => index + 1);
      assert.deepEqual(
        [...order].sort((a, b) => a - b),
        places,
        key,
      );
      assert.notDeepEqual(order, places, key);
    }
    if (dodatak.stayRules) {
      const known = stayUnits.get(dodatak.stayRules.business) ?? [];
      for (const [unit, guests] of dodatak.stayRules.maxGuests ?? []) {
        assert.ok(
          known.some((entry) => entry.key === unit),
          unit,
        );
        assert.ok(guests >= 1 && guests <= 99);
      }
      const rules = dodatak.stayRules.rules;
      if (rules) {
        assert.ok([0, 1, 3, 7, 14].includes(rules.cancelDays));
        assert.match(rules.cancelNote, /^Primjer: /);
        assert.match(rules.extra, /^Primjer: /);
      }
    }
    for (const thread of dodatak.threads ?? []) {
      member(thread.from, "thread");
      const other = thread.business ? owned(thread.business, "thread").owner : thread.to;
      member(other, "thread");
      assert.notEqual(thread.from, other);
      const pair = `${thread.business ?? ""}:${[thread.from, other].sort().join(":")}`;
      assert.ok(!threadPairs.has(pair), pair);
      threadPairs.add(pair);
      for (const [sender, body, picture] of thread.messages) {
        assert.ok(sender === thread.from || sender === other, sender);
        assert.ok(body.trim() || picture);
        if (picture) {
          photo(picture.photo);
          photo(picture.small);
          // What the app itself would store: at most 1600 by 1200, the small one 480 wide.
          const [width, height] = sizes[picture.photo] ?? [0, 0];
          assert.ok(width <= 1600 && height <= 1200, picture.photo);
          assert.ok((sizes[picture.small]?.[0] ?? 0) <= 480, picture.small);
        }
      }
    }
    for (const item of dodatak.news ?? []) {
      assert.ok(!newsKeys.has(item.key), item.key);
      newsKeys.add(item.key);
      // Invented news says so in what a person reads, in every language it is written in.
      assert.match(item.title, /^Primjer: /);
      assert.match(item.body, /^Primjer: /);
      assert.ok(item.title.length <= 60 && item.body.length <= 500);
      if (item.button) {
        assert.ok(item.button.label.length <= 30);
        assert.match(item.button.target, /^\/[a-z0-9][A-Za-z0-9/?&=_-]*$/);
      }
      for (const [locale, text] of Object.entries(item.translations ?? {})) {
        assert.match(locale, /^(en|de|ar|tr)$/);
        assert.ok(text.title.length <= 60 && text.body.length <= 500);
        assert.equal(Boolean(text.button), Boolean(item.button));
        if (locale === "en") {
          assert.match(text.title, /^Example: /);
          assert.match(text.body, /^Example: /);
        }
      }
    }
    if (dodatak.stays) {
      const { business: key, units, bookings: added } = dodatak.stays;
      const business = owned(key, "stays");
      const before = stayUnits.get(key) ?? [];
      // Stays of a later supplement go beside the earlier ones under a name of their own.
      assert.ok(!staySeries.has(`${key}:${dodatak.stays.series ?? ""}`));
      staySeries.add(`${key}:${dodatak.stays.series ?? ""}`);
      for (const unit of units) assert.ok(!before.some((entry) => entry.key === unit.key));
      const allUnits = [...before, ...units];
      stayUnits.set(key, allUnits);
      const bookings = [...(stayBookings.get(key) ?? []), ...added];
      stayBookings.set(key, bookings);
      assert.ok(
        allUnits.length > 0 && allUnits.length <= packageUnitLimit(membership(business.owner)),
      );
      for (const booking of added) {
        assert.equal(booking.adults === undefined, booking.children === undefined);
        if (booking.adults !== undefined) {
          assert.ok(booking.guest && booking.adults >= 1 && (booking.children ?? 0) >= 0);
          const most = (dodatak.stayRules?.maxGuests ?? []).find(([u]) => u === booking.unit)?.[1];
          if (most) assert.ok(booking.adults + (booking.children ?? 0) <= most, booking.unit);
        }
        if (booking.cancelNote) assert.match(booking.cancelNote, /^Primjer: /);
      }
      assert.equal(new Set(units.map((unit) => unit.key)).size, units.length);
      for (const unit of units) {
        assert.match(unit.type, /^(room|apartment)$/);
        assert.ok(unit.beds >= 1 && unit.price > 0);
        // Photos of a unit are places in the gallery of its business.
        assert.equal(new Set(unit.photos).size, unit.photos.length, unit.key);
        for (const place of unit.photos)
          assert.ok(place >= 1 && place <= (gallery.get(key) ?? []).length, `${unit.key}:${place}`);
      }
      for (const unit of allUnits) {
        const held = bookings.filter(
          (booking) => booking.unit === unit.key && requestState(booking.steps).holds,
        );
        assert.ok(apart(held), unit.key);
      }
      for (const booking of bookings) {
        assert.ok(
          allUnits.some((unit) => unit.key === booking.unit),
          booking.unit,
        );
        assert.ok(booking.from < booking.to);
        assert.equal(booking.steps[0] === "block", booking.guest === undefined);
        if (booking.guest) {
          member(booking.guest, "stay");
          assert.notEqual(business.owner, booking.guest);
        }
      }
      // Nobody stays in two units at once.
      for (const guest of new Set(bookings.map((booking) => booking.guest)))
        if (guest)
          assert.ok(
            apart(bookings.filter((b) => b.guest === guest && requestState(b.steps).holds)),
            guest,
          );
    }
    if (dodatak.rentals) {
      const { business: key, vehicles, bookings } = dodatak.rentals;
      const business = owned(key, "rentals");
      assert.ok(
        vehicles.length > 0 && vehicles.length <= packageUnitLimit(membership(business.owner)),
      );
      assert.equal(new Set(vehicles.map((vehicle) => vehicle.key)).size, vehicles.length);
      for (const vehicle of vehicles) {
        // No maker is named: an invented vehicle is nobody's product.
        assert.equal(vehicle.brand, "Ostalo");
        assert.ok((RENTAL_BRANDS as readonly string[]).includes(vehicle.brand));
        assert.match(vehicle.fuel, /^(petrol|diesel|hybrid|electric)$/);
        assert.match(vehicle.transmission, /^(manual|automatic)$/);
        assert.match(vehicle.unit, /^(hour|day)$/);
        assert.ok(vehicle.seats >= 1 && vehicle.price > 0);
        assert.ok(vehicle.photo >= 1 && vehicle.photo <= (gallery.get(key) ?? []).length);
      }
      const span = (booking: { from: [number, number]; to: [number, number] }) => ({
        from: booking.from[0] * 24 + booking.from[1],
        to: booking.to[0] * 24 + booking.to[1],
      });
      for (const vehicle of vehicles)
        assert.ok(
          apart(
            bookings
              .filter((b) => b.vehicle === vehicle.key && requestState(b.steps).holds)
              .map(span),
          ),
          vehicle.key,
        );
      for (const booking of bookings) {
        assert.ok(
          vehicles.some((vehicle) => vehicle.key === booking.vehicle),
          booking.vehicle,
        );
        assert.ok(span(booking).from < span(booking).to);
        assert.equal(booking.steps[0] === "block", booking.guest === undefined);
        if (booking.guest) {
          member(booking.guest, "rental");
          assert.notEqual(business.owner, booking.guest);
        }
      }
      for (const guest of new Set(bookings.map((booking) => booking.guest)))
        if (guest)
          assert.ok(
            apart(
              bookings.filter((b) => b.guest === guest && requestState(b.steps).holds).map(span),
            ),
            guest,
          );
    }
    for (const request of dodatak.supportRequests ?? []) {
      assert.ok(!requests.has(request.key), request.key);
      requests.add(request.key);
      member(request.actor, "request");
    }
  }

  // Nobody holds more businesses than her membership allows, with the supplements counted in.
  for (const key of accounts.keys()) {
    const held = [...businesses.values()].filter((business) => business.owner === key);
    assert.ok(held.length <= packageBusinessLimit(membership(key)), key);
  }
  // Every section a supplement uses is one the seed applies: a new kind of rows cannot be
  // written into the data and silently left out of the database.
  const seedSource = read("scripts/proba-seed.mjs");
  for (const section of sections) assert.ok(seedSource.includes(`dodatak.${section}`), section);
  // The same wording rules as the base: no price of a membership, "djelatnost" and "članarina",
  // no address outside the trial's own and nothing fetched from anywhere.
  const data = read("scripts/proba-dodaci.mjs");
  assert.doesNotMatch(data, /\d+[.,]\d\d\s*(KM|BAM|€)/);
  assert.doesNotMatch(data, /\bpos(ao|la|lu|lom|lovi)\b|\bpaket/i);
  assert.doesNotMatch(data, /https?:|www\./i);
  for (const address of data.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [])
    assert.ok(probaAddress(address), address);
  assert.doesNotMatch(data, /halal|verified|provjeren/i);
});

test("the second supplement shows the five new functions", () => {
  const added = supplements.find((dodatak) => dodatak.key === "nove-funkcije");
  assert.ok(added);
  // A gallery of six to eight photos in an order its owner set.
  assert.ok((added.galleryOrder ?? []).some(([, order]) => order.length >= 6 && order.length <= 8));
  // The most guests on some units, house rules, a request with adults and children.
  assert.ok((added.stayRules?.maxGuests ?? []).length >= 1);
  assert.ok(added.stayRules?.rules);
  assert.ok(
    (added.stays?.bookings ?? []).some((b) => (b.adults ?? 0) >= 1 && (b.children ?? 0) >= 1),
  );
  // A conversation with one photo that the other side has read.
  const withPhoto = (added.threads ?? []).filter(
    (thread) => thread.read && thread.messages.filter(([, , picture]) => picture).length === 1,
  );
  assert.equal(withPhoto.length, 1);
  // One published piece of news with a button and an English translation, published at the
  // moment of seeding: after every seeded account was made, or nobody would see it.
  assert.equal(added.news?.length, 1);
  assert.equal(added.news?.[0]?.button?.target, "/mapa");
  assert.ok(added.news?.[0]?.translations?.en);
  assert.match(read("scripts/proba-seed.mjs"), /'published', \$2, \$3, \$4, \$5,\s+now\(\)/);
  // Everyone who registered has accepted the rules in force: the seed gives it to the accounts
  // that may sign in, this supplement to the two who still wait.
  const waiting = Object.entries(world.accounts)
    .filter(([, account]) =>
      ["unverified", "pending"].includes((account as { state?: string }).state ?? ""),
    )
    .map(([key]) => key);
  assert.deepEqual([...(added.rulesConsent ?? [])].sort(), waiting.sort());
});

test("the first supplement fills the screens of the fifth version", () => {
  const v5 = supplements.find((dodatak) => dodatak.key === "v5-ekrani");
  assert.ok(v5);
  const base = (key: string) =>
    world.businesses.find((business: Invented) => business.key === key) as Invented | undefined;
  // "Sve recenzije": two businesses with enough reviews for the distribution, and owners' answers.
  const reviewsOf = (key: string) =>
    world.reviews.filter(([business]: [string]) => business === key).length +
    (v5.reviews ?? []).filter((review) => review.business === key).length;
  const wellReviewed = [...new Set((v5.reviews ?? []).map((review) => review.business))].filter(
    (key) => reviewsOf(key) >= 8,
  );
  assert.ok(wellReviewed.length >= 2, String(wellReviewed));
  for (const key of wellReviewed) {
    const ratings = new Set(
      (v5.reviews ?? []).filter((review) => review.business === key).map((r) => r.rating),
    );
    assert.ok(ratings.size >= 4, key);
  }
  assert.ok((v5.reviews ?? []).filter((review) => review.reply).length >= 3);
  // "Sve fotografije": three galleries of six or more; "Prikaži sve": two with every amenity.
  const full = (v5.gallery ?? []).filter(
    ([key, photos]) => (base(key)?.gallery ?? []).length + photos.length >= 6,
  );
  assert.ok(full.length >= 3);
  assert.ok(
    (v5.amenities ?? []).filter(([, ids]) => ids.length === businessAmenities.length).length >= 2,
  );
  // The restaurant's menu has more than five dishes and, with these, more than three suppliers.
  assert.ok(world.menu.items.length > 5);
  const suppliers = (v5.meat ?? []).find(([key]) => key === world.menu.business)?.[1] ?? [];
  assert.ok(world.menu.meat.length + suppliers.length > 3);
  // Accommodation and vehicle rental: two or three units each and a request in every state,
  // with one stay that is over and one going on today.
  for (const [units, bookings, starts, ends] of [
    [
      v5.stays?.units.length ?? 0,
      v5.stays?.bookings ?? [],
      (booking: { from: number | [number, number] }) => Number(booking.from),
      (booking: { to: number | [number, number] }) => Number(booking.to),
    ],
    [
      v5.rentals?.vehicles.length ?? 0,
      v5.rentals?.bookings ?? [],
      (booking: { from: number | [number, number] }) => (booking.from as [number, number])[0],
      (booking: { to: number | [number, number] }) => (booking.to as [number, number])[0],
    ],
  ] as const) {
    assert.ok(units >= 2 && units <= 3);
    const states = new Set(bookings.map((booking) => requestState(booking.steps).state));
    for (const state of ["requested", "confirmed", "declined", "cancelled"])
      assert.ok(states.has(state), state);
    const confirmed = bookings.filter(
      (booking) => booking.guest && requestState(booking.steps).state === "confirmed",
    );
    assert.ok(confirmed.some((booking) => ends(booking) < 0));
    assert.ok(confirmed.some((booking) => starts(booking) <= 0 && ends(booking) > 0));
    assert.ok(confirmed.some((booking) => starts(booking) > 0));
    assert.ok(bookings.some((booking) => booking.steps[0] === "block"));
    // Requests are spread over the trial's guests.
    assert.ok(new Set(bookings.map((booking) => booking.guest).filter(Boolean)).size >= 3);
  }
  // Appointments in every state, base and supplement together.
  const appointmentStates = new Set(
    [...world.bookings, ...(v5.bookings ?? [])].map(
      (booking: { steps: Array<[string, string]> }) => booking.steps.at(-1)?.[1],
    ),
  );
  for (const state of ["requested", "confirmed", "declined", "cancelled", "completed"])
    assert.ok(appointmentStates.has(state), state);
  // "Moje djelatnosti": an owner on the Business membership with five or more businesses.
  const owners = [...world.businesses, ...(v5.businesses ?? [])].reduce(
    (count: Map<string, number>, business: Invented) =>
      count.set(business.owner, (count.get(business.owner) ?? 0) + 1),
    new Map<string, number>(),
  );
  assert.ok(
    [...owners].some(([key, count]) => count >= 5 && world.accounts[key]?.package === "business"),
  );
  // A verification request for the administration's Zahtjevi, under the help centre's own kind.
  const verification = (v5.supportRequests ?? []).filter(
    (request) => request.topic === verificationTicket,
  );
  assert.equal(verification.length, 1);
  assert.equal(verification[0]?.subject, "help");
  assert.match(read("scripts/proba-seed.mjs"), /\$\{request\.topic \?\? "ostalo"\}--/);
  // "Dopuna profila": the new member has nothing filled in.
  const fresh = Object.keys(v5.accounts ?? {});
  assert.ok(fresh.length >= 1);
  for (const key of fresh) assert.ok(!(v5.skills ?? []).some(([account]) => account === key), key);
});

test("days of a stay are counted from the day of seeding, Sundays included", () => {
  // Saturday 12 December 2026, late morning in Sarajevo.
  const now = new Date("2026-12-12T10:00:00Z");
  assert.equal(seed.probaDate(0, now), "2026-12-12");
  assert.equal(seed.probaDate(1, now), "2026-12-13");
  assert.equal(seed.probaDate(-6, now), "2026-12-06");
  // An appointment moves off a Sunday; a stay does not.
  assert.equal(seed.probaDay(1, now), "2026-12-14");
  assert.equal(seed.probaDay(-6, now), "2026-12-05");
  // The day is the one on Sarajevo's clock, not the server's.
  assert.equal(seed.probaDate(0, new Date("2026-12-12T23:30:00Z")), "2026-12-13");
});

test("the image carries every file the seed reads", () => {
  const dockerfile = read("Dockerfile");
  const imported = read("scripts/proba-seed.mjs").match(/from "\.\/proba-[a-z-]+\.mjs"/g) ?? [];
  assert.ok(imported.length >= 3);
  for (const line of imported) {
    const name = line.slice('from "./'.length, -1);
    assert.ok(dockerfile.includes(`/app/scripts/${name} `), name);
  }
  assert.match(dockerfile, /\/app\/db\/proba \.\/db\/proba/);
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
  // A width condition only narrows a rule; every rule inside it still asks for the mark.
  const rules = css.replace(/@media[^{]+\{/g, "");
  assert.doesNotMatch(rules, /@/);
  const selectors = rules.match(/[^{}]+(?=\{)/g) ?? [];
  assert.ok(selectors.length >= 4);
  for (const selector of selectors)
    for (const part of selector.split(",")) assert.match(part.trim(), /^html\[data-proba\] /, part);
  // Sizes of the label and its place by the logo only: nothing of the page under it is covered.
  assert.doesNotMatch(css, /position:\s*(absolute|fixed)/);
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /probaMode\(\)\s*\?/);
  assert.match(layout, /t\("Proba"\)/);
});
