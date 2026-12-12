import type { Locale } from "../../lib/i18n/locales";
import { bosnianForm, msg, type Translate } from "../../lib/i18n/translate";
import { localNumber } from "../../lib/number-format";

/** "120 kredita": a balance of Ahi credits in the visitor's language and number forms. */
export function creditCount(t: Translate, locale: Locale, count: number): string {
  return t(
    bosnianForm(count, msg("{count} kredit"), msg("{count} kredita"), msg("{count} kredita")),
    { count: localNumber(locale, count) },
  );
}

/** The balance an overview reports: a count, or "unlimited" for the founder. */
export function creditBalance(
  t: Translate,
  locale: Locale,
  credits: number | "unlimited" | undefined,
): string | undefined {
  if (credits === undefined) return undefined;
  return credits === "unlimited" ? "∞" : creditCount(t, locale, credits);
}
