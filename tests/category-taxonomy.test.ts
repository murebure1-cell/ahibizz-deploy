import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { categoryKeywords } from "../src/lib/category-keywords";
import { catalog } from "../src/lib/i18n/catalog";

// The category tree of 2026-12-02 is migration 0076. These checks read the file itself.
const sql = readFileSync(
  new URL("../db/migrations/0076_category_taxonomy.sql", import.meta.url),
  "utf8",
);
/** The statements alone, without comments. */
const code = sql.replace(/--.*$/gm, "");

/** The 42 live rows before 0076 (31 slugs follow the owner's naming rule in the app). */
const liveMain = [
  "ugostiteljski-objekti",
  "mesnice",
  "ljepota-i-zdravlje",
  "auto-moto-servisi",
  "servisi",
  "sve-za-dom",
  "proizvodnja-i-trgovina",
  "smjestaj",
];
const liveChildren = [
  "ugostiteljski-objekti-restoran",
  "ugostiteljski-objekti-fast-food",
  "ugostiteljski-objekti-kafeterija",
  "ugostiteljski-objekti-mlijecni-restoran",
  "ugostiteljski-objekti-pekara",
  "ugostiteljski-objekti-pizzeria",
  "ugostiteljski-objekti-slasticarna",
  "ljepota-i-zdravlje-frizerski-salon",
  "ljepota-i-zdravlje-hidzama",
  "ljepota-i-zdravlje-masaza",
  "servisi-automehanicar",
  "servisi-autoelektricar",
  "servisi-rent-a-car",
  "servisi-vodoinstalater",
  "servisi-grijanje-klimatizacija-i-instalacije",
  "servisi-keramicar",
  "servisi-moler",
  "servisi-zidar",
  "servisi-gradjevinske-usluge",
  "servisi-arhitektura-i-projektovanje",
  "sve-za-dom-metalni-proizvodi-i-dekoracije",
  "sve-za-dom-pvc-i-alu-stolarija",
  "sve-za-dom-plocasti-namjestaj",
  "sve-za-dom-tapacirani-namjestaj",
  "sve-za-dom-tepisi",
  "proizvodnja-i-trgovina-ambalaza",
  "proizvodnja-i-trgovina-elektronika-i-kucanski-aparati",
  "proizvodnja-i-trgovina-odjeca-i-tekstil",
  "proizvodnja-i-trgovina-poslovna-oprema-i-veleprodaja",
  "proizvodnja-i-trgovina-prehrambeni-proizvodi",
  "servisi-it-i-digitalne-usluge",
  "servisi-marketing-i-poslovno-savjetovanje",
  "servisi-transport-i-selidbe",
  "servisi-ciscenje-i-odrzavanje",
];

/** The rows of one VALUES list that follows `marker` in the file. */
function values(marker: string): string[][] {
  const start = sql.indexOf(marker);
  assert.notEqual(start, -1, marker);
  const body = sql.slice(start + marker.length, sql.indexOf(";", start));
  return [...body.matchAll(/^\s*\((.*)\),?\s*$/gm)].map((row) =>
    [...(row[1] as string).matchAll(/'((?:[^']|'')*)'/g)].map((cell) =>
      (cell[1] as string).replaceAll("''", "'"),
    ),
  );
}
const mains = values(
  "INSERT INTO directory_category(id,name,slug)\nSELECT v.id::uuid, v.name, v.slug\n  FROM (VALUES",
).map(([id, slug, name]) => ({ id, slug, name }) as Record<"id" | "slug" | "name", string>);
const children = values(
  "INSERT INTO directory_category(id,name,slug,parent_id)\nSELECT v.id::uuid, v.name, v.slug, p.id\n  FROM (VALUES",
).map(
  ([id, parent, slug, name]) =>
    ({ id, parent, slug, name }) as Record<"id" | "parent" | "slug" | "name", string>,
);
const moves = values("INSERT INTO category_move(slug,old_name,parent_slug,name) VALUES").map(
  ([slug, oldName, parent, name]) =>
    ({ slug, oldName, parent, name }) as Record<"slug" | "oldName" | "parent" | "name", string>,
);

test("0076 adds main categories and subcategories with valid, unique slugs and fixed ids", () => {
  assert.equal(mains.length, 15);
  assert.equal(children.length, 226);
  assert.equal(mains.length + liveMain.length, 23);
  const slugs = [...liveMain, ...liveChildren, ...mains.map((row) => row.slug)];
  slugs.push(...children.map((row) => row.slug));
  assert.equal(slugs.length, 42 + 15 + 226);
  assert.equal(new Set(slugs).size, slugs.length, "a slug appears twice");
  for (const slug of slugs) {
    assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, slug);
    assert.ok(slug.length <= 80, slug);
  }
  const ids = [...mains, ...children].map((row) => row.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids)
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  for (const row of [...mains, ...children])
    assert.ok(row.name.length >= 1 && row.name.length <= 80, row.name);
});

test("every new subcategory hangs under an existing or new main category named in its slug", () => {
  const parents = new Set([...liveMain, ...mains.map((row) => row.slug)]);
  for (const row of children) {
    assert.ok(parents.has(row.parent), `${row.slug} → ${row.parent}`);
    assert.ok(row.slug.startsWith(`${row.parent}-`), row.slug);
  }
  // Smještaj gets nothing new; no main category is overfull.
  assert.ok(!children.some((row) => row.parent === "smjestaj"));
  const sizes = new Map<string, number>();
  for (const row of children) sizes.set(row.parent, (sizes.get(row.parent) ?? 0) + 1);
  for (const [parent, size] of sizes) assert.ok(size <= 25, parent);
  // No main category with subcategories is created empty.
  for (const row of mains) assert.ok(sizes.get(row.slug), row.slug);
});

