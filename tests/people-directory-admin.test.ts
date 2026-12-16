import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the people directory does not list the administration account", () => {
  const source = readFileSync("src/server/connections/service.ts", "utf8");
  assert.match(source, /const listedInDirectory = `\(u\.role<>'owner' OR u\.founder OR founder\.target_user_id IS NOT NULL\)`;/);
  const search = source.slice(
    source.indexOf("async searchPublic("),
    source.indexOf("ORDER BY lower(u.name)"),
  );
  assert.match(search, /WHERE \$\{publicEligibility\} AND \$\{listedInDirectory\}/);
});
