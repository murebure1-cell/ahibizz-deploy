import { intlLocale, type Locale } from "./i18n/locales";

type Options = { minimumFractionDigits?: number; maximumFractionDigits?: number };
const formats = new Map<string, Intl.NumberFormat>();
/** Making a formatter costs far more than using it, and a page shows hundreds of numbers. */
function numberFormat(tag: string, options: Options) {
  const key = `${tag} ${options.minimumFractionDigits} ${options.maximumFractionDigits}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(tag, { maximumFractionDigits: 2, ...options });
    formats.set(key, format);
  }
  return format;
}

/**
 * Bosnian number formatting (1.234,56) that does not depend on the runtime having
 * Bosnian ICU data. Some browsers and Node builds silently fall back to English (1,234.56).
 */
export function bosnianNumber(value: number, options: Options = {}): string {
  if (!Number.isFinite(value)) return "–";
  return numberFormat("en-US", options)
    .formatToParts(value)
    .map(({ type, value: part }) => (type === "group" ? "." : type === "decimal" ? "," : part))
    .join("");
}

/** Number in the reader's interface language, with Latin digits everywhere. */
export function localNumber(locale: Locale, value: number, options: Options = {}): string {
  if (locale === "bs") return bosnianNumber(value, options);
  if (!Number.isFinite(value)) return "–";
  return numberFormat(`${intlLocale[locale]}-u-nu-latn`, options).format(value);
}

/** Drop-in replacement for `new Intl.NumberFormat("bs-BA", options)` where only `.format` is used. */
export function bosnianFormatter(options: Options = {}) {
  return { format: (value: number) => bosnianNumber(value, options) };
}
