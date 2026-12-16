import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// A guest's failed request ("Prijavi se") was wiped by the slot reload that follows every request.
test("the slot reload after a failed request keeps its message", () => {
  const source = readFileSync("src/components/booking/PublicBooking.tsx", "utf8");
  const reload = source.slice(
    source.indexOf("setLoading(true);"),
    source.indexOf("async function read()"),
  );
  assert.match(
    reload,
    /if \(keepError\.current\) keepError\.current = false;\s*else setError\(""\);/,
  );
  assert.match(source, /submissionRequest\.current = null;\s*keepError\.current = true;/);
});
