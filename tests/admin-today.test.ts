import assert from "node:assert/strict";
import test from "node:test";
import { adminQueues } from "../src/lib/admin-today";
import { catalog } from "../src/lib/i18n/catalog";

test("admin queue titles keep their Bosnian letters", () => {
  for (const { title } of adminQueues) assert.doesNotMatch(title, /[?�]/);
});

test("reels waiting for review are a queue of their own, named in every language", () => {
  const reels = adminQueues.find((queue) => queue.id === "reels");
  assert.equal(reels?.href, "/administracija/reels");
  assert.ok(catalog[reels?.title ?? ""]);
  assert.equal(new Set(adminQueues.map((queue) => queue.id)).size, adminQueues.length);
});
