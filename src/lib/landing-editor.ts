import { type Locale, locales } from "./i18n/locales";

/**
 * The landing page as the owner edits it (canvas "AhiBizz uređivač naslovne", 2026-12-08): the
 * order of the sections, which are hidden, each one's width, background, spacing and motion, and
 * the texts he changed with their translations. Everything else on the page stays as built.
 */
export const landingEditorPath = "/administracija/naslovna";
export const landingPreviewPath = "/pregled-naslovne";

export const landingSectionIds = [
  "hero",
  "about",
  "features",
  "categories",
  "why",
  "steps",
  "sisters",
  "dot",
  "memberships",
  "community",
  "faq",
  "closing",
] as const;
export type LandingSectionId = (typeof landingSectionIds)[number];

/** The names in the editor (administration, Bosnian only). */
export const landingSectionNames: Record<LandingSectionId, string> = {
  hero: "Naslovni dio",
  about: "Šta je AhiBizz?",
  features: "Šta dobijaš",
  categories: "Kategorije",
  why: "Zašto AhiBizz",
  steps: "Kako radi",
  sisters: "Za sestre",
  dot: "AhiDot",
  memberships: "Članarine",
  community: "AHI zajednica",
  faq: "Često pitate",
  closing: "Završni poziv",
};

export const landingWidths = ["narrow", "medium", "full"] as const;
export const landingBackgrounds = ["theme", "soft"] as const;
export const landingMotions = ["built", "none"] as const;
/** Sections drawn across the whole screen: their width is not the owner's to change. */
export const fullBleedSections: readonly LandingSectionId[] = ["steps"];

export type LandingSection = {
  id: LandingSectionId;
  hidden: boolean;
  width: (typeof landingWidths)[number];
  background: (typeof landingBackgrounds)[number];
  motion: (typeof landingMotions)[number];
};

export type TranslatedLocale = Exclude<Locale, "bs">;
export const translatedLocales = locales.filter((l): l is TranslatedLocale => l !== "bs");

/** A translation: `checked` once the owner confirmed it, `manual` when he wrote it himself. */
export type LandingTranslation = { text: string; checked: boolean; manual: boolean };
/** A text he changed, keyed by the built Bosnian text it replaces. */
export type LandingText = {
  bs: string;
  translations: Partial<Record<TranslatedLocale, LandingTranslation>>;
};

export type LandingDoc = { sections: LandingSection[]; texts: Record<string, LandingText> };

export function defaultLandingDoc(): LandingDoc {
  return {
    sections: landingSectionIds.map((id) => ({
      id,
      hidden: false,
      width: "medium",
      background: "theme",
      motion: "built",
    })),
    texts: {},
  };
}

const textLimit = 1200;
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const one = <T extends string>(options: readonly T[], value: unknown): T => {
  if (typeof value !== "string" || !(options as readonly string[]).includes(value))
    throw new Error("invalid");
  return value as T;
};
const text = (value: unknown): string => {
  if (typeof value !== "string") throw new Error("invalid");
  const clean = value.trim();
  if (!clean || clean.length > textLimit) throw new Error("invalid");
  return clean;
};

/** Every placeholder ({name}, {count|…|…}) a text carries: a change must keep the same set. */
export function placeholders(value: string): string[] {
  return [...value.matchAll(/\{(\w+)(?:\|[^}]*)?\}/g)].map((m) => m[1] as string).sort();
}
export const samePlaceholders = (a: string, b: string) =>
  placeholders(a).join(",") === placeholders(b).join(",");

/**
 * A stored or sent document, checked whole: every section once, known options only, texts
 * within limits that keep the built text's placeholders. Throws on anything else.
 */
export function parseLandingDoc(value: unknown): LandingDoc {
  if (!record(value) || !Array.isArray(value.sections) || !record(value.texts))
    throw new Error("invalid");
  const seen = new Set<string>();
  const sections = value.sections.map((item): LandingSection => {
    if (!record(item)) throw new Error("invalid");
    const id = one(landingSectionIds, item.id);
    if (seen.has(id)) throw new Error("invalid");
    seen.add(id);
    if (typeof item.hidden !== "boolean") throw new Error("invalid");
    return {
      id,
      hidden: item.hidden,
      width: one(landingWidths, item.width),
      background: one(landingBackgrounds, item.background),
      motion: one(landingMotions, item.motion),
    };
  });
  if (seen.size !== landingSectionIds.length) throw new Error("invalid");
  const entries = Object.entries(value.texts);
  if (entries.length > 400) throw new Error("invalid");
  const texts: Record<string, LandingText> = {};
  for (const [key, entry] of entries) {
    if (!key || key.length > textLimit || !record(entry) || !record(entry.translations))
      throw new Error("invalid");
    const bs = text(entry.bs);
    if (!samePlaceholders(key, bs)) throw new Error("invalid");
    const translations: LandingText["translations"] = {};
    for (const [locale, item] of Object.entries(entry.translations)) {
      const l = one(translatedLocales, locale);
      if (!record(item) || typeof item.checked !== "boolean" || typeof item.manual !== "boolean")
        throw new Error("invalid");
      const translated = text(item.text);
      if (!samePlaceholders(key, translated)) throw new Error("invalid");
      translations[l] = { text: translated, checked: item.checked, manual: item.manual };
    }
    texts[key] = { bs, translations };
  }
  return { sections, texts };
}

/** What a visitor in `locale` reads in place of the built texts. */
export function landingOverrides(doc: LandingDoc, locale: Locale): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(doc.texts)) {
    const shown = locale === "bs" ? entry.bs : entry.translations[locale]?.text;
    // A text whose translation failed keeps the built translation in that language.
    if (shown) out[key] = shown;
  }
  return out;
}

/** Texts with a translation the owner has not confirmed yet, counted per text. */
export function uncheckedTexts(doc: LandingDoc): number {
  return Object.values(doc.texts).filter((entry) =>
    translatedLocales.some((l) => !entry.translations[l]?.checked),
  ).length;
}
