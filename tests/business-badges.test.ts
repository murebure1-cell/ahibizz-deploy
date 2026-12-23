import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { activityLabel, activityTarget } from "../src/lib/activity";
import {
  type BusinessFigures,
  builtBusinessBadges,
  businessBadgeIds,
  businessBadgeLevel,
  businessBadgePercent,
  businessBadgeValue,
  nextBusinessBadgeLevel,
  noBusinessFigures,
} from "../src/lib/badges";
import { AccountAccessError } from "../src/server/auth/accounts";
import { runBadgesDaily } from "../src/server/badges/daily";
import { BadgesError, type BadgesService } from "../src/server/badges/service";
import { createBadgesAdminHandler, createBadgesHandler } from "../src/server/badges-http";

const business = "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10";
const with_ = (figures: Partial<BusinessFigures>) => ({ ...noBusinessFigures, ...figures });

test("a connection that cannot be rolled back is closed, not given back to the pool", async () => {
  const released: unknown[] = [];
  for (const broken of [["INSERT"], ["INSERT", "ROLLBACK"]]) {
    const client = {
      query: async (query: string | { text: string }) => {
        const text = typeof query === "string" ? query : query.text;
        if (broken.some((word) => text.startsWith(word))) throw new Error(`no answer: ${text}`);
        return { rows: [], rowCount: 1 };
      },
      release: (discard: unknown) => released.push(discard),
    };
    await assert.rejects(
      runBadgesDaily({ connect: async () => client } as never, new Date("2026-12-23T11:00:00Z")),
      /no answer: INSERT/,
    );
  }
  assert.deepEqual(released, [false, true]);
});

test("Top recenzije: 4.5 over 10, 4.7 over 40, 4.8 over 100, decided in whole numbers", () => {
  const level = (reviewSum: number, reviewCount: number) =>
    businessBadgeLevel("top_reviews", with_({ reviewSum, reviewCount }));
  assert.equal(level(0, 0), null);
  assert.equal(level(45, 9), null);
  assert.equal(level(44, 10), null);
  assert.equal(level(45, 10), "bronze");
  assert.equal(level(195, 39), "bronze");
  assert.equal(level(187, 40), "bronze");
  assert.equal(level(188, 40), "silver");
  assert.equal(level(495, 99), "silver");
  assert.equal(level(479, 100), "silver");
  assert.equal(level(480, 100), "gold");
  // Many reviews with a low average earn nothing.
  assert.equal(level(440, 100), null);
  assert.deepEqual(businessBadgeValue("top_reviews", with_({ reviewSum: 588, reviewCount: 120 })), {
    average: 4.9,
    count: 120,
  });
  assert.deepEqual(businessBadgeValue("top_reviews", noBusinessFigures), {
    average: null,
    count: 0,
  });
});

test("Brz odgovor: a median of 24 h, 4 h, 1 h, and never under ten inquiries", () => {
  const level = (medianMinutes: number | null, inquiries: number) =>
    businessBadgeLevel("fast_reply", with_({ medianMinutes, inquiries }));
  assert.equal(level(null, 0), null);
  assert.equal(level(5, 9), null);
  assert.equal(level(1441, 10), null);
  assert.equal(level(1440, 10), "bronze");
  assert.equal(level(241, 10), "bronze");
  assert.equal(level(240, 10), "silver");
  assert.equal(level(61, 10), "silver");
  assert.equal(level(60, 10), "gold");
  assert.deepEqual(businessBadgeValue("fast_reply", with_({ medianMinutes: 52, inquiries: 34 })), {
    medianMinutes: 52,
    inquiries: 34,
  });
});

test("the counted badges: 3/10/20 partners, 25/50/100 appointments, 50/200/500 saves", () => {
  const edges = {
    top_partnerships: ["partners", [3, 10, 20]],
    on_time: ["held", [25, 50, 100]],
    loved: ["saves", [50, 200, 500]],
  } as const;
  for (const [badge, [figure, [bronze, silver, gold]]] of Object.entries(edges) as [
    keyof typeof edges,
    (typeof edges)[keyof typeof edges],
  ][]) {
    const level = (count: number) => businessBadgeLevel(badge, with_({ [figure]: count }));
    assert.equal(level(bronze - 1), null);
    assert.equal(level(bronze), "bronze");
    assert.equal(level(silver - 1), "bronze");
    assert.equal(level(silver), "silver");
    assert.equal(level(gold - 1), "silver");
    assert.equal(level(gold), "gold");
    assert.deepEqual(businessBadgeValue(badge, with_({ [figure]: 11 })), { count: 11 });
  }
});

