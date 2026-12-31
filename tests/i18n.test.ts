import assert from "node:assert/strict";
import test from "node:test";
import { catalog, catalogAreas, shellTexts } from "../src/lib/i18n/catalog";
import { negotiateLocale, resolveLocale } from "../src/lib/i18n/locales";
import { translate } from "../src/lib/i18n/translate-catalog";
import { sourceTexts } from "./i18n-source";

test("the device language picks the interface language", () => {
  assert.equal(negotiateLocale("de-DE,de;q=0.9,en;q=0.8"), "de");
  assert.equal(negotiateLocale("ar-SA"), "ar");
  assert.equal(negotiateLocale("tr-TR,tr;q=0.9"), "tr");
  assert.equal(negotiateLocale("en-US,en;q=0.9"), "en");
  assert.equal(negotiateLocale("bs-BA,bs;q=0.9"), "bs");
  // Neighbouring languages read Bosnian; unknown languages get English.
  assert.equal(negotiateLocale("hr-HR"), "bs");
  assert.equal(negotiateLocale("sr-Latn-RS"), "bs");
  assert.equal(negotiateLocale("fr-FR,fr;q=0.9"), "en");
  assert.equal(negotiateLocale("fr-FR,de;q=0.5"), "de");
  assert.equal(negotiateLocale("en;q=0.4,tr;q=0.8"), "tr");
  assert.equal(negotiateLocale("de;q=0,en"), "en");
  // No header at all (crawlers, scripts) keeps the source language.
  assert.equal(negotiateLocale(null), "bs");
  assert.equal(negotiateLocale(""), "bs");
});

test("a language chosen by hand wins over the device, an unknown cookie does not", () => {
  assert.equal(resolveLocale("ar", "de-DE"), "ar");
  assert.equal(resolveLocale("xx", "de-DE"), "de");
  assert.equal(resolveLocale(undefined, "tr"), "tr");
});

test("translation fills values and plural words, and falls back to Bosnian text", () => {
  assert.equal(translate("bs", "Otvori {title}", { title: "Pekara" }), "Otvori Pekara");
  assert.equal(translate("en", "{count} recenzija", { count: 1 }), "1 review");
  assert.equal(translate("en", "{count} recenzija", { count: 5 }), "5 reviews");
  const arabic = [1, 5, 28, 70, 100].map((count) =>
    translate("ar", "{count} djelatnosti", { count }),
  );
  assert.deepEqual(arabic, [
    "1 نشاط تجاري",
    "5 أنشطة تجارية",
    "28 نشاط تجاري",
    "70 نشاط تجاري",
    "100 نشاط تجاري",
  ]);
  assert.equal(translate("de", "Ovaj tekst nije u katalogu"), "Ovaj tekst nije u katalogu");
});

test("each text is translated in exactly one catalog area", () => {
  const seen = new Map(shellTexts.map((text) => [text, "shell"]));
  const twice: string[] = [];
  for (const [area, messages] of Object.entries(catalogAreas))
    for (const text of Object.keys(messages)) {
      if (seen.has(text)) twice.push(`${JSON.stringify(text)} in ${seen.get(text)} and ${area}`);
      seen.set(text, area);
    }
  assert.deepEqual(twice, []);
});

test("every marked interface text has all four translations with the same placeholders", () => {
  const names = (text: string) =>
    [...new Set([...text.matchAll(/\{(\w+)(?:\|[^}]*)?\}/g)].map((match) => match[1]))].sort();
  const problems: string[] = [];
  for (const [text, files] of sourceTexts()) {
    const entry = catalog[text];
    if (!entry) {
      problems.push(`missing: ${JSON.stringify(text)} (${files[0]})`);
      continue;
    }
    for (const [locale, value] of Object.entries(entry)) {
      if (!value.trim()) problems.push(`empty ${locale}: ${JSON.stringify(text)}`);
      else if (names(value).join() !== names(text).join())
        problems.push(`placeholders ${locale}: ${JSON.stringify(text)}`);
    }
  }
  assert.deepEqual(problems, []);
});

test("the root error page's own texts equal the catalogue", async () => {
  const { errorMessages } = await import("../src/lib/i18n/error-messages");
  const { catalog } = await import("../src/lib/i18n/catalog");
  for (const [locale, messages] of Object.entries(errorMessages))
    for (const [text, translated] of Object.entries(messages ?? {}))
      assert.equal(translated, catalog[text]?.[locale as "en"], `${locale}: ${text}`);
});
