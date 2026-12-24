import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readAccountChoices } from "../src/lib/account-choices";
import { readChoiceChange } from "../src/server/account-choices";
import { createAccountExportService, readExportParts } from "../src/server/account-export";
import { sisterBenefitsOn } from "../src/server/sister-benefits";

test("a choice change takes only known keys with true or false", () => {
  assert.deepEqual(readChoiceChange({ showCity: false }), { showCity: false });
  assert.deepEqual(readChoiceChange({ pushMessages: true, pushReels: false }), {
    pushMessages: true,
    pushReels: false,
  });
  assert.deepEqual(readChoiceChange({ sistersBenefits: true }), { sistersBenefits: true });
  assert.deepEqual(readChoiceChange({ addressAs: "sestra" }), { addressAs: "sestra" });
  assert.deepEqual(readChoiceChange({ addressAs: "brat", pushReels: false }), {
    addressAs: "brat",
    pushReels: false,
  });
  assert.deepEqual(readChoiceChange({ addressAs: null }), { addressAs: null });
  assert.deepEqual(readChoiceChange({ emailMessages: false, emailReviews: true }), {
    emailMessages: false,
    emailReviews: true,
  });
  for (const bad of [
    null,
    [],
    {},
    { showCity: "no" },
    { email: true },
    { showCity: 1 },
    { sistersBenefits: "da" },
    { sistersBenefits: 1 },
    { sistersBenefits: null },
    { messagePolicy: "nobody" },
    { emailMessages: "off" },
    { emailSecurity: false },
    { addressAs: "brother" },
    { addressAs: true },
    { addressAs: "" },
  ])
    assert.throws(() => readChoiceChange(bad), { status: 400, code: "INVALID_REQUEST" });
});

test("choices from the server must all be true or false", () => {
  const all = {
    showCity: true,
    showFriendCount: false,
    pushMessages: true,
    pushBookings: true,
    pushReels: false,
    pushConnections: true,
    pushOffers: true,
    sistersBenefits: true,
    emailMessages: false,
    emailReviews: true,
    pushNews: false,
    pushAccount: true,
    pushServices: false,
    pushSaved: true,
    pushWeek: false,
    showReviews: false,
    showReels: true,
    showBadges: false,
    addressAs: "sestra" as const,
    seeking: ["services", "job"] as ("services" | "job" | "business")[],
  };
  assert.deepEqual(readAccountChoices({ ...all, extra: 1 }), all);
  // A server from before migrations 0120 and 0139 sends none of the later choices: all are on.
  const { pushNews, pushAccount, pushServices, pushSaved, pushWeek, ...rest } = all;
  const { showReviews, showReels, showBadges, ...older } = rest;
  assert.deepEqual(readAccountChoices(older), {
    ...all,
    pushNews: true,
    pushAccount: true,
    pushServices: true,
    pushSaved: true,
    pushWeek: true,
    showReviews: true,
    showReels: true,
    showBadges: true,
  });
  assert.throws(() => readAccountChoices({ ...all, showBadges: "no" }));
  assert.throws(() => readAccountChoices({ ...all, pushAccount: null }));
  // An older server sends no addressAs: not chosen yet.
  const { addressAs: ___, ...noAddress } = all;
  assert.deepEqual(readAccountChoices(noAddress), { ...all, addressAs: null });
  assert.throws(() => readAccountChoices({ ...all, addressAs: "brother" }));
  assert.throws(() => readAccountChoices({ ...all, emailReviews: undefined }));
  assert.deepEqual(readAccountChoices({ ...all, sistersBenefits: false }), {
    ...all,
    sistersBenefits: false,
  });
  assert.throws(() => readAccountChoices({ ...all, pushReels: null }));
  const { pushConnections: __, ...withoutFriends } = all;
  assert.throws(() => readAccountChoices(withoutFriends));
  assert.throws(() => readAccountChoices({ ...all, sistersBenefits: "true" }));
  const { sistersBenefits: _, ...before } = all;
  assert.throws(() => readAccountChoices(before));
  // A server from before 0126 sends no seeking: not answered yet.
  const { seeking: ____, ...noSeeking } = all;
  assert.deepEqual(readAccountChoices(noSeeking), { ...all, seeking: [] });
  assert.throws(() => readAccountChoices({ ...all, seeking: ["shop"] }));
  assert.throws(() => readAccountChoices({ ...all, seeking: "job" }));
});