test("the way to a level is 0 to 99 percent, never 100 before the level is awarded", () => {
  // The contract's own examples.
  assert.equal(businessBadgePercent("top_partnerships", with_({ partners: 11 }), "gold"), 55);
  assert.equal(businessBadgePercent("on_time", with_({ held: 72 }), "gold"), 72);
  assert.equal(businessBadgePercent("loved", with_({ saves: 190 }), "gold"), 38);
  assert.equal(businessBadgePercent("loved", noBusinessFigures, "bronze"), 0);
  assert.equal(businessBadgePercent("loved", with_({ saves: 499 }), "gold"), 99);
  // Reached today but not yet awarded by the daily count: still 99.
  assert.equal(businessBadgePercent("loved", with_({ saves: 900 }), "gold"), 99);
  // Both halves of a rule are needed: the weaker one is the percent.
  const reviews = (reviewSum: number, reviewCount: number) =>
    businessBadgePercent("top_reviews", with_({ reviewSum, reviewCount }), "bronze");
  assert.equal(reviews(25, 5), 50);
  assert.equal(reviews(400, 100), 88);
  assert.equal(reviews(50, 10), 99);
  const reply = (medianMinutes: number | null, inquiries: number) =>
    businessBadgePercent("fast_reply", with_({ medianMinutes, inquiries }), "gold");
  assert.equal(reply(null, 0), 0);
  assert.equal(reply(30, 5), 50);
  assert.equal(reply(120, 40), 50);
  assert.equal(reply(60, 10), 99);
  for (const badge of businessBadgeIds)
    for (const level of ["bronze", "silver", "gold"] as const) {
      const percent = businessBadgePercent(
        badge,
        {
          reviewSum: 4999,
          reviewCount: 1000,
          medianMinutes: 1,
          inquiries: 500,
          partners: 99,
          held: 999,
          saves: 9999,
          visited: { month: "2026-11", visitors: 90, place: 1, top: 90 },
          visiting: { month: "2026-12", visitors: 90, place: 1, top: 90 },
        },
        level,
      );
      assert.ok(percent >= 0 && percent <= 99);
    }
});

test("every drawn badge is counted: all six, with nothing held back for later", () => {
  assert.deepEqual(businessBadgeIds, [
    "top_reviews",
    "fast_reply",
    "top_partnerships",
    "on_time",
    "loved",
    "most_visited",
  ]);
  assert.deepEqual(builtBusinessBadges, businessBadgeIds);
});

test("Najposjećenija: gold only, for the first of the last whole month in town and category", () => {
  const month = (place: number, visitors: number, top: number, name = "2026-11") => ({
    month: name,
    visitors,
    place,
    top,
  });
  const level = (visited: ReturnType<typeof month> | null) =>
    businessBadgeLevel("most_visited", with_({ visited }));
  assert.equal(level(null), null);
  assert.equal(level(month(2, 40, 41)), null);
  assert.equal(level(month(1, 41, 41)), "gold");
  // Leading the running month is not an award yet: the month has to end.
  const leading = with_({ visiting: month(1, 12, 12, "2026-12") });
  assert.equal(businessBadgeLevel("most_visited", leading), null);
  assert.equal(businessBadgePercent("most_visited", leading, "gold"), 99);
  const behind = with_({ visited: month(1, 41, 41), visiting: month(3, 6, 24, "2026-12") });
  assert.equal(businessBadgePercent("most_visited", behind, "gold"), 25);
  assert.equal(businessBadgePercent("most_visited", noBusinessFigures, "gold"), 0);
  // The award carries the month it was won in; the way ahead reads the running month.
  assert.deepEqual(businessBadgeValue("most_visited", behind), {
    month: "2026-11",
    visitors: 41,
    place: 1,
  });
  assert.deepEqual(businessBadgeValue("most_visited", behind, true), {
    month: "2026-12",
    visitors: 6,
    place: 3,
  });
  assert.deepEqual(businessBadgeValue("most_visited", noBusinessFigures, true), {
    month: null,
    visitors: 0,
    place: null,
  });
  // No bronze and no silver to wait for, and nothing after gold.
  assert.equal(nextBusinessBadgeLevel("most_visited"), "gold");
  assert.equal(nextBusinessBadgeLevel("most_visited", "gold"), undefined);
  assert.equal(nextBusinessBadgeLevel("loved"), "bronze");
  assert.equal(nextBusinessBadgeLevel("loved", "silver"), "gold");
  assert.equal(nextBusinessBadgeLevel("loved", "gold"), undefined);
});