test("existing rows keep their ids and slugs: they are only moved or renamed, never inserted or deleted", () => {
  const live = new Set([...liveMain, ...liveChildren]);
  for (const row of [...mains, ...children]) assert.ok(!live.has(row.slug), row.slug);
  // Owner-made main categories are never created by the migration.
  assert.doesNotMatch(sql, /'servisi'\s*,\s*'Servisi'|VALUES\s*\(\s*'[^']*'\s*,\s*'servisi'/);
  assert.deepEqual(
    moves.map((row) => row.slug),
    [
      "servisi-automehanicar",
      "servisi-autoelektricar",
      "servisi-rent-a-car",
      "servisi-gradjevinske-usluge",
      "servisi-arhitektura-i-projektovanje",
      "servisi-it-i-digitalne-usluge",
      "servisi-marketing-i-poslovno-savjetovanje",
      "servisi-transport-i-selidbe",
      "servisi-ciscenje-i-odrzavanje",
    ],
  );
  const parents = new Set([...liveMain, ...mains.map((row) => row.slug)]);
  for (const row of moves) {
    assert.ok(live.has(row.slug), row.slug);
    assert.ok(parents.has(row.parent), row.parent);
  }
  // Decision 1: the mechanic and the car electrician go under Auto-moto servisi.
  for (const slug of ["servisi-automehanicar", "servisi-autoelektricar"])
    assert.equal(moves.find((row) => row.slug === slug)?.parent, "auto-moto-servisi");
  // Nothing is deleted from a real table, and no id or slug is rewritten.
  for (const match of code.matchAll(/DELETE\s+FROM\s+(\w+)/gi))
    assert.equal(match[1], "category_move");
  const updates = [
    ...code.matchAll(/UPDATE\s+directory_\w+(?:\s+\w+)?\s+SET\s+([^;]*?)\s+(?:FROM|WHERE)\b/gi),
  ];
  assert.equal(updates.length, 5);
  for (const [, set] of updates)
    assert.doesNotMatch(set as string, /(^|[\s,])(\w+\.)?(id|slug)\s*=/i);
  assert.doesNotMatch(code, /DROP TABLE (?!IF EXISTS pg_temp\.category_move|category_move)/);
});

test("Zdravlje i ljepota becomes Ljepota i njega by its slug, keeping its id and slug", () => {
  assert.match(
    code,
    /UPDATE directory_category SET name='Ljepota i njega'\s+WHERE parent_id IS NULL AND slug='ljepota-i-zdravlje'/,
  );
});

test("the move switches the removal guard and the category pair off and on again in one place", () => {
  const off = sql.match(/DISABLE TRIGGER (\w+)/g) ?? [];
  const on = sql.match(/ENABLE TRIGGER (\w+)/g) ?? [];
  assert.deepEqual(off, ["DISABLE TRIGGER protect_removed_directory_business"]);
  assert.deepEqual(on, ["ENABLE TRIGGER protect_removed_directory_business"]);
  assert.ok(sql.indexOf("DISABLE TRIGGER") < sql.indexOf("ENABLE TRIGGER"));
  assert.match(
    sql,
    /ADD CONSTRAINT directory_business_subcategory_id_category_id_fkey\s+FOREIGN KEY \(subcategory_id, category_id\) REFERENCES directory_category\(id, parent_id\) ON DELETE RESTRICT/,
  );
  // A paid category promotion stops the migration before anything moves.
  assert.ok(sql.indexOf("category_move_has_active_promotion") < sql.indexOf("DISABLE TRIGGER"));
  // No vehicle rental or accommodation mark is set on a new row.
  assert.doesNotMatch(code, /vehicle_rental|accommodation/);
});

test("every name of the new tree has all four translations", () => {
  const names = new Set([
    ...mains.map((row) => row.name),
    ...children.map((row) => row.name),
    ...moves.map((row) => row.name),
  ]);
  for (const name of names) {
    const entry = catalog[name];
    assert.ok(entry, `missing: ${name}`);
    for (const [locale, text] of Object.entries(entry)) assert.ok(text.trim(), `${name} ${locale}`);
  }
  // Servisi keeps its name; only its cleaning child is renamed, so it differs from its new main.
  assert.doesNotMatch(sql, /UPDATE directory_category SET name='[^']*'\s+WHERE slug='servisi'/);
  assert.equal(
    moves.find((row) => row.slug === "servisi-ciscenje-i-odrzavanje")?.name,
    "Čišćenje prostora",
  );
});

test("keywords belong to known slugs and no folded keyword points to two subcategories", () => {
  const known = new Set([
    ...liveMain,
    ...liveChildren,
    ...mains.map((row) => row.slug),
    ...children.map((row) => row.slug),
    "namirnice-dodaci-prehrani", // 0140
  ]);
  const owner = new Map<string, string>();
  for (const [slug, words] of Object.entries(categoryKeywords)) {
    assert.ok(known.has(slug), slug);
    assert.ok(words.length > 0, slug);
    for (const word of words) {
      // A leading "=" marks a word that matches only whole ("=market" is not "marketing").
      assert.match(word, /^=?[a-z0-9]+( =?[a-z0-9]+)*$/, `${slug}: ${word}`);
      const other = owner.get(word);
      assert.ok(!other || other === slug, `${word}: ${other} and ${slug}`);
      owner.set(word, slug);
    }
  }
  for (const row of children) assert.ok(categoryKeywords[row.slug]?.length, row.slug);
});
