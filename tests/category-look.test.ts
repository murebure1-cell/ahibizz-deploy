import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { categoryKind, categoryPhoto, homeCategoryTiles } from "../src/lib/category-look";
import { landingCategories } from "../src/lib/landing";

test("a category's mark follows its name, marketing is not a market", () => {
  assert.equal(categoryKind("IT i marketing"), "it");
  assert.equal(categoryKind("Supermarket"), "grocery");
  assert.equal(categoryKind("Zdrava hrana"), "grocery");
  assert.equal(categoryKind("Dodaci prehrani i suplementi"), "grocery");
});

test("every main category has its own photograph and the home leads with the drawn five", () => {
  const categories = landingCategories.names.map(({ name }) => ({ label: name }));
  const photos = categories.map(({ label }) => categoryPhoto(label));
  for (const photo of photos)
    assert.ok(photo && existsSync(`public${photo.split("?")[0]}`), String(photo));
  assert.equal(new Set(photos).size, categories.length);
  assert.equal(categoryPhoto("Nešto novo"), null);
  const { tiles, more } = homeCategoryTiles(categories);
  assert.deepEqual(
    tiles.map(({ label }) => label),
    ["Namirnice", "Islamske potrebe", "Zdravstvo", "Auto-moto servisi", "IT i marketing"],
  );
  assert.deepEqual(
    more.map((photo) => photo.match(/\w+\.webp/)?.[0]),
    ["repair.webp", "stay.webp", "food.webp"],
  );
});
