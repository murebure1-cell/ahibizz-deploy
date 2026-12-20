import assert from "node:assert/strict";
import test from "node:test";
import {
  createEmailRateLimiter,
  createEmailRateStatus,
  emailRateRules,
  signInPerAddress,
} from "../src/server/auth/email-rate-limit";

/** In-memory stand-in for the upsert: same fixed-window arithmetic as the SQL. */
function fakeTable() {
  const rows = new Map<string, { count: number; startedMs: number }>();
  return {
    rows,
    async query(text: string, values: unknown[] = []) {
      if (text.trimStart().startsWith("SELECT")) {
        const row = rows.get(values[0] as string);
        return { rows: row ? [{ count: row.count, startedMs: String(row.startedMs) }] : [] };
      }
      // The occasional clean-up of old windows is a DELETE; only the upsert counts.
      if (!text.trimStart().startsWith("INSERT")) return { rows: [] };
      assert.match(text, /INSERT INTO auth_attempt_limit/);
      const [key, at, windowMs] = values as [string, number, number];
      const row = rows.get(key);
      const next =
        !row || at - row.startedMs >= windowMs
          ? { count: 1, startedMs: at }
          : { count: row.count + 1, startedMs: row.startedMs };
      rows.set(key, next);
      return { rows: [{ count: next.count, startedMs: String(next.startedMs) }] };
    },
  };
}

test("sign-in allows eight attempts per address in fifteen minutes, then counts down", async () => {
  const table = fakeTable();
  let now = 1_000_000;
  const limit = createEmailRateLimiter(table, "fixture-secret", () => now);
  const rule = emailRateRules["/sign-in/email"];
  assert.ok(rule);
  for (let attempt = 0; attempt < rule.max; attempt++)
    assert.deepEqual(await limit("/sign-in/email", " Member@Fixture.invalid "), { allowed: true });
  now += 60_000;
  assert.deepEqual(await limit("/sign-in/email", "member@fixture.invalid"), {
    allowed: false,
    retryAfter: 14 * 60,
  });
  assert.deepEqual(await limit("/sign-in/email", "other@fixture.invalid"), { allowed: true });
  now += 14 * 60_000;
  assert.deepEqual(await limit("/sign-in/email", "member@fixture.invalid"), { allowed: true });
});

test("keys hold a keyed digest, never the address, and unknown paths are not limited", async () => {
  const table = fakeTable();
  const limit = createEmailRateLimiter(table, "fixture-secret");
  await limit("/request-password-reset", "member@fixture.invalid");
  const [key] = table.rows.keys();
  assert.match(key ?? "", /^ahibizz-email:\/request-password-reset:[a-f0-9]{64}$/);
  assert.equal(key?.includes("member"), false);
  const other = fakeTable();
  await createEmailRateLimiter(other, "another-secret")(
    "/request-password-reset",
    "member@fixture.invalid",
  );
  assert.notEqual([...other.rows.keys()][0], key);
  assert.deepEqual(await limit("/sign-out", "member@fixture.invalid"), { allowed: true });
  assert.deepEqual(await limit("/sign-in/email", undefined), { allowed: true });
  assert.equal(table.rows.size, 1);
});

test("with a trusted client IP a stranger's wrong passwords lock only the stranger out", async () => {
  const table = fakeTable();
  const limit = createEmailRateLimiter(table, "fixture-secret", () => 1_000_000);
  const rule = emailRateRules["/sign-in/email"];
  assert.ok(rule);
  for (let attempt = 0; attempt < rule.max; attempt++)
    assert.equal(
      (await limit("/sign-in/email", "member@fixture.invalid", "203.0.113.9")).allowed,
      true,
    );
  for (let attempt = 0; attempt < 20; attempt++)
    assert.equal(
      (await limit("/sign-in/email", "member@fixture.invalid", "203.0.113.9")).allowed,
      false,
    );
  // The owner, elsewhere, still gets in; the refused tries above never reached the address.
  assert.equal(
    (await limit("/sign-in/email", "member@fixture.invalid", "198.51.100.7")).allowed,
    true,
  );
  // Spread over many visitors the address is still capped.
  let refused = false;
  for (let visitor = 0; visitor < signInPerAddress.max && !refused; visitor++)
    refused = !(await limit("/sign-in/email", "member@fixture.invalid", `192.0.2.${visitor}`))
      .allowed;
  assert.equal(refused, true);
});

test("the resend status counts down the address's window without using an attempt", async () => {
  const table = fakeTable();
  let now = 1_000_000;
  const limit = createEmailRateLimiter(table, "fixture-secret", () => now);
  const status = createEmailRateStatus(table, "fixture-secret", () => now);
  const path = "/send-verification-email";
  assert.deepEqual(await status(path, "member@fixture.invalid"), {
    remaining: 3,
    retryAfterSeconds: 0,
  });
  await limit(path, "member@fixture.invalid");
  assert.deepEqual(await status(path, "Member@Fixture.invalid"), {
    remaining: 2,
    retryAfterSeconds: 0,
  });
  await limit(path, "member@fixture.invalid");
  await limit(path, "member@fixture.invalid");
  now += 10 * 60_000;
  assert.deepEqual(await status(path, "member@fixture.invalid"), {
    remaining: 0,
    retryAfterSeconds: 50 * 60,
  });
  now += 50 * 60_000;
  assert.deepEqual(await status(path, "member@fixture.invalid"), {
    remaining: 3,
    retryAfterSeconds: 0,
  });
  assert.equal(await status("/sign-out", "member@fixture.invalid"), null);
});
