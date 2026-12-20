import assert from "node:assert/strict";
import test from "node:test";
import { type BadgeCounts, badgesFrom, topRated } from "../src/lib/badges";
import { createAccountBadgesHandler } from "../src/server/account-badges-http";
import type { AuthService } from "../src/server/auth/service";

const baseURL = "https://fixture.invalid";
const fresh: BadgeCounts = {
  rank: 1500,
  joinedAt: "2026-11-14T10:00:00.000Z",
  profileComplete: false,
  reviews: 0,
  reviewedCategories: 0,
  saves: 0,
  visits: 0,
};

test("a badge is earned by what was done, and counted ones show how far along", () => {
  const now = new Date("2026-11-28T10:00:00.000Z");
  assert.deepEqual(
    badgesFrom(fresh, now).filter((badge) => badge.earned),
    [],
  );
  const some = badgesFrom(
    {
      ...fresh,
      rank: 1000,
      profileComplete: true,
      reviews: 7,
      reviewedCategories: 9,
      saves: 50,
      visits: 20,
    },
    now,
  );
  assert.deepEqual(
    some.map((badge) => [badge.id, badge.earned, badge.progress ?? null, badge.goal ?? null]),
    [
      ["early", true, null, null],
      ["profile", true, null, null],
      ["reviewer", true, 7, 10],
      ["guide", true, 5, 5],
      ["favourite", true, 50, 50],
      ["year", false, 14, 365],
      ["punctual", true, 20, 20],
    ],
  );
  const later = badgesFrom({ ...fresh, rank: 0 }, new Date("2027-11-14T10:00:00.000Z"));
  assert.deepEqual(
    later.find((badge) => badge.id === "year"),
    { id: "year", earned: true, progress: 365, goal: 365, earnedAt: "2027-11-14T10:00:00.000Z" },
  );
  const leap = { ...fresh, joinedAt: "2027-03-01T10:00:00.000Z" };
  const almost = badgesFrom(leap, new Date("2028-02-29T10:00:00.000Z")).find(
    (b) => b.id === "year",
  );
  assert.deepEqual([almost?.earned, almost?.progress], [false, 364]);
  const early = badgesFrom(fresh, new Date("2026-11-01T10:00:00.000Z")).find(
    (b) => b.id === "year",
  );
  assert.equal(early?.progress, 0);
  assert.equal(later.find((badge) => badge.id === "early")?.earned, false);
  // "Top ocjena" is no longer a member badge (9b): the business's "Top recenzije" measures it.
  assert.equal(
    later.some((badge) => (badge.id as string) === "top"),
    false,
  );
});

test("Recenzent has levels: bronze at 3, silver at 10, gold at 25, and the goal is the next one", () => {
  const reviewer = (reviews: number) => {
    const badge = badgesFrom({ ...fresh, reviews }).find((item) => item.id === "reviewer");
    return [badge?.earned, badge?.level ?? null, badge?.progress, badge?.goal];
  };
  assert.deepEqual(reviewer(0), [false, null, 0, 3]);
  assert.deepEqual(reviewer(2), [false, null, 2, 3]);
  assert.deepEqual(reviewer(3), [true, "bronze", 3, 10]);
  assert.deepEqual(reviewer(4), [true, "bronze", 4, 10]);
  assert.deepEqual(reviewer(10), [true, "silver", 10, 25]);
  assert.deepEqual(reviewer(24), [true, "silver", 24, 25]);
  assert.deepEqual(reviewer(25), [true, "gold", 25, 25]);
  assert.deepEqual(reviewer(90), [true, "gold", 25, 25]);
});

test("the badges are read for the signed-in account only, and nothing sets them", async () => {
  const asked: string[] = [];
  const api = {
    getSession: async () => ({
      user: { id: "u1" },
      session: { id: "s1", userId: "u1", token: "secret" },
    }),
  };
  const http = createAccountBadgesHandler({
    auth: () => ({ api }) as unknown as AuthService,
    baseURL: () => baseURL,
    counts: () => async (userId) => {
      asked.push(userId);
      return { ...fresh, rank: 3 };
    },
  });
  const call = (method: string, account = "u1") =>
    http(
      new Request(`${baseURL}/api/account/badges`, {
        method,
        headers: {
          Cookie: "session=fixture",
          "X-AhiBizz-Account-ID": account,
          Origin: baseURL,
          ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
        },
        ...(method === "POST" ? { body: "{}" } : {}),
      }),
    );
  const response = await call("GET");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const body = (await response.json()) as { badges: { id: string; earned: boolean }[] };
  assert.equal(body.badges.length, 7);
  assert.equal(body.badges[0]?.id, "early");
  assert.equal(body.badges[0]?.earned, true);
  assert.deepEqual(asked, ["u1"]);
  assert.equal((await call("POST")).status, 405);
  assert.equal((await call("GET", "u2")).status, 401);
  assert.deepEqual(asked, ["u1"]);
});

test("a business card shows Top ocjena by the server's rule: 4.7 or more over 20 reviews", () => {
  assert.equal(topRated(undefined), false);
  assert.equal(topRated({ count: 19, sum: 95 }), false);
  assert.equal(topRated({ count: 20, sum: 94 }), true);
  assert.equal(topRated({ count: 20, sum: 93 }), false);
  assert.equal(topRated({ count: 30, sum: 141 }), true);
});
