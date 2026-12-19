import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readAccountChoices } from "../src/lib/account-choices";
import { readChoiceChange } from "../src/server/account-choices";
import { readExportParts } from "../src/server/account-export";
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
    addressAs: "sestra" as const,
  };
  assert.deepEqual(readAccountChoices({ ...all, extra: 1 }), all);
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
    addressAs: null,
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
