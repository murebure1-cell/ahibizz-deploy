import assert from "node:assert/strict";
import test from "node:test";
import { overridingTranslator } from "../src/lib/i18n/translate-catalog";
import {
  accentProblem,
  contrast,
  defaultLandingDoc,
  landingOverrides,
  landingSectionIds,
  landingThemeCss,
  onAccent,
  parseLandingDoc,
  samePlaceholders,
  uncheckedTexts,
} from "../src/lib/landing-editor";
import { landingSectionTexts, readTranslations } from "../src/server/landing-content";

const key = "Djelatnosti muslimana i muslimanki, na jednom mjestu.";

test("a landing document has every section once, with known options only", () => {
  const doc = defaultLandingDoc();
  assert.deepEqual(parseLandingDoc(doc), doc);
  assert.deepEqual(
    doc.sections.map((s) => s.id),
    [...landingSectionIds],
  );
  // The built order is the fifth version's prototype, top to bottom (owner, 2026-12-11: "1:1").
  assert.deepEqual(
    [...landingSectionIds],
    [
      "hero",
      "about",
      "features",
      "categories",
      "why",
      "sisters",
      "steps",
      "dot",
      "memberships",
      "faq",
      "community",
      "closing",
    ],
  );
  const twice = { ...doc, sections: [...doc.sections.slice(1), doc.sections[1]] };
  assert.throws(() => parseLandingDoc(twice));
  assert.throws(() => parseLandingDoc({ ...doc, sections: doc.sections.slice(1) }));
  const wide = structuredClone(doc);
  (wide.sections[0] as { width: string }).width = "huge";
  assert.throws(() => parseLandingDoc(wide));
  assert.throws(() => parseLandingDoc({ ...doc, texts: { [key]: { bs: " ", translations: {} } } }));
});

test("a changed text keeps the built text's placeholders, in every language", () => {
  const built = "{count} recenzija";
  assert.equal(samePlaceholders(built, "{count} ocjena"), true);
  assert.equal(samePlaceholders(built, "ocjene"), false);
  const doc = defaultLandingDoc();
  assert.throws(() =>
    parseLandingDoc({ ...doc, texts: { [built]: { bs: "ocjene", translations: {} } } }),
  );
  assert.throws(() =>
    parseLandingDoc({
      ...doc,
      texts: {
        [built]: {
          bs: "{count} ocjena",
          translations: { en: { text: "reviews", checked: false, manual: false } },
        },
      },
    }),
  );
});

test("visitors read his text in their language; a missing translation keeps the built one", () => {
  const doc = parseLandingDoc({
    ...defaultLandingDoc(),
    texts: {
      [key]: {
        bs: "Novi naslov.",
        translations: { en: { text: "New heading.", checked: false, manual: false } },
      },
    },
  });
  assert.deepEqual(landingOverrides(doc, "bs"), { [key]: "Novi naslov." });
  assert.deepEqual(landingOverrides(doc, "en"), { [key]: "New heading." });
  assert.deepEqual(landingOverrides(doc, "de"), {});
  assert.equal(uncheckedTexts(doc), 1);
  const t = overridingTranslator("en", landingOverrides(doc, "en"));
  assert.equal(t(key), "New heading.");
  assert.notEqual(t("Kategorije"), "Kategorije", "other texts keep the catalog translation");
  const counted = overridingTranslator("bs", { "{count} recenzija": "{count} ocjena" });
  assert.equal(counted("{count} recenzija", { count: 5 }), "5 ocjena");
});

test("each section offers its own built texts, and the model's answer is checked", () => {
  assert.deepEqual(
    landingSectionTexts.hero.find((field) => field.key === key),
    { key, label: "Naslov" },
  );
  for (const id of landingSectionIds) assert.ok(Array.isArray(landingSectionTexts[id]));
  assert.ok(landingSectionTexts.faq.length > 4);
  assert.deepEqual(readTranslations('{"en":" Hi ","de":"","tr":7,"ar":"مرحبا"}'), {
    en: "Hi",
    ar: "مرحبا",
  });
  assert.deepEqual(readTranslations("not json"), {});
});

test("an accent colour is kept only when the page and its buttons stay readable", () => {
  assert.equal(Math.round(contrast("#ffffff", "#000000")), 21);
  assert.equal(accentProblem("#0e6b60", "light"), null, "the built light accent");
  assert.equal(accentProblem("#7be3b7", "dark"), null, "the built dark accent");
  assert.match(accentProblem("#7be3b7", "light") ?? "", /pozadine/);
  assert.match(accentProblem("#0e6b60", "dark") ?? "", /pozadine/);
  assert.match(accentProblem("red", "light") ?? "", /#1a2b3c/);
  assert.equal(onAccent("#0e6b60"), "#ffffff");
  assert.equal(onAccent("#7be3b7"), "#0b0d10");
  assert.equal(landingThemeCss({ light: null, dark: null }), "");
  const css = landingThemeCss({ light: "#1d4ed8", dark: null });
  assert.match(css, /^\[data-landing-theme\]\{--ui-accent:#1d4ed8;/);
  assert.doesNotMatch(css, /data-theme="dark"/);
  const doc = defaultLandingDoc();
  assert.throws(() => parseLandingDoc({ ...doc, theme: { light: "#9be7c4", dark: null } }));
  assert.throws(() => parseLandingDoc({ ...doc, theme: { light: "#1d4ed8;}body{", dark: null } }));
  assert.throws(() => parseLandingDoc({ ...doc, images: { "/preview/a.webp": "not-an-id" } }));
  const old = { sections: doc.sections, texts: {} };
  assert.deepEqual(parseLandingDoc(old), doc, "a document saved before pictures and colours");
});
