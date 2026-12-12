import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  categorySlugTones,
  categoryTone,
  categoryToneClass,
} from "../src/components/home/category-tone";

// The main categories as the database holds them: the eight of the first tree and the fifteen
// that migration 0076 adds, by slug and name.
const sql = readFileSync(
  new URL("../db/migrations/0076_category_taxonomy.sql", import.meta.url),
  "utf8",
);
const added = [...sql.matchAll(/\('[0-9a-f-]{36}', '([a-z-]+)', '([^']+)'\)/g)].map(
  ([, slug, name]) => ({ slug: slug ?? "", name: name ?? "" }),
);
const main = [
  { slug: "ugostiteljski-objekti", name: "Ugostiteljski objekti" },
  { slug: "mesnice", name: "Mesnice" },
  { slug: "ljepota-i-zdravlje", name: "Ljepota i njega" },
  { slug: "auto-moto-servisi", name: "Auto-moto servisi" },
  { slug: "servisi", name: "Servisi" },
  { slug: "sve-za-dom", name: "Sve za dom" },
  { slug: "proizvodnja-i-trgovina", name: "Proizvodnja i trgovina" },
  { slug: "smjestaj", name: "Smještaj" },
  ...added,
];

test("the migration's fifteen new main categories are read", () => {
  assert.equal(added.length, 15);
  assert.ok(added.some((category) => category.slug === "islamske-potrebe"));
});

test("every slug with a colour is a real main category", () => {
  const slugs = new Set(main.map((category) => category.slug));
  for (const slug of Object.keys(categorySlugTones)) assert.ok(slugs.has(slug), slug);
});

test("a main category gets the same colour by its slug and by its name", () => {
  for (const { slug, name } of main)
    assert.equal(categoryTone(name), categoryTone(name, slug), `${slug} / ${name}`);
});

test("the prototype's categories keep their families", () => {
  assert.equal(
    categoryToneClass("Ugostiteljski objekti", "ugostiteljski-objekti"),
    "kat-restorani",
  );
  assert.equal(categoryToneClass("Ljepota i njega"), "kat-ljepota");
  assert.equal(categoryToneClass("Auto-moto servisi"), "kat-autoservisi");
  assert.equal(categoryToneClass("Smještaj"), "kat-smjestaj");
  assert.equal(categoryToneClass("Servisi"), "kat-majstori");
  assert.equal(categoryToneClass("Sve za dom"), "kat-sve-za-dom");
  assert.equal(categoryToneClass("Transport i logistika"), "kat-selidbe");
  assert.equal(categoryToneClass("Mesnice"), "kat-mesnice");
  assert.equal(categoryToneClass("Za žene"), "kat-za-zene");
});

test("a category the palette does not name stays neutral", () => {
  for (const slug of ["islamske-potrebe", "it-i-marketing", "zdravstvo", "sport-i-rekreacija"]) {
    const category = main.find((item) => item.slug === slug);
    assert.ok(category, slug);
    assert.equal(categoryToneClass(category.name, category.slug), "", slug);
  }
  assert.equal(categoryToneClass(""), "");
  assert.equal(categoryToneClass(null, "constructor"), "");
});
