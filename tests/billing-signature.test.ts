import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import type { BillingConfig } from "../src/server/billing/config";
import { createWebhookHandler } from "../src/server/billing/http";
import { verifyWebhook, webhookBodyLimit, webhookSignature } from "../src/server/billing/signature";
import { receiveWebhook } from "../src/server/billing/webhook";

// A made-up secret of the documented shape; no Dodo account knows it.
const secret = `whsec_${Buffer.from("fixture webhook secret 0123456789").toString("base64")}`;
const otherSecret = `whsec_${Buffer.from("another fixture secret 9876543210").toString("base64")}`;
const config: BillingConfig = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: secret,
  products: { basic: "pdt_basic", startup: "pdt_startup", business: "pdt_business" },
};
const now = new Date("2026-12-05T10:00:00Z");
const seconds = Math.floor(now.getTime() / 1000);
const bytes = (text: string) => new TextEncoder().encode(text);

function signed(
  raw: Uint8Array,
  { id = "msg_fixture_1", timestamp = String(seconds), key = secret, extra = "" } = {},
) {
  const signature = webhookSignature(key, id, timestamp, raw).toString("base64");
  return new Headers({
    "webhook-id": id,
    "webhook-timestamp": timestamp,
    "webhook-signature": `${extra}v1,${signature}`,
  });
}
const event = JSON.stringify({
  type: "subscription.unknown_fixture",
  timestamp: "2026-12-05T09:59:58Z",
  data: { subscription_id: "sub_fixture" },
});

test("a valid signature passes; the key is the base64-decoded secret over id.timestamp.body", () => {
  const raw = bytes(event);
  assert.deepEqual(verifyWebhook(secret, signed(raw), raw, now.getTime()), {
    ok: true,
    id: "msg_fixture_1",
  });
  // 300 seconds either way is still inside the tolerance.
  for (const offset of [-300, 300])
    assert.equal(
      verifyWebhook(
        secret,
        signed(raw, { timestamp: String(seconds + offset) }),
        raw,
        now.getTime(),
      ).ok,
      true,
    );
});

test("a wrong secret or a changed body is 401", () => {
  const raw = bytes(event);
  assert.deepEqual(verifyWebhook(secret, signed(raw, { key: otherSecret }), raw, now.getTime()), {
    ok: false,
    status: 401,
    code: "WEBHOOK_SIGNATURE",
  });
  const changed = verifyWebhook(secret, signed(raw), bytes(`${event} `), now.getTime());
  assert.deepEqual(changed, { ok: false, status: 401, code: "WEBHOOK_SIGNATURE" });
  // A signature of another scheme alone does not count.
  const headers = signed(raw);
  headers.set("webhook-signature", (headers.get("webhook-signature") ?? "").replace("v1,", "v2,"));
  assert.equal(verifyWebhook(secret, headers, raw, now.getTime()).ok, false);
});

test("a timestamp 301 seconds off, or a missing or malformed header, is 400", () => {
  const raw = bytes(event);
  const refused = { ok: false, status: 400, code: "WEBHOOK_INVALID" };
  for (const offset of [-301, 301])
    assert.deepEqual(
      verifyWebhook(
        secret,
        signed(raw, { timestamp: String(seconds + offset) }),
        raw,
        now.getTime(),
      ),
      refused,
    );
  for (const name of ["webhook-id", "webhook-timestamp", "webhook-signature"]) {
    const headers = signed(raw);
    headers.delete(name);
    assert.deepEqual(verifyWebhook(secret, headers, raw, now.getTime()), refused, name);
  }
  assert.deepEqual(
    verifyWebhook(secret, signed(raw, { id: "msg with space" }), raw, now.getTime()),
    refused,
  );
  assert.deepEqual(
    verifyWebhook(secret, signed(raw, { timestamp: "12345" }), raw, now.getTime()),
    refused,
  );
});

test("the second v1 entry may be the valid one", () => {
  const raw = bytes(event);
  const stale = webhookSignature(otherSecret, "msg_fixture_1", String(seconds), raw).toString(
    "base64",
  );
  assert.equal(
    verifyWebhook(secret, signed(raw, { extra: `v1,${stale} ` }), raw, now.getTime()).ok,
    true,
  );
});

// A pool that fails the test when anything reaches the database.
const untouched = {
  query() {
    throw new Error("The database must not be reached.");
  },
  connect() {
    throw new Error("The database must not be reached.");
  },
} as unknown as Pool;

