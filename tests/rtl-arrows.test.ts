import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";

// globals.css already mirrors every arrow and chevron icon in Arabic; a second turn in a component
// puts it back the wrong way (found on the sign-in page, 2026-12-31).
test("no component turns a back or onward arrow a second time in Arabic", () => {
  for (const file of globSync("src/**/*.css")) {
    const css = readFileSync(file, "utf8");
    assert.doesNotMatch(
      css,
      /\[dir="rtl"\]\) [^{}]*(?:[bB]ack|weekStep|phoneDot|cardTop|glassRound|a\.round|\.list li)[^{}]*svg[^{}]*\{\s*(?:transform|rotate):/,
      file,
    );
  }
});
