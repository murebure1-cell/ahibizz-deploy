import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// The owner's rule of 2026-12-27: no long dash (U+2014) in anything a person reads.
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(dir, entry.name))
      : /\.(tsx?|html)$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );

test("no long dash outside comments in src and the offline page", () => {
  const found = [...files("src"), "public/app-offline.html"].flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => line.includes("\u2014") && !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line))
      .filter(({ line }) => line.split(/(?<![:"'`])\/\//)[0]?.includes("\u2014"))
      .map(({ index }) => `${file}:${index + 1}`),
  );
  assert.deepEqual(found, []);
});
