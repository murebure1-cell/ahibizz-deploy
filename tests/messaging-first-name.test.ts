import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// "/s+/" split the name on the letter s ("Sestra" became "Se").
test("first names in the inbox split on whitespace, never on the letter s", () => {
  const source = readFileSync("src/components/messaging/MessagingInbox.tsx", "utf8");
  assert.equal(/split\(\/s\+\//.test(source), false);
});
