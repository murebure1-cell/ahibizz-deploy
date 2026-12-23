import assert from "node:assert/strict";
import test from "node:test";
import { homeCounts, readHomeCounts } from "../src/server/directory/home-counts";

test("home counts group the public businesses by category with the rows' place and block rule", async () => {
  const queries: { sql: string; values: unknown[] }[] = [];
  const database = {
    async query(sql: string, values: unknown[] = []) {
      queries.push({ sql, values });
      return {
        rows: [
          { categoryId: "food", count: 5 },
          { categoryId: "services", count: "3" },
          { categoryId: null, count: 2 },
          { categoryId: "broken", count: "x" },
        ],
      };
    },
  };
  const counts = await readHomeCounts(database, { place: "Živinice", blockViewer: "viewer-1" });
  assert.equal(queries.length, 1);
  const [{ sql, values }] = queries as [{ sql: string; values: unknown[] }];
  assert.match(
    sql,
    /b\.deleted_at IS NULL AND b\.status = 'published' AND u\.approval = 'approved'/,
  );
  assert.match(sql, /GROUP BY b\.category_id/);
  assert.match(sql, /~\* \$1/);
  assert.match(sql, /NOT EXISTS \(SELECT 1 FROM people_block pb WHERE pb\.actor_id=\$2/);
  assert.deepEqual(values, ["^zivinice($|[^[:alpha:]])", "viewer-1"]);
  assert.doesNotMatch(sql, /promotion_order|wallet_|paypal/);
  assert.equal(counts.total, 10);
  assert.deepEqual(
    [...counts.byCategory],
    [
      ["food", 5],
      ["services", 3],
    ],
  );
});

test("home counts ask without filters when there is no place or viewer", async () => {
  let seen: unknown[] | undefined;
  const counts = await readHomeCounts({
    async query(_sql: string, values: unknown[] = []) {
      seen = values;
      return { rows: [] };
    },
  });
  assert.deepEqual(seen, []);
  assert.equal(counts.total, 0);
  assert.equal(counts.byCategory.size, 0);
});

test("home counts are null without a database or when the read fails", async () => {
  let calls = 0;
  assert.equal(
    await homeCounts(
      {},
      {
        configured: () => false,
        async query() {
          calls++;
          return { rows: [] };
        },
      },
    ),
    null,
  );
  assert.equal(calls, 0);
  assert.equal(
    await homeCounts(
      {},
      {
        configured: () => true,
        async query() {
          throw new Error("down");
        },
      },
    ),
    null,
  );
});
