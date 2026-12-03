import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  acceptSuggestion,
  foldText,
  type SuggestionCategory,
  suggestCategory,
  suggestionToShow,
} from "../src/lib/category-suggestion";

// The tree as a database holds it after migration 0076: the live rows the matcher names in
// these tests, and every row the migration adds.
const live: SuggestionCategory[] = [
  { id: "food", name: "Ugostiteljski objekti", slug: "ugostiteljski-objekti", parentId: null },
  {
    id: "restaurant",
    name: "Restoran",
    slug: "ugostiteljski-objekti-restoran",
    parentId: "food",
  },
  { id: "bakery", name: "Pekara", slug: "ugostiteljski-objekti-pekara", parentId: "food" },
  { id: "pizza", name: "Pizzeria", slug: "ugostiteljski-objekti-pizzeria", parentId: "food" },
  { id: "auto", name: "Auto-moto servisi", slug: "auto-moto-servisi", parentId: null },
  { id: "mechanic", name: "Automehaničar", slug: "servisi-automehanicar", parentId: "auto" },
  { id: "car-electric", name: "Autoelektričar", slug: "servisi-autoelektricar", parentId: "auto" },
  { id: "trades", name: "Servisi", slug: "servisi", parentId: null },
  { id: "plumber", name: "Vodoinstalater", slug: "servisi-vodoinstalater", parentId: "trades" },
  { id: "beauty", name: "Ljepota i njega", slug: "ljepota-i-zdravlje", parentId: null },
  {
    id: "hair",
    name: "Frizerski salon",
    slug: "ljepota-i-zdravlje-frizerski-salon",
    parentId: "beauty",
  },
  { id: "butchers", name: "Mesnice", slug: "mesnice", parentId: null },
  { id: "stays", name: "Smještaj", slug: "smjestaj", parentId: null },
];
const sql = readFileSync(
  new URL("../db/migrations/0076_category_taxonomy.sql", import.meta.url),
  "utf8",
);
function rows(marker: string): string[][] {
  const start = sql.indexOf(marker);
  const body = sql.slice(start + marker.length, sql.indexOf(";", start));
  return [...body.matchAll(/^\s*\((.*)\),?\s*$/gm)].map((row) =>
    [...(row[1] as string).matchAll(/'((?:[^']|'')*)'/g)].map((cell) =>
      (cell[1] as string).replaceAll("''", "'"),
    ),
  );
}
const added: SuggestionCategory[] = [
  ...rows("SELECT v.id::uuid, v.name, v.slug\n  FROM (VALUES").map(([id, slug, name]) => ({
    id: id as string,
    slug,
    name: name as string,
    parentId: null,
  })),
];
const bySlug = new Map([...live, ...added].map((row) => [row.slug, row.id]));
for (const [id, parent, slug, name] of rows(
  "SELECT v.id::uuid, v.name, v.slug, p.id\n  FROM (VALUES",
))
  added.push({
    id: id as string,
    slug,
    name: name as string,
    parentId: bySlug.get(parent) ?? null,
  });
const categories = [...live, ...added.filter((row) => row.slug !== "servisi")];
const id = (slug: string) => categories.find((row) => row.slug === slug)?.id;

test("text is folded to lower-case words without diacritics", () => {
  assert.equal(foldText("Ćevabdžinica ŽELJO, Đulići!"), "cevabdzinica zeljo djulici");
  assert.equal(foldText("  "), "");
});

test("a dental practice is proposed under Zdravstvo › Stomatolog", () => {
  for (const text of [
    { title: "Zubna ordinacija Osmijeh" },
    { title: "Zubar Hasić" },
    { title: "Osmijeh", description: "Zubar i ortodont, implanti po dogovoru." },
  ])
    assert.deepEqual(suggestCategory(text, categories), {
      categoryId: id("zdravstvo"),
      subcategoryId: id("zdravstvo-stomatolog"),
    });
});

test("a beauty salon without a clearer subcategory is proposed under Ljepota i njega", () => {
  for (const title of ["Salon ljepote Lejla", "Kozmetika i njega", "Beauty Amra"])
    assert.deepEqual(suggestCategory({ title }, categories), {
      categoryId: "beauty",
      subcategoryId: null,
    });
});

test("a car service is proposed under Auto-moto servisi › Automehaničar", () => {
  assert.deepEqual(
    suggestCategory(
      { title: "Auto servis Hadžić", description: "Popravka motora i dijagnostika." },
      categories,
    ),
    { categoryId: "auto", subcategoryId: "mechanic" },
  );
  assert.deepEqual(suggestCategory({ title: "Auto servis Hodžić" }, categories), {
    categoryId: "auto",
    subcategoryId: "mechanic",
  });
});

test("words without diacritics and changed endings still match", () => {
  assert.deepEqual(suggestCategory({ title: "Cevabdzinica Zeljo" }, categories), {
    categoryId: "food",
    subcategoryId: id("ugostiteljski-objekti-cevabdzinica"),
  });
  assert.deepEqual(suggestCategory({ title: "Mesnica Halilović" }, categories), {
    categoryId: "butchers",
    subcategoryId: null,
  });
  assert.deepEqual(suggestCategory({ title: "Frizerski salon Lejla" }, categories), {
    categoryId: "beauty",
    subcategoryId: "hair",
  });
  assert.deepEqual(suggestCategory({ title: "Vodoinstalater Mujo" }, categories), {
    categoryId: "trades",
    subcategoryId: "plumber",
  });
});

