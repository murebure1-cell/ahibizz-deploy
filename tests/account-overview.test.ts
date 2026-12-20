import assert from "node:assert/strict";
import test from "node:test";
import { readOverview } from "../src/lib/account-overview";
import { accountDate, bosnianDateTime } from "../src/lib/display-date";

test("Bosnian dates are padded, zoned and safe for unavailable values", () => {
  assert.equal(accountDate("2026-11-18T23:30:00.000Z"), "19. 11. 2026.");
  assert.equal(accountDate("2027-05-31T22:30:00.000Z"), "01. 06. 2027.");
  assert.equal(accountDate("invalid"), "—");
  assert.equal(bosnianDateTime("2026-11-18T23:30:00Z"), "19. 11. 2026. 00:30");
  assert.equal(bosnianDateTime("invalid"), "—");
  assert.equal(accountDate("2026-11-18T23:30:00Z", "America/New_York"), "18. 11. 2026.");
});

test("private account reads reject foreign and malformed account facts", () => {
  const facts = {
    accountId: "member-1",
    joinedAt: "2026-11-18T23:30:00.000Z",
    businesses: 1,
    businessList: [
      { id: "00000000-0000-4000-8000-000000000001", title: "Pekara", status: "published" },
    ],
    package: "basic",
    businessLimit: 1,
    promotedBusinesses: 1,
    unreadThreads: 0,
  };
  assert.deepEqual(readOverview({ overview: facts }, "member-1"), facts);
  const administrator = { ...facts, package: null, businessLimit: null };
  assert.deepEqual(readOverview({ overview: administrator }, "member-1"), administrator);
  // The founder shows Business and keeps no limit.
  const founder = { ...facts, package: "business", businessLimit: null };
  assert.deepEqual(readOverview({ overview: founder }, "member-1"), founder);
  // The profile the app draws, and the owner's numbers; an older reply has none of them.
  const drawn = {
    ...facts,
    founder: false,
    administration: false,
    reviewsWritten: 12,
    pendingRequests: 3,
    businessRating: { count: 105, sum: 504 },
  };
  assert.deepEqual(readOverview({ overview: drawn }, "member-1"), drawn);
  assert.deepEqual(
    readOverview({ overview: { ...founder, founder: true, administration: false } }, "member-1")
      .founder,
    true,
  );
  assert.equal(
    readOverview({ overview: { ...drawn, businessRating: { count: 0, sum: 0 } } }, "member-1")
      .businessRating?.count,
    0,
  );
  for (const wrong of [
    { founder: "yes" },
    { administration: 1 },
    { reviewsWritten: -1 },
    { pendingRequests: 1.5 },
    { businessRating: { count: 2, sum: 11 } },
    { businessRating: { count: 2, sum: 1 } },
    { businessRating: 4.8 },
    // Enterprise is an offer by agreement: no account answers as one, whatever its limit.
    { package: "enterprise", businessLimit: null },
    { package: "enterprise", businessLimit: 10 },
  ])
    assert.throws(() => readOverview({ overview: { ...drawn, ...wrong } }, "member-1"));
  // The credit balance beside "Sponzorisano": a whole number, or the founder's "unlimited".
  for (const credits of [0, 550, -20, "unlimited"])
    assert.equal(readOverview({ overview: { ...facts, credits } }, "member-1").credits, credits);
  for (const credits of ["550", 1.5, null])
    assert.throws(() => readOverview({ overview: { ...facts, credits } }, "member-1"));
  for (const wrong of [
    { package: "basic", businessLimit: 3 },
    { package: "premium", businessLimit: 1 },
    { package: null, businessLimit: 1 },
    { package: "startup", businessLimit: null },
    { businessList: null },
    { businessList: [{ id: "not-a-uuid", title: "Pekara", status: "published" }] },
    { businessList: [{ ...facts.businessList[0], status: "archived" }] },
    { businessList: [{ ...facts.businessList[0], ownerId: "member-2" }] },
    { businessList: [{ ...facts.businessList[0], title: "" }] },
    { businesses: 0 },
    { businesses: 9, businessList: Array.from({ length: 6 }, () => facts.businessList[0]) },
  ])
    assert.throws(() => readOverview({ overview: { ...facts, ...wrong } }, "member-1"));
  assert.throws(() => readOverview({ overview: facts }, "member-2"));
  assert.throws(() => readOverview({ overview: { ...facts, businesses: null } }, "member-1"));
});

test("the overview carries the reminder of an incomplete business and the free term, and nothing odd", () => {
  const facts = {
    accountId: "member-1",
    joinedAt: "2026-11-18T23:30:00.000Z",
    businesses: 1,
    businessList: [
      {
        id: "00000000-0000-4000-8000-000000000001",
        title: "Pekara",
        status: "published",
        gaps: 3,
      },
    ],
    package: "basic",
    businessLimit: 1,
    promotedBusinesses: 0,
    unreadThreads: 0,
    freeUntil: "2027-12-05T10:00:00.000Z",
  };
  assert.deepEqual(readOverview({ overview: facts }, "member-1"), facts);
  assert.deepEqual(
    readOverview({ overview: { ...facts, freeUntil: null } }, "member-1").freeUntil,
    null,
  );
  for (const wrong of [
    { freeUntil: "sutra" },
    { freeUntil: 12 },
    { businessList: [{ ...facts.businessList[0], gaps: 0 }] },
    { businessList: [{ ...facts.businessList[0], gaps: "3" }] },
    { businessList: [{ ...facts.businessList[0], gaps: 1.5 }] },
  ])
    assert.throws(() => readOverview({ overview: { ...facts, ...wrong } }, "member-1"));
});
