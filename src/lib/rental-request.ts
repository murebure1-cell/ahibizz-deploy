import { localInstant } from "./booking-time";
import { intlLocale, type Locale } from "./i18n/locales";

/**
 * "2026-11-27T09:00" on the clock of the business, as an instant. Null for anything else, and
 * for an hour that does not exist there (the night the clocks move forward).
 */
export function rentalInstant(value: string, zone: string): string | null {
  const match = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)$/.exec(value);
  return match?.[1] ? localInstant(match[1], Number(match[2]) * 60 + Number(match[3]), zone) : null;
}

/** "12.–14. 12.": a stretch of calendar days, short. */
export function dayRange(first: string, last: string, locale: Locale): string {
  const day = (value: string) => Number(value.slice(8));
  const month = (value: string) => Number(value.slice(5, 7));
  if (locale === "bs") {
    if (first === last) return `${day(first)}. ${month(first)}.`;
    return first.slice(0, 7) === last.slice(0, 7)
      ? `${day(first)}.–${day(last)}. ${month(last)}.`
      : `${day(first)}. ${month(first)}.–${day(last)}. ${month(last)}.`;
  }
  const format = new Intl.DateTimeFormat(`${intlLocale[locale]}-u-ca-gregory-nu-latn`, {
    day: "numeric",
    month: "numeric",
    timeZone: "UTC",
  });
  const date = (value: string) => new Date(`${value}T12:00:00Z`);
  return first === last
    ? format.format(date(first))
    : `${format.format(date(first))} – ${format.format(date(last))}`;
}
