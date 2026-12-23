import assert from "node:assert/strict";
import test from "node:test";
import {
  type DraftState,
  draftWords,
  landingChanges,
  oneAtATime,
} from "../src/components/landing-editor/draft";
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
  assert.equal(accentProblem("#0a6e4b", "light"), null, "the built light accent");
  assert.equal(accentProblem("#3ccb8f", "dark"), null, "the built dark accent");
  assert.match(accentProblem("#3ccb8f", "light") ?? "", /pozadine/);
  assert.match(accentProblem("#0a6e4b", "dark") ?? "", /pozadine/);
  assert.match(accentProblem("red", "light") ?? "", /#1a2b3c/);
  assert.equal(onAccent("#0a6e4b"), "#ffffff");
  assert.equal(onAccent("#3ccb8f"), "#0b0d10");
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

test("where the draft stands is always said, the most pressing first", () => {
  const live: DraftState = {
    busy: null,
    conflict: false,
    unsaved: false,
    changed: false,
    savedAt: null,
  };
  assert.equal(draftWords(live), "Sve je objavljeno");
  const draft = { ...live, changed: true };
  assert.equal(draftWords(draft), "Nacrt nije objavljen");
  const saved = { ...draft, savedAt: new Date("2026-12-23T13:30:00Z") };
  assert.equal(draftWords(saved), "Nacrt sačuvan u 14:30, nije objavljen");
  const typing = { ...saved, unsaved: "Naslovni dio" };
  assert.equal(draftWords(typing), "Nije sačuvano: Naslovni dio");
  assert.equal(draftWords({ ...saved, unsaved: true }), "Nije sačuvano");
  assert.equal(draftWords({ ...typing, conflict: true }), "Postoji novija verzija");
  assert.equal(draftWords({ ...typing, conflict: true, busy: "save" }), "Čuvam…");
  assert.equal(draftWords({ ...typing, busy: "publish" }), "Objavljujem…");
});

test("writes go out one at a time, each on what the one before it left behind", async () => {
  type State = { revision: number };
  const sentOn: number[] = [];
  const inTurn = oneAtATime<State>({ revision: 4 });
  const write = (answer: "taken" | "refused" | "lost") =>
    inTurn<{ ok: true; state: State } | { ok: false }>(
      async ({ revision }) => {
        sentOn.push(revision);
        await new Promise((resolve) => setImmediate(resolve));
        if (answer === "lost") throw new Error("offline");
        return answer === "taken" ? { ok: true, state: { revision: revision + 1 } } : { ok: false };
      },
      { ok: false },
    );
  const turns = await Promise.all([
    write("taken"),
    write("refused"),
    write("lost"),
    write("taken"),
  ]);
  assert.deepEqual(sentOn, [4, 5, 5, 5]);
  assert.deepEqual(
    turns.map(({ reply }) => reply.ok),
    [true, false, false, true],
  );
  assert.deepEqual(turns[3], {
    before: { revision: 5 },
    reply: { ok: true, state: { revision: 6 } },
  });
});

test("before publishing everything that changes for visitors is named", () => {
  const live = defaultLandingDoc();
  assert.deepEqual(landingChanges(structuredClone(live), live), []);
  const draft = structuredClone(live);
  for (const section of draft.sections) {
    if (section.id === "about") section.width = "full";
    if (section.id === "faq") section.hidden = true;
  }
  draft.sections.push(...draft.sections.splice(0, 1));
  for (const text of ["a", "b", "c", "d", "e"])
    draft.texts[text] = { bs: "novo", translations: {} };
  draft.images = { "/preview/service.webp": "prva", "/preview/cafe.webp": "druga" };
  draft.theme = { light: "#1d4ed8", dark: null };
  assert.deepEqual(landingChanges(draft, live), [
    "Novi redoslijed dijelova",
    "Novi izgled: Šta je AhiBizz?",
    "Sakriveno: Često pitate",
    "5 tekstova",
    "2 slike",
    "Boja isticanja",
  ]);
  assert.ok(landingChanges(live, draft).includes("Ponovo vidljivo: Često pitate"));
});
