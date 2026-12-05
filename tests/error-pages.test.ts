import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { catalog } from "../src/lib/i18n/catalog";
import { errorPageLocale, isRtl, locales } from "../src/lib/i18n/locales";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("a page that fails shows the drawn error screen with a retry and support", () => {
  for (const file of ["app/error.tsx", "app/global-error.tsx"]) {
    const source = read(file);
    // Error boundaries are client components; Next hands them `retry` (16.4).
    assert.match(source, /^"use client";/, file);
    assert.match(source, /onClick=\{\(\) => retry\(\)\}/, file);
    assert.match(source, /href="\/pomoc#kontakt"/, file);
    for (const text of [
      "Nešto nije u redu",
      "Nismo uspjeli učitati stranicu. Tvoji podaci su sigurni.",
      "Pokušaj ponovo",
      "Piši podršci",
    ])
      assert.ok(source.includes(`t("${text}")`), `${file}: ${text}`);
  }
  // The root layout is gone when global-error shows: it brings its own document and styles.
  const global = read("app/global-error.tsx");
  assert.match(global, /<html lang=\{locale\}/);
  assert.match(global, /import "\.\/globals\.css";/);
  assert.match(global, /localeCookie/);
});

test("global errors use the manual language, then device preferences, then Bosnian", () => {
  for (const locale of locales) {
    assert.equal(errorPageLocale(locale, ["tr", "de"]), locale);
    assert.equal(errorPageLocale(undefined, ["fr-FR", locale]), locale);
  }
  assert.equal(isRtl(errorPageLocale("invalid", ["ar-SA", "de-DE"])), true);
  assert.equal(errorPageLocale(undefined, ["fr-FR"]), "bs");
  assert.equal(errorPageLocale(undefined, []), "bs");
});

test("an address that is no page shows 'Stranica ne postoji' with a way home", () => {
  const source = read("app/not-found.tsx");
  assert.match(source, /generateMetadata = titled\("Stranica ne postoji"\)/);
  for (const text of [
    "Stranica ne postoji",
    "Link je možda star ili je djelatnost uklonjena.",
    "Na početnu",
    "Pretraži AhiBizz",
  ])
    assert.ok(source.includes(`t("${text}")`), text);
  // While the app is closed nothing leads into it: home is the landing page, no search.
  assert.match(source, /const home = closed \? "\/" : homePath;/);
  assert.match(source, /closed \? \(/);
});

test("the status screens use tokens only and are translated into every language", () => {
  const css = read("components/status-screen.module.css");
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i);
  for (const text of [
    "Nešto nije u redu",
    "Nismo uspjeli učitati stranicu. Tvoji podaci su sigurni.",
    "Stranica ne postoji",
    "Link je možda star ili je djelatnost uklonjena.",
    "Na početnu",
    "Pretraži AhiBizz",
  ])
    for (const locale of ["en", "de", "ar", "tr"] as const)
      assert.ok(catalog[text]?.[locale]?.trim(), `${locale}: ${text}`);
});
