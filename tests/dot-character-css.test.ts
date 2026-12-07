import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The phone home's Dot filled the whole row live on 2026-12-07: in the production build the
// Dot's own `width: 100%` came after the caller's `width: 40px`, both one class strong. The
// defaults must carry no weight, so a caller's class wins whatever the stylesheet order.
test("the Dot's default size never outweighs the size its caller sets", () => {
  const css = readFileSync(
    new URL("../src/components/brand/dot-character.module.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /:where\(\.dot\) \{[^}]*width: 100%;/);
  assert.doesNotMatch(css, /(^|\n)\.dot \{/);
});