test("nothing is proposed for empty, unclear or weak text", () => {
  assert.equal(suggestCategory({ title: "", description: "" }, categories), null);
  assert.equal(suggestCategory({}, categories), null);
  assert.equal(suggestCategory({ title: "Hodžić d.o.o." }, categories), null);
  // One word of the description alone is too little.
  assert.equal(
    suggestCategory({ title: "Kod Mire", description: "Imamo i burek." }, categories),
    null,
  );
  // Two main categories equally: no guess.
  assert.equal(suggestCategory({ title: "Pekara i frizer" }, categories), null);
});

test("only categories of the given list are proposed", () => {
  // Without Stomatolog in the list, the dentist is not placed elsewhere by its keywords.
  const without = categories.filter((row) => row.slug !== "zdravstvo-stomatolog");
  const result = suggestCategory({ title: "Zubar Hasić" }, without);
  assert.equal(result, null);
  // A category without slug still matches by its own name.
  const plain: SuggestionCategory[] = [
    { id: "m", name: "Usluge", parentId: null },
    { id: "s", name: "Kovač", parentId: "m" },
  ];
  assert.deepEqual(suggestCategory({ title: "Kovač Ibro" }, plain), {
    categoryId: "m",
    subcategoryId: "s",
  });
  // A subcategory whose main category is not in the list is never proposed.
  assert.equal(suggestCategory({ title: "Kovač Ibro" }, [plain[1] as SuggestionCategory]), null);
  const ids = new Set(categories.map((row) => row.id));
  for (const title of ["Pizzeria Napoli", "Apoteka Zdravlje", "Hotel Bosna", "Taksi 1515"]) {
    const result = suggestCategory({ title }, categories);
    assert.ok(result, title);
    assert.ok(ids.has(result.categoryId), title);
    assert.ok(result.subcategoryId === null || ids.has(result.subcategoryId), title);
  }
});

test("a short keyword marked whole does not match a longer common word", () => {
  assert.notEqual(
    suggestCategory({ title: "Marketing Pro" }, categories)?.subcategoryId,
    id("namirnice-market"),
  );
  assert.deepEqual(suggestCategory({ title: "Marketing Pro" }, categories), {
    categoryId: id("it-i-marketing"),
    subcategoryId: id("it-i-marketing-digitalni-marketing"),
  });
  assert.equal(suggestCategory({ title: "Pitanja i odgovori d.o.o." }, categories), null);
  assert.equal(
    suggestCategory({ title: "Market Bingo" }, categories)?.subcategoryId,
    id("namirnice-market"),
  );
  assert.equal(
    suggestCategory({ title: "Pita kod Mehe" }, categories)?.subcategoryId,
    id("ugostiteljski-objekti-buregdzinica"),
  );
});

test("a proposal is shown only when it differs, and becomes the choice only when taken", () => {
  const proposal = { categoryId: "auto", subcategoryId: "mechanic" };
  assert.deepEqual(suggestionToShow(proposal, { categoryId: "", subcategoryId: null }), proposal);
  assert.deepEqual(
    suggestionToShow(proposal, { categoryId: "auto", subcategoryId: "car-electric" }),
    proposal,
  );
  assert.equal(suggestionToShow(proposal, { categoryId: "auto", subcategoryId: "mechanic" }), null);
  assert.equal(
    suggestionToShow(
      { categoryId: "butchers", subcategoryId: null },
      {
        categoryId: "butchers",
        subcategoryId: "",
      },
    ),
    null,
  );
  assert.equal(suggestionToShow(null, { categoryId: "", subcategoryId: null }), null);
  // A proposal of the main category alone never asks to drop the owner's own subcategory.
  assert.equal(
    suggestionToShow(
      { categoryId: "auto", subcategoryId: null },
      { categoryId: "auto", subcategoryId: "mechanic" },
    ),
    null,
  );
  assert.deepEqual(acceptSuggestion(proposal), { categoryId: "auto", subcategoryId: "mechanic" });
  assert.deepEqual(acceptSuggestion({ categoryId: "butchers", subcategoryId: null }), {
    categoryId: "butchers",
    subcategoryId: "",
  });
  // The editor starts from the owner's own choice and only "Izaberi" calls acceptSuggestion.
  const editor = readFileSync(
    new URL("../src/components/directory/BusinessEditor.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(editor.match(/acceptSuggestion\(/g)?.length, 1);
  assert.match(editor, /onClick=\{\(\) => choose\(shown\)\}/);
  assert.match(editor, /useState\(initial\?\.categoryId \?\? ""\)/);
});

test("accepting the proposal brings the chosen subcategory into view above the sticky bar", () => {
  const editor = readFileSync(
    new URL("../src/components/directory/BusinessEditor.tsx", import.meta.url),
    "utf8",
  );
  const choose = editor.slice(
    editor.indexOf("function choose("),
    editor.indexOf("function forward("),
  );
  assert.match(choose, /kinds\.current \?\?/);
  assert.match(choose, /target\?\.scrollIntoView/);
  // The button leaves with the card; the focus goes to what is now chosen.
  assert.match(choose, /target\?\.focus\(/);
  assert.match(editor, /<div aria-live="polite">/);
  assert.match(editor, /aria-describedby=\{`\$\{prefix\}-suggestion`\}/);
  const css = readFileSync(
    new URL("../src/components/directory/publish.module.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /\.kinds \{[^}]*scroll-margin-bottom:/);
});
