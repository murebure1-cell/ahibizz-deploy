import { type Locale, locales } from "./i18n/locales";

/**
 * The landing page as the owner edits it (canvas "AhiBizz uređivač naslovne", 2026-12-08): the
 * order of the sections, which are hidden, each one's width, background, spacing and motion, and
 * the texts he changed with their translations. Everything else on the page stays as built.
 */
export const landingEditorPath = "/administracija/naslovna";
export const landingPreviewPath = "/pregled-naslovne";

/**
 * The sections in the order the page is built in: the fifth version's prototype ("Web i ulaz",
 * owner 2026-12-11: "1:1"), top to bottom. A document he saved keeps his own order; this one is
 * the start and what "Vrati na izgrađeno" goes back to.
 */
export const landingSectionIds = [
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

/** His accent colour for the landing page, per theme; null keeps the built one. */
export type LandingTheme = { light: string | null; dark: string | null };

export type LandingDoc = {
  sections: LandingSection[];
  texts: Record<string, LandingText>;
  /** A picture he put in place of a built sample photo: built path → landing_image id. */
  images: Record<string, string>;
  theme: LandingTheme;
};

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
    images: {},
    theme: { light: null, dark: null },
  };
}

export const landingImageUrl = (id: string) => `/api/naslovna/slika/${id}`;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/*
 * The accent colour he may choose (canvas board "Tema"): checked against the page it stands on
 * and the text it carries, 4.5 : 1 at least (WCAG AA), so the landing page stays readable.
 */
const pages = { light: "#f6f5f2", dark: "#090b0e" } as const;
const darkText = "#0b0d10";
const hexPattern = /^#[0-9a-f]{6}$/;
function luminance(hex: string) {
  const channel = (at: number) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
/** The text on a button of this colour: white or near-black, whichever reads better. */
export const onAccent = (hex: string) =>
  contrast(hex, "#ffffff") >= contrast(hex, darkText) ? "#ffffff" : darkText;
/** Why a colour cannot be the accent on this theme's page, or null when it can. */
export function accentProblem(hex: string, theme: keyof typeof pages): string | null {
  if (!hexPattern.test(hex)) return "Boja mora biti u obliku #1a2b3c.";
  if (contrast(hex, pages[theme]) < 4.5) return "Premalo se razlikuje od pozadine stranice.";
  if (contrast(hex, onAccent(hex)) < 4.5) return "Tekst na dugmetu te boje se ne bi mogao čitati.";
  return null;
}
/** The landing page's accent tokens for his colours, scoped to the landing page. */
export function landingThemeCss(theme: LandingTheme): string {
  const tokens = (hex: string, mix: string) =>
    `--ui-accent:${hex};--ui-accent-hover:color-mix(in srgb,${hex} 86%,${mix});--ui-accent-text:${hex};--ui-accent-soft:color-mix(in srgb,${hex} 14%,var(--ui-screen));--ui-accent-border:color-mix(in srgb,${hex} 45%,var(--ui-screen));--ui-on-accent:${onAccent(hex)};`;
  let css = "";
  if (theme.light) css += `[data-landing-theme]{${tokens(theme.light, "#000")}}`;
  if (theme.dark)
    css += `:root[data-theme="dark"] [data-landing-theme]{${tokens(theme.dark, "#fff")}}`;
  if (theme.dark) css += `[data-landing-theme]{--ui-ink-accent:${theme.dark};}`;
  return css;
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
  // Documents saved before pictures and colours existed have neither.
  const images: Record<string, string> = {};
  for (const [key, id] of Object.entries(record(value.images) ? value.images : {})) {
    if (!key.startsWith("/") || key.length > 200 || typeof id !== "string" || !uuidPattern.test(id))
      throw new Error("invalid");
    images[key] = id;
  }
  const rawTheme = record(value.theme) ? value.theme : {};
  const theme: LandingTheme = { light: null, dark: null };
  for (const mode of ["light", "dark"] as const) {
    const hex = rawTheme[mode];
    if (hex === undefined || hex === null) continue;
    if (typeof hex !== "string" || accentProblem(hex, mode)) throw new Error("invalid");
    theme[mode] = hex;
  }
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
  return { sections, texts, images, theme };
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
