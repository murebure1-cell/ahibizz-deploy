import assert from "node:assert/strict";
import test from "node:test";
import { openProfileAtEntry, publicProfileSince } from "../src/server/people-first-profile";

test("the personal profile opens at entry only where none exists, for new and pre-registered members", async () => {
  const seen: { sql: string; values: unknown[] }[] = [];
  const database = (rowCount: number) => ({
    async query(sql: string, values: unknown[] = []) {
      seen.push({ sql, values });
      return { rowCount };
    },
  });
  assert.equal(await openProfileAtEntry(database(1), "user-1"), true);
  // A row that exists (also a hidden one) is left as it is.
  assert.equal(await openProfileAtEntry(database(0), "user-1"), false);
  const [{ sql, values }] = seen as [{ sql: string; values: unknown[] }];
  assert.deepEqual(values, ["user-1", publicProfileSince]);
  assert.match(sql, /INSERT INTO personal_profile \(user_id, is_public, version\)/);
  assert.match(sql, /ON CONFLICT \(user_id\) DO NOTHING/);
  // Only an approved, confirmed member; never the administration's account.
  assert.match(sql, /u\.role = 'member'/);
  assert.match(sql, /u\.approval = 'approved' AND u\."emailVerified"/);
  assert.match(sql, /u\.erased_at IS NULL/);
  // Accounts from before the decision keep what they found, except pre-registered people.
  assert.match(sql, /u\."createdAt" >= \$2::timestamptz/);
  assert.match(sql, /preregistration_account a WHERE a\.user_id = u\.id/);
});
