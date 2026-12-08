import { catalog } from "./catalog";
import type { Locale } from "./locales";
import { type LocaleMessages, messagesTranslator, type Translate, type Vars } from "./translate";

/*
 * The whole catalogue, for the server: pages, mails and metadata. The browser never imports this
 * module; it gets one language's messages through LocaleProvider (localeMessages below).
 */
const byLocale = new Map<Locale, LocaleMessages>();

/** One language's messages, built once per language. */
export function localeMessages(locale: Locale): LocaleMessages | null {
  if (locale === "bs") return null;
  let messages = byLocale.get(locale);
  if (!messages) {
    messages = Object.fromEntries(
      Object.entries(catalog).map(([text, entry]) => [text, entry[locale]]),
    );
    byLocale.set(locale, messages);
  }
  return messages;
}

export function translator(locale: Locale): Translate {
  return messagesTranslator(locale, localeMessages(locale));
}

export function translate(locale: Locale, text: string, vars?: Vars) {
  return translator(locale)(text, vars);
}

/** A translator where the owner's own texts (the landing editor) replace the built ones. */
export function overridingTranslator(locale: Locale, overrides: Record<string, string>): Translate {
  return messagesTranslator(locale, localeMessages(locale), overrides);
}
