import assert from "node:assert/strict";
import test from "node:test";
import { hasMenuCategory } from "../src/lib/menu-categories";

const categories = [
  { id: "food", slug: "ugostiteljski-objekti", parentId: null },
  { id: "grill", slug: "ugostiteljski-objekti-cevabdzinica", parentId: "food" },
  { id: "meat", slug: "mesnice", parentId: null },
  { id: "groceries", slug: "namirnice", parentId: null },
  { id: "fish", slug: "namirnice-ribarnica", parentId: "groceries" },
  { id: "services", slug: "usluge", parentId: null },
  { id: "phones", slug: "usluge-servis-mobitela", parentId: "services" },
];

test("only food and meat businesses get 'Jelovnik i meso'", () => {
  assert.equal(hasMenuCategory(categories, "food"), true);
  assert.equal(hasMenuCategory(categories, "food", "grill"), true);
  assert.equal(hasMenuCategory(categories, "meat", null), true);
  assert.equal(hasMenuCategory(categories, "groceries", "fish"), true);
  // A subcategory alone is enough: its main category decides.
  assert.equal(hasMenuCategory(categories, "unknown", "fish"), true);
  assert.equal(hasMenuCategory(categories, "services", "phones"), false);
  // Before the categories are read nothing is offered.
  assert.equal(hasMenuCategory([], "food"), false);
});
