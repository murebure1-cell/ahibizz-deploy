import assert from "node:assert/strict";
import test from "node:test";
import { bosnian } from "../src/lib/i18n/translate";
import {
  type OwnBusinesses,
  ownBusinessState,
  readOwnBusinesses,
  reelsLeftLine,
} from "../src/lib/own-businesses";
import { type ReelAllowance, reelAllowanceSpentText } from "../src/lib/reel-allowance";

const reels: ReelAllowance = {
  package: "startup",
  period: "week",
  limit: 3,
  used: 1,
  week: ["past", "today", "next", "next", "next", "next", "next"],
};
const own: OwnBusinesses = {
  published: 3,
  drafts: 1,
  archived: 0,
  offers: 1,
  reviews: { count: 2, sum: 8 },
  reels,
};

test("the numbers beside the member's businesses are read strictly or not at all", () => {
  assert.deepEqual(readOwnBusinesses(own), own);
  for (const broken of [
    undefined,
    null,
    [],
    {},
    { ...own, published: -1 },
    { ...own, drafts: "1" },
    { ...own, archived: 1.5 },
    { ...own, offers: undefined },
    { ...own, reviews: { count: 2 } },
    { ...own, reels: { ...reels, week: [] } },
    { ...own, reels: null },
  ])
    assert.equal(readOwnBusinesses(broken), null);
});

test("how many reels are left is said in the member's own numbers", () => {
  const left = (change: Partial<ReelAllowance>) => reelsLeftLine(bosnian, { ...reels, ...change });
  assert.equal(left({}), "Ostala su ti 2 ove sedmice");
  assert.equal(left({ used: 2 }), "Ostao ti je 1 ove sedmice");
  assert.equal(left({ limit: 7 }), "Ostalo ti je 6 ove sedmice");
  assert.equal(left({ period: "day", limit: 1, used: 0 }), "Danas možeš objaviti 1 reel");
  // Spent, and an account without a limit: the sentences the reels screens use.
  assert.equal(left({ used: 3 }), reelAllowanceSpentText("week"));
  assert.equal(left({ period: "day", limit: 1, used: 1 }), reelAllowanceSpentText("day"));
  assert.equal(left({ limit: null }), "Reelove objavljuješ bez ograničenja.");
});

test("a business says where it stands, and only what waits or is stopped has a tone", () => {
  const says = (business: Partial<Parameters<typeof ownBusinessState>[0]>) =>
    ownBusinessState({ status: "published", ...business } as Parameters<
      typeof ownBusinessState
    >[0]);
  assert.deepEqual(says({}), { text: "Objavljena" });
  const waiting = { text: "Izmjene čekaju pregled", tone: "warn" };
  assert.deepEqual(says({ editorialRevision: {} }), waiting);
  assert.deepEqual(says({ pendingMedia: true }), waiting);
  assert.deepEqual(says({ status: "pending" }), { text: "Na pregledu", tone: "warn" });
  assert.deepEqual(says({ status: "draft" }), { text: "Nacrt" });
  assert.deepEqual(says({ status: "archived" }), { text: "Arhivirana" });
  // A suspension keeps the business in the drafts; its word wins over the draft's.
  assert.deepEqual(says({ status: "draft", suspended: true }), {
    text: "Suspendovana",
    tone: "danger",
  });
});
