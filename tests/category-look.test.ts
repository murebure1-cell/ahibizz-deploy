import assert from "node:assert/strict";
import test from "node:test";
import { categoryKind } from "../src/lib/category-look";

test("a category's mark follows its name, marketing is not a market", () => {
  assert.equal(categoryKind("IT i marketing"), "it");
  assert.equal(categoryKind("Supermarket"), "grocery");
  assert.equal(categoryKind("Zdrava hrana"), "grocery");
});
