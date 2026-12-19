import { intlLocale, type Locale } from "./i18n/locales";

const defaultTimeZone = "Europe/Sarajevo";

/** Stable Bosnian presentation, independent of the browser locale and timezone. */
export function accountDate(value: string | Date, timeZone = defaultTimeZone) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-nu-latn", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.day}. ${parts.month}. ${parts.year}.`;
}

/**
 * The same date where it ends a sentence that brings its own full stop ("… do 27. 12. 2026."):
 * without the date's last full stop, so the sentence does not end with two.
 */
export function accountDateInSentence(value: string | Date, timeZone = defaultTimeZone) {
  const written = accountDate(value, timeZone);
  return written.endsWith(".") ? written.slice(0, -1) : written;
}

export function bosnianDateTime(value: string | Date, timeZone = defaultTimeZone) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const time = new Intl.DateTimeFormat("en-GB-u-nu-latn", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(date);
  return `${accountDate(date, timeZone)} ${time}`;
}

/** Date in the reader's interface language; Bosnian keeps the stable form above. */
export function localDate(value: string | Date, locale: Locale, timeZone = defaultTimeZone) {
  if (locale === "bs") return accountDate(value, timeZone);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return new Intl.DateTimeFormat(`${intlLocale[locale]}-u-nu-latn`, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(date);
}

/** The calendar day of a moment in a time zone, as a number that grows by one a day. */
function dayNumber(date: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-nu-latn", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      weekday: "short",
      timeZone,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    year,
    month,
    day,
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday ?? ""),
    number: Math.round(Date.UTC(year, month - 1, day) / 86_400_000),
  };
}

const bosnianWeekdays = ["ned", "pon", "uto", "sri", "čet", "pet", "sub"];

/**
 * A moment told as shortly as a list allows, counted in whole calendar days back from `now`:
 * today is "danas" (or the time, which the caller shows instead), yesterday "jučer", the last
 * week a weekday, this year day and month, and before that the whole date. `heading` asks for
 * the form that stands alone over a day of messages: "Danas", "Jučer" or the whole date.
 */
export function recentDay(
  value: string | Date,
  now: Date,
  locale: Locale,
  { heading = false, timeZone = defaultTimeZone }: { heading?: boolean; timeZone?: string } = {},
): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const then = dayNumber(date, timeZone);
  const today = dayNumber(now, timeZone);
  const back = today.number - then.number;
  const tag = `${intlLocale[locale]}-u-nu-latn`;
  if (back === 0 || back === 1) {
    // Bosnian words are written here: not every browser carries Bosnian date data.
    const word =
      locale === "bs"
        ? back === 0
          ? "danas"
          : "jučer"
        : new Intl.RelativeTimeFormat(tag, { numeric: "auto" }).format(-back, "day");
    return heading ? word.charAt(0).toLocaleUpperCase(intlLocale[locale]) + word.slice(1) : word;
  }
  if (heading) return localDate(date, locale, timeZone);
  if (back > 1 && back < 7)
    return locale === "bs"
      ? (bosnianWeekdays[then.weekday] ?? accountDate(date, timeZone))
      : new Intl.DateTimeFormat(tag, { weekday: "short", timeZone }).format(date);
  if (then.year === today.year)
    return locale === "bs"
      ? `${then.day}. ${then.month}.`
      : new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", timeZone }).format(date);
  return localDate(date, locale, timeZone);
}

/** The clock of a moment in a time zone: "14:30". */
export function clockTime(value: string | Date, timeZone: string = defaultTimeZone): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB-u-nu-latn", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(date);
}

/**
 * The day and time of an appointment inside a sentence, as the notification list says it:
 * "ponedjeljak 21. 12. u 14:30". The other languages use their own names and order.
 */
export function appointmentMoment(
  value: string | Date,
  locale: Locale,
  timeZone: string = defaultTimeZone,
): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  if (locale !== "bs")
    return new Intl.DateTimeFormat(`${intlLocale[locale]}-u-ca-gregory-nu-latn`, {
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    }).format(date);
  const day = dayNumber(date, timeZone);
  const name = (bosnianDayNames[day.weekday] ?? "").toLowerCase();
  return `${name} ${day.day}. ${day.month}. u ${clockTime(date, timeZone)}`.trim();
}

// Written by hand: not every browser and Node build carries Bosnian names of days and months.
const bosnianDayNames = [
  "Nedjelja",
  "Ponedjeljak",
  "Utorak",
  "Srijeda",
  "Četvrtak",
  "Petak",
  "Subota",
];
const bosnianMonthNames = [
  "januar",
  "februar",
  "mart",
  "april",
  "maj",
  "juni",
  "juli",
  "august",
  "septembar",
  "oktobar",
  "novembar",
  "decembar",
];

/**
 * Today as the web home greets: "Srijeda, 3. decembar". Bosnian is written here; the other
 * languages use their own names of days and months.
 */
export function homeDayLine(now: Date, locale: Locale, timeZone: string = defaultTimeZone): string {
  if (!Number.isFinite(now.getTime())) return "";
  if (locale !== "bs")
    return new Intl.DateTimeFormat(`${intlLocale[locale]}-u-ca-gregory-nu-latn`, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone,
    }).format(now);
  const day = dayNumber(now, timeZone);
  return `${bosnianDayNames[day.weekday] ?? ""}, ${day.day}. ${bosnianMonthNames[day.month - 1] ?? ""}`;
}

/**
 * The day of something still ahead, as a card says it before the time: "Danas", "Sutra", the
 * weekday within the coming week, then the date ("12. 12.", with the year when it is another
 * one). Counted in whole calendar days on `timeZone`'s clock.
 */
export function upcomingDay(
  value: string | Date,
  now: Date,
  locale: Locale,
  timeZone: string = defaultTimeZone,
): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(now.getTime())) return "—";
  const then = dayNumber(date, timeZone);
  const today = dayNumber(now, timeZone);
  const ahead = then.number - today.number;
  const tag = `${intlLocale[locale]}-u-ca-gregory-nu-latn`;
  const capital = (word: string) =>
    word.charAt(0).toLocaleUpperCase(intlLocale[locale]) + word.slice(1);
  if (ahead === 0 || ahead === 1)
    return locale === "bs"
      ? ahead === 0
        ? "Danas"
        : "Sutra"
      : capital(new Intl.RelativeTimeFormat(tag, { numeric: "auto" }).format(ahead, "day"));
  if (ahead > 1 && ahead < 7)
    return locale === "bs"
      ? (bosnianDayNames[then.weekday] ?? accountDate(date, timeZone))
      : capital(new Intl.DateTimeFormat(tag, { weekday: "long", timeZone }).format(date));
  if (locale === "bs")
    return then.year === today.year
      ? `${then.day}. ${then.month}.`
      : `${then.day}. ${then.month}. ${then.year}.`;
  return new Intl.DateTimeFormat(tag, {
    day: "numeric",
    month: "short",
    ...(then.year === today.year ? {} : { year: "numeric" }),
    timeZone,
  }).format(date);
}
