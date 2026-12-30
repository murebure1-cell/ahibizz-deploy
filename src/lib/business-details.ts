import { isTimeZone } from "./booking-time";
import { msg } from "./i18n/translate";

export const businessAmenities = [
  { id: "wifi", label: msg("Wi-Fi"), icon: "wifi" },
  { id: "parking", label: msg("Parking"), icon: "parking" },
  { id: "accessible", label: msg("Pristupačan ulaz"), icon: "accessible" },
  { id: "pets", label: msg("Kućni ljubimci"), icon: "pets" },
  { id: "card-payment", label: msg("Kartično plaćanje"), icon: "payment" },
  { id: "family", label: msg("Za porodice"), icon: "family" },
] as const;
export type BusinessAmenityId = (typeof businessAmenities)[number]["id"];
export type BusinessHoursDay = {
  weekday: number;
  windows: { startMinute: number; endMinute: number }[];
};
/** A daily pause ("Džuma namaz"): no appointment is offered inside it on these weekdays. */
export type BusinessBreak = {
  name: string;
  weekdays: number[];
  startMinute: number;
  endMinute: number;
};
/** Days off ("Ramazanski bajram"), as calendar days of the business, both included. */
export type BusinessClosure = { name: string; from: string; to: string };
export type BusinessDetails = {
  timezone: string | null;
  hours: BusinessHoursDay[] | null;
  amenities: BusinessAmenityId[];
  /** Left out by a client that does not know them: the stored ones then stay. */
  breaks?: BusinessBreak[];
  closures?: BusinessClosure[];
};
export const businessWeekdays = [
  msg("Ponedjeljak"),
  msg("Utorak"),
  msg("Srijeda"),
  msg("Četvrtak"),
  msg("Petak"),
  msg("Subota"),
  msg("Nedjelja"),
] as const;

export function emptyBusinessDetails(): BusinessDetails {
  return { timezone: null, hours: null, amenities: [] };
}
function record(input: unknown, keys: string[], optional: string[] = []): Record<string, unknown> {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    keys.some((key) => !Object.hasOwn(input, key)) ||
    Object.keys(input).some((key) => !keys.includes(key) && !optional.includes(key))
  )
    throw new Error("INVALID_BUSINESS_DETAILS");
  return input as Record<string, unknown>;
}
function name(input: unknown, max: number): string {
  if (
    typeof input !== "string" ||
    input.trim().length < 1 ||
    input.trim().length > max ||
    // Control characters and the marks that turn the direction of a line.
    [...input].some((character) => {
      const code = character.charCodeAt(0);
      return (
        code < 32 ||
        code === 127 ||
        (code >= 0x202a && code <= 0x202e) ||
        (code >= 0x2066 && code <= 0x2069)
      );
    })
  )
    throw new Error("INVALID_BUSINESS_DETAILS");
  return input.trim();
}
function calendarDay(input: unknown): string {
  if (
    typeof input !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input) ||
    !Number.isFinite(Date.parse(`${input}T00:00:00.000Z`)) ||
    new Date(`${input}T00:00:00.000Z`).toISOString().slice(0, 10) !== input
  )
    throw new Error("INVALID_BUSINESS_DETAILS");
  return input;
}
function readBreaks(input: unknown): BusinessBreak[] {
  if (!Array.isArray(input) || input.length > 10) throw new Error("INVALID_BUSINESS_DETAILS");
  return input.map((raw) => {
    const row = record(raw, ["name", "weekdays", "startMinute", "endMinute"]);
    const weekdays = row.weekdays,
      startMinute = row.startMinute as number,
      endMinute = row.endMinute as number;
    if (
      !Array.isArray(weekdays) ||
      weekdays.length < 1 ||
      weekdays.some((day) => !Number.isInteger(day) || day < 1 || day > 7) ||
      new Set(weekdays).size !== weekdays.length ||
      !Number.isInteger(startMinute) ||
      !Number.isInteger(endMinute) ||
      startMinute < 0 ||
      endMinute > 1440 ||
      startMinute >= endMinute
    )
      throw new Error("INVALID_BUSINESS_DETAILS");
    return {
      name: name(row.name, 40),
      weekdays: [...(weekdays as number[])].sort((a, b) => a - b),
      startMinute,
      endMinute,
    };
  });
}
function readClosures(input: unknown): BusinessClosure[] {
  if (!Array.isArray(input) || input.length > 30) throw new Error("INVALID_BUSINESS_DETAILS");
  return input
    .map((raw) => {
      const row = record(raw, ["name", "from", "to"]);
      const from = calendarDay(row.from),
        to = calendarDay(row.to);
      if (to < from) throw new Error("INVALID_BUSINESS_DETAILS");
      return { name: name(row.name, 60), from, to };
    })
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}
/**
 * A complete opted-in week is explicit: no windows means closed, null means unknown. Breaks and
 * closures are read only when sent; whether a closure is already past is the saving server's
 * question, because stored details are read through here too.
 */
