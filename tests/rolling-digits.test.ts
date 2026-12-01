import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { rollingParts, rollingStrip } from "../src/lib/rolling-digits";

test("a price splits into digit columns and still text", () => {
  assert.deepEqual(rollingParts("19,90 KM"), [
    { kind: "digit", digit: 1, rest: 1, index: 0 },
    { kind: "digit", digit: 9, rest: 9, index: 1 },
    { kind: "text", text: ",", index: 2 },
    { kind: "digit", digit: 9, rest: 9, index: 2 },
    { kind: "digit", digit: 0, rest: 10, index: 3 },
    { kind: "text", text: " KM", index: 4 },
  ]);
});

test("a zero rests on the strip's closing zero, other digits on themselves", () => {
  for (const part of rollingParts("0123456789")) {
    assert.equal(part.kind, "digit");
    if (part.kind !== "digit") continue;
    assert.equal(rollingStrip[part.rest], String(part.digit));
  }
});

test("digits that are not Latin, and an empty text, stand still", () => {
  assert.deepEqual(rollingParts("٢٩٫٩٠"), [{ kind: "text", text: "٢٩٫٩٠", index: 0 }]);
  assert.deepEqual(rollingParts(""), []);
});

test("the landing prices roll and the landing motion keeps to the tokens", () => {
  const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const price = read("components/landing/PackagePrice.tsx");
  assert.match(price, /RollingDigits/);
  const reveal = read("components/landing/LandingReveal.tsx");
  assert.match(reveal, /data-roll/);
  assert.match(reveal, /data-wipe/);
  const page = read("components/landing/landing-page.module.css");
  assert.match(page, /var\(--motion-ring-once\) var\(--ease-in-out-sine\)/);
  assert.match(page, /var\(--motion-frame-spin\)/);
  assert.doesNotMatch(page, /landing-spin 7s/);
  const shell = read("components/landing/landing.module.css");
  assert.match(shell, /var\(--landing-header-delay\)/);
  // The logo pattern (landing, /uskoro, sign-in) lives in the shared brand stylesheet.
  assert.match(read("components/brand/logo-pattern.module.css"), /var\(--pattern-drift-time\)/);
});
