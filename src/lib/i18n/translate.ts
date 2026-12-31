import type { Locale } from "./locales";

export type Vars = Record<string, string | number>;
export type Translate = (text: string, vars?: Vars) => string;

/**
 * Marks Bosnian text kept in data (menus, option lists) so the catalog check finds it.
 * The text is translated where it is shown, with t(text).
 */
export function msg<const T extends string>(text: T): T {
  return text;
}

const plurals = new Map<Locale, Intl.PluralRules>();

// {name} inserts a value; {count|one|other} picks a word by the language's plural rule. Arabic uses
// the plural only after 2 to 10; 11 and more take the singular again ("28 مدينة").
function fill(locale: Locale, text: string, vars?: Vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g, (whole, name: string, one, other) => {
    if (!(name in vars)) return whole;
    if (one === undefined) return String(vars[name]);
    let rules = plurals.get(locale);
    if (!rules) {
      rules = new Intl.PluralRules(locale);
      plurals.set(locale, rules);
    }
    const rule = rules.select(Number(vars[name]));
    const single = locale === "ar" ? rule !== "two" && rule !== "few" : rule === "one";
    return single ? one : other;
  });
}

/**
 * Bosnian has three count forms (1 recenzija, 2 recenzije, 5 recenzija). Pick the Bosnian key
 * here; each translation then uses its own {count|…} plural.
 */
export function bosnianForm<T extends string>(count: number, one: T, few: T, other: T): T {
  const last = count % 10;
  const teen = count % 100;
  if (last === 1 && teen !== 11) return one;
  if (last >= 2 && last <= 4 && (teen < 12 || teen > 14)) return few;
  return other;
}

/** One language's messages: the built Bosnian text → its translation (catalog.ts, per locale). */
export type LocaleMessages = Readonly<Record<string, string>>;

/**
 * A translator from one language's messages, without the whole catalogue: what the browser gets
 * (the visitor's language only; Bosnian needs none). The owner's own texts (the landing editor)
 * replace the built ones.
 */
export function messagesTranslator(
  locale: Locale,
  messages: LocaleMessages | null,
  overrides?: Readonly<Record<string, string>>,
): Translate {
  return (text, vars) => {
    if (overrides && Object.hasOwn(overrides, text))
      return fill(locale, overrides[text] as string, vars);
    if (locale === "bs" || !messages) return fill(locale, text, vars);
    return fill(locale, Object.hasOwn(messages, text) ? (messages[text] as string) : text, vars);
  };
}

/** Bosnian, the language the code is written in: no messages needed. */
export const bosnian: Translate = messagesTranslator("bs", null);
