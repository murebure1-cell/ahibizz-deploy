import assert from "node:assert/strict";
import test from "node:test";
import {
  billingDay,
  membershipTexts,
  ownMembership,
  paidMonth,
} from "../src/components/billing/own-membership";
import { bosnian } from "../src/lib/i18n/translate";
import { translator } from "../src/lib/i18n/translate-catalog";
import {
  type PackageId,
  packageBusinessLimit,
  packageFreeMonths,
  packageReels,
} from "../src/lib/packages";
import type { MembershipState } from "../src/server/billing/standing";

test("the three cards say the limits, the reels and the free months of packages.ts", () => {
  const numbers = (id: PackageId) =>
    [...membershipTexts[id].matchAll(/\d+/g)].map(([number]) => Number(number));
  assert.equal(packageBusinessLimit("basic"), 1);
  assert.match(membershipTexts.basic, /^Jedna djelatnost,/);
  assert.deepEqual(numbers("basic"), [packageFreeMonths("basic")]);
  assert.deepEqual(numbers("startup"), [
    packageBusinessLimit("startup"),
    packageReels("startup").count,
  ]);
  assert.equal(packageReels("startup").per, "week");
  assert.deepEqual(numbers("business"), [packageBusinessLimit("business")]);
  assert.deepEqual(packageReels("business"), { count: 1, per: "day" });
});

const until = "2027-01-20T09:00:00.000Z";
const paid: MembershipState = {
  package: "startup",
  standing: "paid",
  freeUntil: null,
  paidThrough: until,
  nextChargeAt: until,
  nextPackage: null,
  nextPackageAt: null,
  cancelAtPeriodEnd: false,
  paymentProblem: false,
  canCancel: true,
  canChange: true,
  card: { network: "visa", last4: "4242" },
  usage: { businesses: { used: 2, limit: 3 }, reels: { used: 1, limit: 3, per: "week" } },
  canBuy: [],
};
const says = (change: Partial<MembershipState>) =>
  ownMembership({ ...paid, ...change }, bosnian, "bs");
const unsubscribed = { paidThrough: null, nextChargeAt: null, canCancel: false, canChange: false };

test("the member's own card has words for every way a membership can stand", () => {
  assert.deepEqual(says({}), { line: "Tvoja članarina, do 20. 1. 2027.", tone: "accent" });
  // Paid, with no date from Dodo yet.
  assert.equal(says({ paidThrough: null, nextChargeAt: null }).line, "Tvoja članarina");
  assert.deepEqual(says({ cancelAtPeriodEnd: true, nextChargeAt: null, canCancel: false }), {
    line: "Otkazano, važi do 20. 1. 2027.",
    tone: "warn",
  });
  assert.equal(says({ cancelAtPeriodEnd: true, paidThrough: null }).line, "Otkazano");
  // On hold or past due: the date it was paid until is not said, and a new card is asked for.
  assert.deepEqual(says({ paymentProblem: true, nextChargeAt: null, canChange: false }), {
    line: "Plaćanje nije prošlo",
    tone: "danger",
    help: "Provjeri podatke ili pokušaj drugom karticom. Ako se ponovi, piši podršci.",
    pay: "/naplata/placanje?kartica=1",
  });

  const free = { ...unsubscribed, package: "basic", standing: "free", freeUntil: until } as const;
  assert.deepEqual(says(free), {
    line: "Tvoja članarina, besplatno do 20. 1. 2027.",
    tone: "accent",
    pay: undefined,
  });
  // The last 30 free days: Basic can be ordered.
  assert.equal(
    says({ ...free, canBuy: ["basic", "startup"] }).pay,
    "/naplata/placanje?paket=basic",
  );
  assert.deepEqual(says({ ...free, standing: "lapsed", canBuy: ["basic"] }), {
    line: "Besplatna godina je istekla.",
    tone: "danger",
    help: "Plati Basic da dodaješ djelatnosti, sobe i vozila. Ništa nije obrisano.",
    pay: "/naplata/placanje?paket=basic",
  });
  // Given by the administration, or Basic without a free term: no date is promised.
  for (const change of [{ standing: "manual", freeUntil: until }, { standing: "free" }] as const)
    assert.deepEqual(says({ ...unsubscribed, ...change }), {
      line: "Tvoja članarina",
      tone: "accent",
    });
});

test("a payment is named by its month and dated as drawn, in the reader's language", () => {
  // Already the next month in Sarajevo.
  const at = "2026-11-30T23:30:00Z";
  assert.equal(paidMonth("Startup", at, bosnian, "bs"), "Startup, decembar");
  assert.equal(paidMonth("Startup", at, translator("en"), "en"), "Startup, December");
  assert.equal(paidMonth("Startup", at, translator("de"), "de"), "Startup, Dezember");
  assert.equal(paidMonth("Startup", at, translator("tr"), "tr"), "Startup, Aralık");
  assert.match(paidMonth("Startup", at, translator("ar"), "ar"), /^Startup، \p{Script=Arabic}+$/u);
  assert.equal(billingDay(until, "bs"), "20. 1. 2027.");
  assert.equal(billingDay(until, "en"), "20 Jan 2027");
});