test("what the person is here for: up to three known values, none twice", () => {
  assert.deepEqual(readChoiceChange({ seeking: ["job", "services"] }), {
    seeking: ["job", "services"],
  });
  assert.deepEqual(readChoiceChange({ seeking: [] }), { seeking: [] });
  assert.deepEqual(readChoiceChange({ seeking: ["business"], pushNews: false }), {
    seeking: ["business"],
    pushNews: false,
  });
  for (const bad of [
    { seeking: null },
    { seeking: "job" },
    { seeking: ["job", "job"] },
    { seeking: ["shop"] },
    { seeking: [1] },
    { seeking: { job: true } },
  ])
    assert.throws(() => readChoiceChange(bad), { status: 400, code: "INVALID_REQUEST" });
  const migration = readFileSync(
    new URL("../db/migrations/0126_account_seeking.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /ADD COLUMN seeking text\[\] NOT NULL DEFAULT '\{\}'/);
  assert.match(migration, /ARRAY\['services','job','business'\]/);
});

test("push for friend requests is a choice of its own and on until a person turns it off", () => {
  assert.deepEqual(readChoiceChange({ pushConnections: false }), { pushConnections: false });
  const migration = readFileSync(
    new URL("../db/migrations/0082_connection_notifications.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /ADD COLUMN push_connections boolean NOT NULL DEFAULT true/);
  // Both kinds of device ask the same choice.
  assert.equal(
    migration.split("(NEW.kind='connection' AND NOT ap.push_connections)").length - 1,
    2,
  );
});

test("the five choices of 0120 are on until turned off, and business push asks for one", () => {
  const change = {
    pushNews: false,
    pushAccount: false,
    showReviews: false,
    showReels: false,
    showBadges: false,
  };
  assert.deepEqual(readChoiceChange(change), change);
  assert.throws(() => readChoiceChange({ showBadges: "ne" }), { status: 400 });
  const migration = readFileSync(
    new URL("../db/migrations/0120_account_choices_verification.sql", import.meta.url),
    "utf8",
  );
  for (const column of ["push_news", "push_account", "show_reviews", "show_reels", "show_badges"])
    assert.match(migration, new RegExp(`ADD COLUMN ${column} boolean NOT NULL DEFAULT true`));
  // Both kinds of device ask the new choice, and every earlier choice stays.
  for (const rule of [
    "(NEW.kind='business' AND NOT ap.push_account)",
    "(NEW.kind='review' AND NOT ap.push_messages)",
    "(NEW.kind='offer' AND NOT ap.push_offers)",
    "(NEW.kind IN ('connection','job','partnership','badge') AND NOT ap.push_connections)",
    "(NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)",
    "(NEW.kind='reel' AND NOT ap.push_reels)",
  ])
    assert.equal(migration.split(rule).length - 1, 2, rule);
  // Nothing sends news: the choice is only kept.
  assert.doesNotMatch(migration, /NOT ap\.push_news/);
});

test("push for new offers is a choice of its own and on until a person turns it off", () => {
  assert.deepEqual(readChoiceChange({ pushOffers: false }), { pushOffers: false });
  const migration = readFileSync(
    new URL("../db/migrations/0103_offer_notifications.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /ADD COLUMN push_offers boolean NOT NULL DEFAULT true/);
  // Both kinds of device ask the same choice, and the earlier choices stay.
  assert.equal(migration.split("(NEW.kind='offer' AND NOT ap.push_offers)").length - 1, 2);
  assert.equal(
    migration.split("(NEW.kind='connection' AND NOT ap.push_connections)").length - 1,
    2,
  );
});

test("the options for sisters read as off for a guest, a refusal and a failure", async () => {
  const choices = {
    showCity: true,
    showFriendCount: true,
    pushMessages: true,
    pushBookings: true,
    pushReels: true,
    pushConnections: true,
    pushOffers: true,
    emailMessages: true,
    emailReviews: true,
    pushNews: true,
    pushAccount: true,
    pushServices: true,
    pushSaved: true,
    pushWeek: true,
    showReviews: true,
    showReels: true,
    showBadges: true,
    addressAs: null,
    seeking: [],
  };
  const signedIn = new Headers({ cookie: "fixture=1" });
  let reads = 0;
  const on = async () => {
    reads += 1;
    return { ...choices, sistersBenefits: true };
  };
  assert.equal(await sisterBenefitsOn(signedIn, on), true);
  assert.equal(
    await sisterBenefitsOn(signedIn, async () => ({ ...choices, sistersBenefits: false })),
    false,
  );
  // A visitor without a cookie is not looked up at all.
  assert.equal(await sisterBenefitsOn(new Headers(), on), false);
  assert.equal(reads, 1);
  assert.equal(
    await sisterBenefitsOn(signedIn, async () => {
      throw new Error("AUTHENTICATION_REQUIRED");
    }),
    false,
  );
  // No database or sign-in service configured.
  assert.equal(await sisterBenefitsOn(signedIn, null), false);
});

test("the export takes each known part once", () => {
  assert.deepEqual(readExportParts("profil,poruke"), ["profile", "messages"]);
  assert.deepEqual(readExportParts("reels"), ["reels"]);
  for (const bad of [null, "", "profil,profil", "lozinke", "profil,"])
    assert.throws(() => readExportParts(bad), { status: 400, code: "INVALID_EXPORT_PARTS" });
});

test("five archives an hour: the sixth reads nothing and says when to come back", async () => {
  let count = 0,
    archives = 0;
  const key: unknown[] = [];
  const service = createAccountExportService(
    {
      api: {
        getSession: async () => ({ session: { id: "s", userId: "u1" }, user: { id: "u1" } }),
      },
    } as never,
    {
      query: async (_: string, values: unknown[]) => {
        key.push(values[0]);
        return { rows: [{ count: ++count, startedMs: Date.now() - 600_000 }] };
      },
      connect: async () => {
        archives++;
        throw new Error("a database that fails half way");
      },
    } as never,
  );
  for (let n = 0; n < 5; n++)
    await assert.rejects(service.export(new Headers(), ["profile"]), { status: 503 });
  // The five failed, and still they count.
  await assert.rejects(service.export(new Headers(), ["profile"]), (error) => {
    const { status, code, retryAfter } = error as {
      status: number;
      code: string;
      retryAfter: number;
    };
    assert.deepEqual([status, code], [429, "TOO_MANY_REQUESTS"]);
    assert.ok(retryAfter > 2900 && retryAfter <= 3000, String(retryAfter));
    return true;
  });
  assert.equal(archives, 5);
  assert.deepEqual(new Set(key), new Set(["account-export:u1"]));
});

test("brat or sestra is only wording: a nullable column with two values that turns on nothing", () => {
  const migration = readFileSync(
    new URL("../db/migrations/0111_address_as.sql", import.meta.url),
    "utf8",
  );
  assert.match(
    migration,
    /ADD COLUMN address_as text CHECK \(address_as IN \('brat','sestra'\)\);/,
  );
  assert.doesNotMatch(migration, /sisters_benefits|NOT NULL|DEFAULT/);
});
