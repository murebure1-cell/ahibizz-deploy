import assert from "node:assert/strict";
import test from "node:test";
import { packageFreeMonths } from "../src/lib/packages";
import { recordFirstAccess } from "../src/server/preregistration/access";

function database(rows: unknown[]) {
  const asked: { text: string; values: unknown[] | undefined }[] = [];
  return {
    asked,
    async query(text: string, values?: unknown[]) {
      asked.push({ text, values });
      return { rows };
    },
  };
}

test("nothing starts while the app is closed", async () => {
  const db = database([{ user_id: "user-fixture" }]);
  assert.equal(await recordFirstAccess(db, "user-fixture", () => true), false);
  assert.equal(db.asked.length, 0);
});

test("the first access with the app open starts Basic's free months once, in one statement", async () => {
  const first = database([{ user_id: "user-fixture" }]);
  assert.equal(await recordFirstAccess(first, "user-fixture", () => false), true);
  assert.equal(first.asked.length, 1);
  const [{ text, values }] = first.asked as [{ text: string; values: unknown[] }];
  assert.deepEqual(values, ["user-fixture", packageFreeMonths("basic")]);
  assert.equal(packageFreeMonths("basic"), 12);
  // Only an account the import marked, only once, and only for a person who can be in.
  assert.match(text, /UPDATE preregistration_account a SET first_access_at=now\(\)/);
  assert.match(text, /a\.first_access_at IS NULL/);
  assert.match(text, /u\.erased_at IS NULL AND u\.role='member' AND u\.approval='approved'/);
  assert.match(text, /u\."emailVerified"/);
  // The term is Basic's, from that moment, never moved and never for a larger package.
  assert.match(text, /INSERT INTO account_free_period/);
  assert.match(
    text,
    /'basic', f\.first_access_at,\s+f\.first_access_at \+ make_interval\(months => \$2::int\)/,
  );
  assert.match(text, /p\.package<>'basic'/);
  assert.match(text, /ON CONFLICT \(user_id\) DO NOTHING/);
  // No package row, no price and no charge is written.
  assert.doesNotMatch(text, /INSERT INTO account_package\b|price|payment|charge/i);
  // A later access finds the day already noted and changes nothing.
  const later = database([]);
  assert.equal(await recordFirstAccess(later, "user-fixture", () => false), false);
});
