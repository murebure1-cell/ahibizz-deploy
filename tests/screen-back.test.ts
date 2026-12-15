import assert from "node:assert/strict";
import test from "node:test";
import { cameFromMenu } from "../src/server/screen-back";

test("the way back follows the menu only when the menu was the page left", () => {
  assert.equal(cameFromMenu("https://ahibizz.com/meni"), true);
  assert.equal(cameFromMenu("https://ahibizz.com/meni?x=1"), true);
  assert.equal(cameFromMenu("https://ahibizz.com/nalog"), false);
  assert.equal(cameFromMenu("not a url"), false);
  assert.equal(cameFromMenu(null), false);
});
