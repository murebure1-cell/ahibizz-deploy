import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../src/lib/i18n/catalog";
import { MessagingRequestError, messagingError } from "../src/lib/messaging-client";
import {
  markDeclinedRequest,
  messageRequestCooldownKey,
  messageRequestCooldownSeconds,
  requestCoolingDown,
} from "../src/server/messaging/request-cooldown";

test("the pause after Odbij is kept per pair and in one direction", () => {
  const key = messageRequestCooldownKey("owner-a", "sender-b");
  assert.match(key, /^message-request-declined:[a-f0-9]{64}$/);
  assert.equal(key, messageRequestCooldownKey("owner-a", "sender-b"));
  assert.notEqual(key, messageRequestCooldownKey("sender-b", "owner-a"));
  assert.notEqual(key, messageRequestCooldownKey("owner-a", "sender-c"));
  // Two long ids still fit the 200-character key.
  assert.ok(messageRequestCooldownKey("x".repeat(128), "y".repeat(128)).length <= 200);
  assert.equal(messageRequestCooldownSeconds, 7 * 24 * 60 * 60);
});

test("declining writes the marker and a request inside the week is held back", async () => {
  const calls: { text: string; values?: unknown[] }[] = [];
  let found = 1;
  const db = {
    async query(text: string, values?: unknown[]) {
      calls.push({ text, values });
      return { rowCount: text.trimStart().startsWith("SELECT") ? found : 1 };
    },
  };
  await markDeclinedRequest(db, "owner-a", "sender-b");
  assert.match(calls[0]?.text ?? "", /INSERT INTO auth_attempt_limit/);
  assert.deepEqual(calls[0]?.values, [messageRequestCooldownKey("owner-a", "sender-b")]);
  assert.equal(await requestCoolingDown(db, "owner-a", "sender-b"), true);
  assert.deepEqual(calls[1]?.values, [
    messageRequestCooldownKey("owner-a", "sender-b"),
    messageRequestCooldownSeconds,
  ]);
  found = 0;
  assert.equal(await requestCoolingDown(db, "owner-a", "sender-b"), false);
});

test("the sender is told to wait, in every language", () => {
  const text = messagingError(new MessagingRequestError(429, "MESSAGE_REQUEST_COOLDOWN"));
  assert.equal(text, "Zahtjev ovoj osobi možeš ponovo poslati za nekoliko dana.");
  assert.deepEqual(Object.keys(catalog[text] ?? {}).sort(), ["ar", "de", "en", "tr"]);
});