test("the bell names a new badge and keeps the row in the list on the web", () => {
  const row = { kind: "badge", action: "earned" } as const;
  assert.equal(activityLabel(row), "Novi bedž djelatnosti");
  assert.equal(
    activityTarget({ ...row, subjectId: business, businessId: business } as never),
    "/nalog/obavijesti",
  );
});

const baseURL = "https://fixture.invalid";
function fake(): { service: BadgesService; calls: unknown[][] } {
  const calls: unknown[][] = [];
  const note =
    (name: string, result: unknown) =>
    async (_headers: Headers, ...rest: unknown[]) => {
      calls.push([name, ...rest]);
      return result;
    };
  return {
    calls,
    service: {
      own: note("own", { business: { id: business, title: "Studio" }, earned: [] }),
      seen: note("seen", { seen: true }),
      adminRevoke: note("adminRevoke", {}),
    } as unknown as BadgesService,
  };
}
const request = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`${baseURL}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(body === undefined ? {} : { Origin: baseURL, "Content-Type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

test("the routes: the owner's view, seen, and what a change must carry", async () => {
  const { service, calls } = fake();
  const http = createBadgesHandler({ service: () => service, baseURL: () => baseURL });
  const read = await http(request(`/api/badges/businesses/${business}`));
  assert.equal(read.status, 200);
  assert.equal(read.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await read.json(), { business: { id: business, title: "Studio" }, earned: [] });
  const seen = await http(request(`/api/badges/businesses/${business}/seen`, {}));
  assert.deepEqual([seen.status, await seen.json()], [200, { seen: true }]);
  assert.deepEqual(calls, [
    ["own", business],
    ["seen", business, {}],
  ]);
  const status = async (made: Request) => {
    const response = await http(made);
    return [response.status, ((await response.json()) as { code: string }).code];
  };
  const seenPath = `/api/badges/businesses/${business}/seen`;
  assert.deepEqual(await status(request("/api/badges")), [404, "NOT_FOUND"]);
  assert.deepEqual(await status(request(seenPath)), [404, "NOT_FOUND"]);
  assert.deepEqual(await status(request(`/api/badges/businesses/${business}`, {})), [
    404,
    "NOT_FOUND",
  ]);
  assert.deepEqual(await status(request(`/api/badges/businesses/${business}?x=1`)), [
    400,
    "INVALID_REQUEST",
  ]);
  assert.deepEqual(await status(request(seenPath, {}, { Origin: "https://other.invalid" })), [
    403,
    "INVALID_ORIGIN",
  ]);
  assert.deepEqual(await status(request(seenPath, {}, { "Content-Type": "text/plain" })), [
    415,
    "INVALID_CONTENT_TYPE",
  ]);
  assert.deepEqual(await status(request(seenPath, "{")), [400, "INVALID_REQUEST"]);
  assert.deepEqual(await status(request(seenPath, "x".repeat(4001))), [413, "REQUEST_TOO_LARGE"]);
  assert.deepEqual(
    await status(new Request(`${baseURL}/api/badges/businesses/${business}`, { method: "PUT" })),
    [405, "METHOD_NOT_ALLOWED"],
  );
  assert.equal(calls.length, 2);
  const down = createBadgesHandler({ service: () => null, baseURL: () => baseURL });
  assert.equal((await down(request(`/api/badges/businesses/${business}`))).status, 503);
});

test("refusals keep their code, and the administration's route is a change like any other", async () => {
  const refusing = (error: unknown) =>
    ({
      own: async () => {
        throw error;
      },
      adminRevoke: async () => {
        throw error;
      },
    }) as unknown as BadgesService;
  const answer = async (error: unknown) => {
    const http = createBadgesHandler({ service: () => refusing(error), baseURL: () => baseURL });
    const response = await http(request(`/api/badges/businesses/${business}`));
    return [response.status, await response.json()];
  };
  assert.deepEqual(await answer(new BadgesError(404, "NOT_FOUND")), [404, { code: "NOT_FOUND" }]);
  assert.deepEqual(await answer(new AccountAccessError(401, "ACCOUNT_IDENTITY_CHANGED")), [
    401,
    { code: "ACCOUNT_IDENTITY_CHANGED" },
  ]);
  assert.deepEqual(await answer(new Error("database")), [503, { code: "BADGES_UNAVAILABLE" }]);

  const { service, calls } = fake();
  const admin = createBadgesAdminHandler({ service: () => service, baseURL: () => baseURL });
  const body = {
    action: "revoke",
    businessId: business,
    badge: "top_reviews",
    reason: "Namješteno.",
  };
  const done = await admin(request("/api/admin/badges", body));
  assert.deepEqual([done.status, await done.json()], [200, {}]);
  assert.deepEqual(calls, [["adminRevoke", body]]);
  assert.equal((await admin(request("/api/admin/badges"))).status, 405);
  assert.equal(
    (await admin(request("/api/admin/badges", body, { Origin: "https://other.invalid" }))).status,
    403,
  );
  const bad = createBadgesAdminHandler({
    service: () => refusing(new BadgesError(400, "INVALID_REQUEST", "reason")),
    baseURL: () => baseURL,
  });
  const refusedReason = await bad(request("/api/admin/badges", body));
  assert.deepEqual(
    [refusedReason.status, await refusedReason.json()],
    [400, { code: "INVALID_REQUEST", field: "reason" }],
  );
});

test("migrations 0114 and 0115 and the counting read nothing that is bought or granted", () => {
  const migration = readFileSync("db/migrations/0114_badge_levels.sql", "utf8");
  const code = migration.replace(/--.*$/gm, "");
  assert.doesNotMatch(code, /most_visited/);
  assert.doesNotMatch(
    code,
    /is_verified|profile_verified|halal|account_package|promotion_order|membership|credit/i,
  );
  // Additive only: no table or column is dropped and no existing row is rewritten.
  assert.doesNotMatch(code, /DROP (TABLE|COLUMN)|DELETE FROM (?!business_badge)|\bTRUNCATE\b/i);
  assert.doesNotMatch(code, /^\s*UPDATE /im);
  assert.match(code, /kind='badge' AND action='earned'/);
  assert.match(code, /'connection','job','partnership','badge'\) AND NOT ap\.push_connections/);
  // 0115: one table of its own, the two lists with the new badge, and nothing about a person
  // beyond that she came that month.
  const visits = readFileSync("db/migrations/0115_most_visited.sql", "utf8").replace(/--.*$/gm, "");
  assert.doesNotMatch(
    visits,
    /is_verified|profile_verified|halal|account_package|promotion_order|membership|credit/i,
  );
  assert.doesNotMatch(visits, /DROP (TABLE|COLUMN)|\bTRUNCATE\b|^\s*UPDATE /im);
  assert.doesNotMatch(visits, /DELETE FROM (?!business_visitor_month)/i);
  const columns = (visits.match(/CREATE TABLE business_visitor_month \(([\s\S]*?)\n\);/)?.[1] ?? "")
    .split("\n")
    .flatMap((line) => line.trim().split(" ")[0] || []);
  assert.deepEqual(columns, ["business_id", "month", "user_id", "PRIMARY"]);
  assert.equal(visits.match(/'loved','most_visited'\)/g)?.length, 2);
  for (const file of ["figures.ts", "daily.ts", "service.ts", "projection.ts"]) {
    const source = readFileSync(`src/server/badges/${file}`, "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
      "",
    );
    assert.doesNotMatch(
      source,
      /is_verified|profile_verified|halal|account_package|promotion|sponsor|credit_/i,
      file,
    );
  }
});