export function readBusinessDetails(input: unknown): BusinessDetails {
  const value = record(input, ["timezone", "hours", "amenities"], ["breaks", "closures"]);
  const extra = {
    ...(value.breaks === undefined ? {} : { breaks: readBreaks(value.breaks) }),
    ...(value.closures === undefined ? {} : { closures: readClosures(value.closures) }),
  };
  if (
    !Array.isArray(value.amenities) ||
    value.amenities.length > businessAmenities.length ||
    value.amenities.some((id) => !businessAmenities.some((entry) => entry.id === id)) ||
    new Set(value.amenities).size !== value.amenities.length
  )
    throw new Error("INVALID_BUSINESS_DETAILS");
  const selected = value.amenities as unknown[];
  const amenities = businessAmenities.flatMap((entry) =>
    selected.includes(entry.id) ? [entry.id] : [],
  );
  if (value.hours === null && value.timezone === null)
    return { timezone: null, hours: null, amenities, ...extra };
  if (!isTimeZone(value.timezone) || !Array.isArray(value.hours) || value.hours.length !== 7)
    throw new Error("INVALID_BUSINESS_DETAILS");
  const hours = value.hours.map((raw, index) => {
    const day = record(raw, ["weekday", "windows"]);
    if (day.weekday !== index + 1 || !Array.isArray(day.windows) || day.windows.length > 4)
      throw new Error("INVALID_BUSINESS_DETAILS");
    let end = -1;
    const windows = day.windows.map((rawWindow) => {
      const window = record(rawWindow, ["startMinute", "endMinute"]);
      const startMinute = window.startMinute as number,
        endMinute = window.endMinute as number;
      if (
        !Number.isInteger(startMinute) ||
        !Number.isInteger(endMinute) ||
        startMinute < 0 ||
        endMinute > 1440 ||
        startMinute >= endMinute ||
        startMinute < end
      )
        throw new Error("INVALID_BUSINESS_DETAILS");
      end = endMinute;
      return { startMinute, endMinute };
    });
    return { weekday: index + 1, windows };
  });
  return { timezone: value.timezone, hours, amenities, ...extra };
}

export function businessTimeLabel(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

const clocks = new Map<string, Intl.DateTimeFormat>();
/** One clock per time zone: making it costs far more than reading it. Throws on an unknown zone. */
function zoneClock(timezone: string) {
  let clock = clocks.get(timezone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-GB-u-ca-gregory-nu-latn", {
      timeZone: timezone,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    clocks.set(timezone, clock);
  }
  return clock;
}

/** The weekday (1 is Monday), the calendar day (YYYY-MM-DD) and the minute of the day at `now` on
    the business's own clock, or null when the zone or the instant cannot be read. The real instant
    is converted into the business's local wall time, including DST folds/gaps. */
export function businessLocalTime(
  timezone: string | null | undefined,
  now: Date,
): { weekday: number; date: string; minute: number } | null {
  if (!timezone || !Number.isFinite(now.getTime())) return null;
  try {
    const parts = zoneClock(timezone).formatToParts(now);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const weekday =
      ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(values.weekday ?? "") + 1;
    const minute = Number(values.hour) * 60 + Number(values.minute);
    const date = `${values.year}-${values.month}-${values.day}`;
    return weekday > 0 && Number.isInteger(minute) ? { weekday, date, minute } : null;
  } catch {
    return null;
  }
}
