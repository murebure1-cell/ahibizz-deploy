import { type ListView, listViewQuery, readListView } from "./admin-list";
import { contentPaths } from "./admin-navigation";
import { numbers } from "./admin-today";
import { type Locale, locales } from "./i18n/locales";
import { placeholders, type TranslatedLocale, translatedLocales } from "./landing-editor";

/**
 * "Prijevodi" and "Pitanja i odgovori": the words of the website, changed by the administration
 * without a release (content_text, 0135). The built words stay in the catalogue
 * (src/lib/i18n/catalog.ts); only the changed ones are kept beside them.
 */
export type TextWords = Partial<Record<Locale, string>>;
export type ContentText = {
  /** The words in the code; the Bosnian ones name the text. */
  built: Record<Locale, string>;
  /** The changed ones. A translation kept as built says that it holds for the new Bosnian too. */
  changed: TextWords;
  /** Goes back with a save, so a change made meanwhile is not written over. */
  updatedAt: string | null;
};

/** What the website says now, in every language. */
export const wordsNow = ({ built, changed }: ContentText): Record<Locale, string> => ({
  ...built,
  ...changed,
});

/** The languages that still say the old thing: the Bosnian changed and they did not. */
export const leftBehind = (changed: TextWords): TranslatedLocale[] =>
  changed.bs === undefined
    ? []
    : translatedLocales.filter((locale) => changed[locale] === undefined);

export const contentTextLimit = 1200;
// The two forms the translator fills in (i18n/translate.ts): {name} and {count|one|other}.
const place = /\{\w+(?:\|[^|{}]*\|[^{}]*)?\}/g;
const names = (words: string) => [...new Set(placeholders(words))].join(", ");

/** Why these words cannot stand in place of the built ones; null when they can. */
export function wordsProblem(source: string, words: string): string | null {
  if (words.length > contentTextLimit) return "Tekst je predug: najviše 1.200 znakova.";
  if (/(?!\n)[\p{Cc}\p{Cs}]/u.test(words)) return "Tekst sadrži znak koji se ne može prikazati.";
  if (names(words) !== names(source) || /[{}]/.test(words.replace(place, "")))
    return names(source)
      ? `Vitičaste zagrade moraju ostati: ${names(source)
          .split(", ")
          .map((name) => `{${name}}`)
          .join(", ")}.`
      : "Ovaj tekst ne može imati vitičaste zagrade.";
  return null;
}

/**
 * What is kept of the words sent for a text: an empty field and the built words change nothing.
 * `hold` says that the translations left as built hold for the changed Bosnian too.
 */
export function changedWords(
  built: Record<Locale, string>,
  sent: Record<Locale, string>,
  hold: boolean,
): TextWords {
  const kept: TextWords = {};
  // Bosnian comes first in `locales`, so the others know whether it changed.
  for (const locale of locales) {
    const words = sent[locale].trim();
    if (words && words !== built[locale]) kept[locale] = words;
    else if (hold && kept.bs !== undefined) kept[locale] = built[locale];
  }
  return kept;
}

export const textFilters = {
  svi: "Svi",
  izmijenjeni: "Izmijenjeni",
  "bez-prijevoda": "Bez prijevoda",
} as const;
export type TextFilter = keyof typeof textFilters;
export const textFilterIds = Object.keys(textFilters) as TextFilter[];

export const textsPerPage = 30;
export type TextView = ListView<TextFilter>;
export const readTextView = (params: URLSearchParams): TextView =>
  readListView(params, textFilters, "svi");
export const textViewQuery = (view: TextView) => listViewQuery(view, "svi");
export function textListPath(view: TextView): string {
  const query = textViewQuery(view);
  return `${contentPaths.translations}${query ? `?${query}` : ""}`;
}

export type TextPage = { rows: ContentText[]; counts: Record<TextFilter, number> };
export function readTextPage(value: unknown): TextPage {
  const page = (value ?? {}) as TextPage;
  numbers(page.counts, textFilterIds);
  if (!Array.isArray(page.rows)) throw new Error("Invalid texts");
  return page;
}

/** One question of the help page with its answer, under the topic's name. */
export type HelpText = { id: string; label: string; question: ContentText; answer: ContentText };
export function readHelpTexts(value: unknown): HelpText[] {
  if (!Array.isArray(value)) throw new Error("Invalid help texts");
  return value;
}
