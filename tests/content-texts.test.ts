import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readContentHub } from "../src/lib/admin-content";
import {
  changedWords,
  leftBehind,
  readTextPage,
  readTextView,
  textListPath,
  wordsProblem,
} from "../src/lib/content-texts";
import { catalog } from "../src/lib/i18n/catalog";
import { overridingTranslator } from "../src/lib/i18n/translate-catalog";
import { contentTextOverrides } from "../src/server/content-texts";

const built = { bs: "Izlaz", en: "Exit", de: "Ausgang", ar: "خروج", tr: "Çıkış" };

test("every built text may be saved as it stands", () => {
  for (const [source, entry] of Object.entries(catalog))
    for (const words of [source, ...Object.values(entry)])
      assert.equal(wordsProblem(source, words), null, source);
});

test("changed words keep the places the page fills in, and nothing it cannot show", () => {
  const source = "Imaš {count} poruka od {name}";
  for (const words of ["{name}: {count} novih", "{count} {count|message|messages} from {name}"])
    assert.equal(wordsProblem(source, words), null, words);
  for (const words of [
    "Imaš poruke od {name}",
    "{count} od {name} i {ime}",
    "{count} {count|poruka} od {name}",
    "{count} {count|poruka|poruke od {name}",
    "{count} od {name} }",
    "{count} od {name}\u0007",
    "{count} od {name} \ud83d",
    `{count} {name} ${"x".repeat(1200)}`,
  ])
    assert.ok(wordsProblem(source, words), words);
  assert.match(wordsProblem(source, "bez njih") ?? "", /\{count\}, \{name\}/);
  assert.equal(wordsProblem("Izlaz", "Dva\nreda"), null);
});

test("an emptied field and the built words are no change", () => {
  assert.deepEqual(changedWords(built, { ...built, en: "  ", tr: " Çıkış " }, true), {});
  assert.deepEqual(changedWords(built, { ...built, en: "Leave" }, false), { en: "Leave" });
});

test("new Bosnian words leave the other languages behind until they are changed or said to hold", () => {
  const sent = { ...built, bs: "Odjava", en: "Sign out" };
  const changed = changedWords(built, sent, false);
  assert.deepEqual(changed, { bs: "Odjava", en: "Sign out" });
  assert.deepEqual(leftBehind(changed), ["de", "ar", "tr"]);
  assert.deepEqual(leftBehind(changedWords(built, sent, true)), []);
  assert.deepEqual(leftBehind({ en: "Leave" }), []);
});

test("changed words replace the built ones in their language and are filled in the same way", () => {
  const source = Object.keys(catalog).find((text) => text.includes("{count}")) as string;
  const t = overridingTranslator("en", { [source]: "{count|one thing|many things}: {count}" });
  assert.equal(t(source, { count: 1 }), "one thing: 1");
  assert.equal(t(source, { count: 4 }), "many things: 4");
});

test("without an answer from the database the website keeps its built words", async () => {
  // Outside of Next the cached read has nowhere to stand and fails, as it does without a database.
  assert.deepEqual(await contentTextOverrides("bs"), {});
});

test("the server's pages and the browser's parts both take the changed words", () => {
  const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  assert.match(read("server/i18n.ts"), /overridingTranslator\(locale, await contentTextOverrides/);
  assert.match(read("app/layout.tsx"), /overrides=\{await contentTextOverrides\(locale\)\}/);
});

test("the list's filter, words and page are its address, and a malformed answer is refused", () => {
  const view = readTextView(new URLSearchParams("prikaz=izmijenjeni&trazi=Odjava&strana=2"));
  assert.deepEqual(view, { show: "izmijenjeni", q: "Odjava", page: 2 });
  assert.equal(textListPath(view), "/sadrzaj/prijevodi?prikaz=izmijenjeni&trazi=Odjava&strana=2");
  assert.equal(textListPath(readTextView(new URLSearchParams("prikaz=x"))), "/sadrzaj/prijevodi");
  assert.throws(() => readTextPage({ rows: [], counts: { svi: 1 } }));
});

test("the hub tells what stands as built from an answer that lacks it", () => {
  const names = "banners articles questions untranslated reels reviews offers posts mails".split(
    " ",
  );
  const counts = Object.fromEntries(names.map((name) => [name, 0]));
  assert.equal(readContentHub({ ...counts, site: null, home: null }).home, null);
  assert.throws(() => readContentHub({ ...counts, site: null }));
  assert.throws(() => readContentHub({ ...counts, home: null }));
  assert.throws(() => readContentHub({ site: null, home: null }));
});
