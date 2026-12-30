import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { changesPublicReads, forgetSharedReads, shareReads } from "../src/server/shared-read";
import { watchPool } from "../src/server/system-log";

function counting() {
  let reads = 0;
  let broken = false;
  return {
    database: shareReads({
      configured: () => true,
      async query(_text: string, _values?: unknown[]) {
        reads++;
        if (broken) throw new Error("fixture");
        return { rows: [{ read: reads }] };
      },
    }),
    reads: () => reads,
    breakIt: (value: boolean) => {
      broken = value;
    },
  };
}

test("people who ask at the same time and within a minute share one read", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  forgetSharedReads();
  const { database, reads } = counting();
  await Promise.all(Array.from({ length: 1000 }, () => database.query("SELECT 1", ["Tuzla"])));
  assert.equal(reads(), 1);
  await database.query("SELECT 1", ["Zenica"]);
  assert.equal(reads(), 2);
  t.mock.timers.tick(59_999);
  await database.query("SELECT 1", ["Tuzla"]);
  assert.equal(reads(), 2);
  t.mock.timers.tick(1);
  await database.query("SELECT 1", ["Tuzla"]);
  assert.equal(reads(), 3);
});

test("a failed read and a person's own position are never kept", async () => {
  forgetSharedReads();
  const { database, reads, breakIt } = counting();
  breakIt(true);
  await assert.rejects(database.query("SELECT 1"));
  breakIt(false);
  assert.deepEqual((await database.query("SELECT 1")).rows, [{ read: 2 }]);
  await database.query("SELECT ASIN($1)", [44.5]);
  await database.query("SELECT ASIN($1)", [44.5]);
  assert.equal(reads(), 4);
});

test("a change of public data is read again as soon as it is committed", async () => {
  forgetSharedReads();
  const { database, reads } = counting();
  const connection = new EventEmitter();
  const client = { connection, _activeQuery: { text: "" } };
  const pool = watchPool(new EventEmitter() as never) as unknown as EventEmitter;
  pool.emit("connect", client);
  const run = (sql: string, tag = sql) => {
    client._activeQuery = { text: sql };
    connection.emit("commandComplete", { text: tag });
  };
  await database.query("SELECT 1");
  run("BEGIN");
  run("UPDATE directory_business SET title=$1", "UPDATE 1");
  // Someone still reads the old row before the commit; the commit forgets that answer too.
  await database.query("SELECT 1");
  run("COMMIT");
  await database.query("SELECT 1");
  assert.equal(reads(), 3);
  run("INSERT INTO business_view_day(business_id) VALUES($1)", "INSERT 0 1");
  run("COMMIT");
  await database.query("SELECT 1");
  assert.equal(reads(), 3);
});

test("what public lists show counts as public, views, likes and messages do not", () => {
  for (const sql of [
    "INSERT INTO directory_business(id) VALUES($1)",
    'UPDATE "auth_user" SET role=$1',
    "WITH x AS (SELECT 1) UPDATE business_review SET status='published'",
    "DELETE  FROM\n business_reel WHERE id=$1",
    "DELETE FROM home_featured",
  ])
    assert.ok(changesPublicReads(sql), sql);
  for (const sql of [
    "SELECT * FROM directory_business",
    "INSERT INTO business_reel_view(reel_id) VALUES($1)",
    "INSERT INTO business_view_day(business_id) VALUES($1)",
    "INSERT INTO message_message(id) VALUES($1)",
    'UPDATE "auth_session" SET "updatedAt"=now()',
  ])
    assert.ok(!changesPublicReads(sql), sql);
});
