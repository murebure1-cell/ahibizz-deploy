import { accountDate, clockTime, recentDay, upcomingDay } from "./display-date";
import type { Locale } from "./i18n/locales";
import { bosnianForm, msg, type Translate } from "./i18n/translate";
import { isNextAppointment, type NextAppointment } from "./next-appointment";

/** One row of "Čeka tebe": since when, and the page where it is done. */
export type AccountWaiting = { at: string; href: string } & (
  | { kind: "message"; name: string; text: string; content: "text" | "image" | "booking" | "audio" }
  | { kind: "request"; people: number | null; request: NextAppointment }
  | { kind: "review"; business: string; rating: number }
);
export type AccountHomeBusiness = {
  id: string;
  title: string;
  status: "draft" | "pending" | "published";
  /** The main category's Bosnian name: its icon is read from it (category-look.ts). */
  category: string;
  /** A published business whose changes the administration has not looked at yet. */
  changes: boolean;
  suspended: boolean;
};
/** What "Pregled" on a computer shows beside the overview's own facts (/nalog, from 1000 px). */
export type AccountHome = {
  /** Since Monday in Sarajevo, over all her businesses; null without one. */
  week: {
    views: number;
    bookings: number;
    /** Calls and messages; null when the membership does not count them (as in "Statistika"). */
    contacts: number | null;
  } | null;
  waiting: AccountWaiting[];
  /** All requests that wait; `waiting` holds the newest of them. */
  requests: number;
  businesses: AccountHomeBusiness[];
};

const isCount = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const isText = (value: unknown) => typeof value === "string" && value.length > 0;

function isWaiting(value: unknown): value is AccountWaiting {
  const row = (value ?? {}) as Record<string, unknown>;
  if (
    !isText(row.at) ||
    !Number.isFinite(Date.parse(row.at as string)) ||
    !/^\/(?:nalog\?odjeljak=|djelatnosti\/)/.test(String(row.href))
  )
    return false;
  if (row.kind === "message")
    return (
      isText(row.name) &&
      typeof row.text === "string" &&
      ["text", "image", "booking", "audio"].includes(String(row.content))
    );
  if (row.kind === "request")
    return isNextAppointment(row.request) && (row.people === null || isCount(row.people));
  return (
    row.kind === "review" &&
    isText(row.business) &&
    isCount(row.rating) &&
    (row.rating as number) <= 5
  );
}

function isHomeBusiness(value: unknown): value is AccountHomeBusiness {
  const row = (value ?? {}) as Record<string, unknown>;
  return (
    isText(row.id) &&
    isText(row.title) &&
    ["draft", "pending", "published"].includes(String(row.status)) &&
    isText(row.category) &&
    typeof row.changes === "boolean" &&
    typeof row.suspended === "boolean"
  );
}

export function isAccountHome(value: unknown): value is AccountHome {
  const home = (value ?? {}) as Record<string, unknown>;
  const week = home.week as Record<string, unknown> | null | undefined;
  return (
    (week === null ||
      (typeof week === "object" &&
        isCount(week.views) &&
        isCount(week.bookings) &&
        (week.contacts === null || isCount(week.contacts)))) &&
    isCount(home.requests) &&
    Array.isArray(home.waiting) &&
    home.waiting.every(isWaiting) &&
    Array.isArray(home.businesses) &&
    home.businesses.every(isHomeBusiness)
  );
}

/** How long ago, as shortly as a row has room for: "10 min", "1 h", then "jučer" and the day. */
export function agoText(at: string, now: Date, locale: Locale, t: Translate): string {
  if (accountDate(at) !== accountDate(now)) return recentDay(at, now, locale);
  const minutes = Math.floor((now.getTime() - Date.parse(at)) / 60_000);
  if (minutes < 1) return t("upravo");
  return minutes < 60 ? t("{n} min", { n: minutes }) : t("{n} h", { n: Math.floor(minutes / 60) });
}

/** "Restoran Avlija · petak u 19:00", or "petak – nedjelja" for a stay. */
export function bookingText(
  request: NextAppointment,
  now: Date,
  locale: Locale,
  t: Translate,
): string {
  const day = (value: string, timeZone: string) => {
    const word = upcomingDay(value, now, locale, timeZone);
    return locale === "bs" ? word.toLowerCase() : word;
  };
  // A stay keeps calendar dates, whatever the zone.
  const when =
    request.kind === "stay"
      ? [request.startsAt, request.endsAt]
          .map((date) => day(`${date}T12:00:00Z`, "UTC"))
          .join(" – ")
      : t("{day} u {time}", {
          day: day(request.startsAt, request.timezone),
          time: clockTime(request.startsAt, request.timezone),
        });
  return `${request.businessTitle} · ${when}`;
}

const requestTitle = {
  service: msg("Zahtjev za termin"),
  rental: msg("Zahtjev za najam"),
  stay: msg("Zahtjev za smještaj"),
} as const;

/** The two lines of a row of "Čeka tebe". */
export function waitingText(
  row: AccountWaiting,
  now: Date,
  locale: Locale,
  t: Translate,
): { title: string; sub: string } {
  if (row.kind === "message")
    return {
      title: row.name,
      sub:
        row.content === "image"
          ? t("Slika")
          : row.content === "booking"
            ? t("Termin potvrđen")
            : row.content === "audio"
              ? t("Glasovna poruka")
              : row.text,
    };
  if (row.kind === "review")
    return {
      title: t("Nova recenzija"),
      sub: `${row.business} · ${t(
        bosnianForm(
          row.rating,
          msg("{count} zvjezdica"),
          msg("{count} zvjezdice"),
          msg("{count} zvjezdica"),
        ),
        { count: row.rating },
      )}`,
    };
  const { request, people } = row;
  const what = people
    ? t(bosnianForm(people, msg("{count} osoba"), msg("{count} osobe"), msg("{count} osoba")), {
        count: people,
      })
    : request.name;
  return {
    title: t(requestTitle[request.kind]),
    sub: `${bookingText(request, now, locale, t)}, ${what}`,
  };
}
