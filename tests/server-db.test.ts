import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createDatabase, DatabaseNotConfiguredError, type DatabasePool } from "../src/server/db";
import type { DatabaseConfiguration } from "../src/server/env";

test("database creation and unconfigured reads never construct a connection pool", async () => {
  let created = 0;
  const db = createDatabase({
    environment: () => ({}),
    createPool: () => {
      created++;
      throw new Error("Must not create pool");
    },
  });
  assert.equal(created, 0);
  assert.equal(db.configured(), false);
  await assert.rejects(db.query("SELECT 1"), DatabaseNotConfiguredError);
  await db.close();
  assert.equal(created, 0);
});

test("one lazy bounded pool keeps successful clients and closes failed ones", async () => {
  let created = 0,
    ended = 0,
    fail = false;
  const destroyed: unknown[] = [];
  let observed: DatabaseConfiguration | undefined;
  const pool: DatabasePool = {
    async connect() {
      return {
        async query() {
          if (fail) throw new Error("query failed");
          return { rows: [{ value: 1 }] };
        },
        release(destroy) {
          destroyed.push(destroy);
        },
      };
    },
    async end() {
      ended++;
    },
    on() {},
  };
  const db = createDatabase({
    environment: () => ({ DATABASE_URL: "postgres://app@localhost/test" }),
    createPool: (config) => {
      created++;
      observed = config;
      return pool;
    },
  });
  assert.equal(created, 0);
  assert.equal(db.configured(), true);
  assert.equal(created, 0);
  assert.deepEqual((await db.query("SELECT $1", [1])).rows, [{ value: 1 }]);
  fail = true;
  await assert.rejects(db.query("SELECT 2"), /query failed/);
  assert.equal(created, 1);
  assert.equal(observed?.max, 5);
  assert.equal(observed?.connectionTimeoutMillis, 3000);
  assert.deepEqual(destroyed, [false, true]);
  await db.close();
  assert.equal(ended, 1);
  await assert.rejects(db.query("SELECT 3"), /closed/);
});

test("no component opens the database itself", () => {
  const files = readdirSync("src/components", { recursive: true, encoding: "utf8" }).filter(
    (name) => /\.tsx?$/.test(name),
  );
  assert.ok(files.length > 200);
  assert.deepEqual(
    files.filter((name) =>
      /\b(getAuthDatabasePool|getDatabase)\b/.test(
        readFileSync(join("src/components", name), "utf8"),
      ),
    ),
    [],
  );
});
