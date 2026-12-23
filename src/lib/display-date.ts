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

/** The date a person reads in a line, "2. 12." in Sarajevo, without Bosnian data in Intl. */
export function shortDate(value: string | Date): string {
  const { day, month } = dayNumber(new Date(value), defaultTimeZone);
  return `${day}. ${month}.`;
}

const daysBack = (date: Date, now: Date) =>
  dayNumber(now, defaultTimeZone).number - dayNumber(date, defaultTimeZone).number;

// The administration's lists, in Bosnian only like the rest of it (docs/I18N.md).

/** How long something waits: "prije 2 h" today, then "jučer", then "3 dana". */
export function waitingSince(value: string | Date, now: Date): string {
  const date = new Date(value);
  const back = daysBack(date, now);
  if (back === 1) return "jučer";
  if (back > 1) return `${back} ${back % 10 === 1 && back % 100 !== 11 ? "dan" : "dana"}`;
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "upravo";
  return minutes < 60 ? `prije ${minutes} min` : `prije ${Math.floor(minutes / 60)} h`;
}

/** When somebody was last here: "danas", "jučer", "prije 12 dana", then the date. */
export function lastSeen(value: string | Date, now: Date): string {
  const back = daysBack(new Date(value), now);
  if (back <= 0) return "danas";
  if (back === 1) return "jučer";
  return back < 31 ? `prije ${waitingSince(value, now)}` : accountDate(value);
}

/** When something happened: "danas u 9:12", "jučer u 18:40", "20. 12. u 11:05", then the date. */
export function happenedAt(value: string | Date, now: Date): string {
  const back = daysBack(new Date(value), now);
  const day =
    back <= 0
      ? "danas"
      : back === 1
        ? "jučer"
        : dayNumber(new Date(value), defaultTimeZone).year === dayNumber(now, defaultTimeZone).year
          ? shortDate(value)
          : null;
  return day ? `${day} u ${clockTime(value).replace(/^0/, "")}` : accountDate(value);
}

/** The day of a reminder ("2026-12-25"): "danas", "sutra", "petak", "2. 1."; `due` from that day on. */
export function reminderDay(day: string, now: Date): { text: string; due: boolean } {
  const date = new Date(`${day}T12:00:00Z`);
  return { text: upcomingDay(date, now, "bs").toLowerCase(), due: daysBack(date, now) >= 0 };
}

/** The month of a sum: "u decembru". */
export function inThisMonth(now: Date): string {
  const name = bosnianMonthNames[dayNumber(now, defaultTimeZone).month - 1] ?? "";
  return `u ${name.replace(/bar$/, "br").replace(/i$/, "")}u`;
}

/** A day ("24. nov") or a month ("nov") under the bars of "Analitika", from "2026-11-24". */
export function barDay(day: string, unit: "day" | "month", locale: Locale): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (!Number.isFinite(date.getTime())) return "";
  if (locale !== "bs")
    return new Intl.DateTimeFormat(`${intlLocale[locale]}-u-ca-gregory-nu-latn`, {
      ...(unit === "day" ? { day: "numeric" } : {}),
      month: "short",
      timeZone: "UTC",
    }).format(date);
  const month = (bosnianMonthNames[date.getUTCMonth()] ?? "").slice(0, 3);
  return unit === "day" ? `${date.getUTCDate()}. ${month}` : month;
}