test("a body over 131072 bytes is 413 and malformed JSON is 400, before any database work", async () => {
  const large = new Uint8Array(webhookBodyLimit + 1).fill(32);
  assert.deepEqual(await receiveWebhook({ pool: untouched, config }, signed(large), large, now), {
    status: 413,
    body: { code: "REQUEST_TOO_LARGE" },
  });
  for (const text of [
    "{not json",
    "[]",
    '"text"',
    JSON.stringify({ type: "payment.succeeded", timestamp: "2026-12-05T09:59:58Z" }),
    JSON.stringify({ type: "payment.succeeded", timestamp: "yesterday", data: {} }),
    JSON.stringify({ type: 5, timestamp: "2026-12-05T09:59:58Z", data: {} }),
    JSON.stringify({ type: "payment.succeeded", timestamp: "2026-12-05T09:59:58Z", data: [] }),
  ]) {
    const raw = bytes(text);
    assert.deepEqual(
      await receiveWebhook({ pool: untouched, config }, signed(raw), raw, now),
      { status: 400, body: { code: "WEBHOOK_INVALID" } },
      text,
    );
  }
  // An unsigned call is refused before its body is parsed.
  const raw = bytes("{not json");
  assert.deepEqual(
    await receiveWebhook({ pool: untouched, config }, signed(raw, { key: otherSecret }), raw, now),
    { status: 401, body: { code: "WEBHOOK_SIGNATURE" } },
  );
});

test("an event is stored once: the same id and body is a duplicate, another body is refused", async () => {
  const raw = bytes(event);
  const stored: { hash: string }[] = [];
  let processed = 0;
  const pool = {
    async query(sql: string, values: unknown[]) {
      if (sql.includes("INSERT INTO billing_webhook_inbox")) {
        assert.deepEqual(values.slice(0, 3), [
          "test",
          "msg_fixture_1",
          "subscription.unknown_fixture",
        ]);
        if (stored.length) return { rows: [] };
        assert.equal(values[4], event);
        stored.push({ hash: values[5] as string });
        return { rows: [{ id: "1" }] };
      }
      if (sql.includes("SELECT body_sha256"))
        return { rows: stored.map((row) => ({ body_sha256: row.hash })) };
      throw new Error(`Unexpected statement: ${sql}`);
    },
    // Processing fails here; the receiver swallows it and still acknowledges the event.
    async connect() {
      processed++;
      throw new Error("No connection in this fixture.");
    },
  } as unknown as Pool;
  assert.deepEqual(await receiveWebhook({ pool, config }, signed(raw), raw, now), {
    status: 200,
    body: { received: true, duplicate: false },
  });
  assert.equal(processed, 1);
  assert.match(stored[0]?.hash ?? "", /^[a-f0-9]{64}$/);
  assert.deepEqual(await receiveWebhook({ pool, config }, signed(raw), raw, now), {
    status: 200,
    body: { received: true, duplicate: true },
  });
  assert.equal(processed, 1);
  const other = bytes(event.replace("sub_fixture", "sub_other"));
  assert.deepEqual(await receiveWebhook({ pool, config }, signed(other), other, now), {
    status: 400,
    body: { code: "WEBHOOK_INVALID" },
  });
  assert.equal(processed, 1);
});

test("the route: 404 while billing is off, 413 for a large body, never cached", async () => {
  const request = (body: Uint8Array | string, headers?: Headers) =>
    new Request("https://ahibizz.example/api/checkout/webhook", {
      method: "POST",
      body: typeof body === "string" ? body : Buffer.from(body),
      headers,
    });
  const off = createWebhookHandler(() => ({ config: null, pool: untouched }));
  const closed = await off(request(event, signed(bytes(event))));
  assert.equal(closed.status, 404);
  assert.deepEqual(await closed.json(), { code: "NOT_FOUND" });
  assert.equal(closed.headers.get("cache-control"), "no-store");

  const on = createWebhookHandler(
    () => ({ config, pool: untouched }),
    () => now,
  );
  const large = new Uint8Array(webhookBodyLimit + 1).fill(32);
  const tooLarge = await on(request(large, signed(large)));
  assert.equal(tooLarge.status, 413);
  assert.deepEqual(await tooLarge.json(), { code: "REQUEST_TOO_LARGE" });
  const unsigned = await on(request(event, signed(bytes(event), { key: otherSecret })));
  assert.equal(unsigned.status, 401);
  assert.deepEqual(await unsigned.json(), { code: "WEBHOOK_SIGNATURE" });
  assert.equal(unsigned.headers.get("cache-control"), "no-store");
  const missing = await on(request(event));
  assert.equal(missing.status, 400);
  // A signed event that reaches a database that fails answers 503, so Dodo sends it again.
  const failing = await on(request(event, signed(bytes(event))));
  assert.equal(failing.status, 503);
  assert.deepEqual(await failing.json(), { code: "BILLING_UNAVAILABLE" });
  // Without a database at all the answer is the same.
  const none = createWebhookHandler(
    () => ({ config, pool: null }),
    () => now,
  );
  assert.equal((await none(request(event, signed(bytes(event))))).status, 503);
});
