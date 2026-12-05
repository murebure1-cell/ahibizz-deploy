import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import test from "node:test";

const root = join(import.meta.dirname, "..");
function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}

test("Dodo's browser library is loaded on demand, in one file only, at the pinned version", () => {
  const name = ["dodopayments", "checkout"].join("-");
  const using = files(join(root, "src")).filter((file) =>
    readFileSync(file, "utf8").includes(name),
  );
  assert.deepEqual(
    using.map((file) => relative(root, file).split(sep).join("/")),
    ["src/components/billing/DodoFrame.tsx"],
  );
  const source = readFileSync(using[0] ?? "", "utf8");
  const mentions = source.split(name).length - 1;
  const dynamic = source.split(`await import("${name}")`).length - 1;
  assert.equal(mentions, 1);
  assert.equal(dynamic, 1);
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  assert.equal(manifest.dependencies[name], "2.1.1");
  assert.equal(manifest.devDependencies[name], undefined);
  // The server never uses Dodo's server library: its calls are plain fetch.
  assert.equal(manifest.dependencies.dodopayments, undefined);
});

test("nothing of billing is kept in the browser's storage", () => {
  for (const file of files(join(root, "src", "components", "billing")))
    assert.doesNotMatch(readFileSync(file, "utf8"), /localStorage|sessionStorage/, file);
});
