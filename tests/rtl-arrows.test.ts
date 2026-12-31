import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";

// globals.css already mirrors every arrow and chevron icon in Arabic with `scale`; a `transform` on
// top of it in a component puts the icon back the wrong way (found on the sign-in page, 2026-12-31).
test("no component turns a back or onward arrow a second time in Arabic", () => {
  const twice: string[] = [];
  for (const file of globSync("src/**/*.css"))
    for (const [, selector = "", body = ""] of readFileSync(file, "utf8").matchAll(
      /([^{}]+)\{([^{}]*)\}/g,
    ))
      if (
        /\[dir="rtl"\]|:dir\(rtl\)/.test(selector) &&
        /svg|chevron|arrow|icon/i.test(selector.replace(/\/\*[\s\S]*?\*\//g, "")) &&
        // The paper plane is not an arrow icon: nothing else mirrors it.
        !/\.send svg/.test(selector) &&
        /(?:^|[\s;])transform:/.test(body)
      )
        twice.push(`${file}: ${selector.trim()}`);
  assert.deepEqual(twice, []);
});
