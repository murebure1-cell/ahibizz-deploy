import assert from "node:assert/strict";
import test from "node:test";
import { nextGoal } from "../src/lib/live-totals";
import { countLiveTotals } from "../src/server/live-totals";

test("the goal is the next round number, and a reached one gives way to the next", () => {
  assert.deepEqual(
    [0, 66, 99, 100, 249, 250, 999, 1000, 2500].map(nextGoal),
    [100, 100, 100, 250, 250, 500, 1000, 2500, 5000],
  );
});

test("the public numbers count towns once and give places, never addresses or names", async () => {
  const pin = (id: string, city: string, countryCode: string, latitude: number) => ({
    id,
    title: `Tajna ${id}`,
    city,
    countryCode,
    latitude,
    longitude: 18.41234,
  });
  const queries: string[] = [];
  const totals = await countLiveTotals({
    configured: () => true,
    query: async (sql: string) => {
      queries.push(sql);
      return {
        rows: sql.includes("AS members")
          ? [{ members: 7, businesses: 4 }]
          : [
              pin("a", "Bihac", "BA", 44.81234),
              pin("b", "Bihać", "BA", 44.81299),
              pin("c", "Zürich", "CH", 47.37123),
            ],
      };
    },
  } as never);
  // A business without a point is counted too, so 4 businesses stand beside 3 pins.
  assert.equal(totals.members, 7);
  assert.equal(totals.businesses, 4);
  assert.equal(totals.cities, 2);
  assert.equal(totals.countries, 2);
  assert.deepEqual(totals.places.map((one) => one.latitude).sort(), [44.8, 47.4]);
  assert.equal(totals.newest?.city, "Bihać");
  assert.doesNotMatch(JSON.stringify(totals), /Tajna|44\.81|18\.41/);
  // Only confirmed personal accounts that still exist are members.
  const members = queries.find((sql) => sql.includes("AS members")) ?? "";
  for (const rule of ["account_kind='personal'", '"emailVerified"', "erased_at IS NULL"])
    assert.ok(members.includes(rule), rule);
});
