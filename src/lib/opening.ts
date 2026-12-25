import { businessLocalTime } from "./business-details";
import { homePath } from "./front-page";
import { intlLocale, type Locale } from "./i18n/locales";
import { bosnianForm, msg } from "./i18n/translate";

/**
 * The moment the app opens to everyone, as a full instant with its offset, for example
 * "2026-12-02T12:00:00+01:00". Until then nobody but the administration enters the app (see
 * `closedUntilOpening` below for who reaches what); the page "Uskoro otvaramo" counts down to
 * it. `null` means no day is set.
 *
 * The server setting AHIBIZZ_OPENING_AT, when it holds such an instant, takes the place of this
 * value without a new build; "off" there opens the app.
 *
 * No day is kept here since the owner's decision of 2026-11-29. Before it, by his decision of
 * 2026-11-26, this held Friday 4 December 2026 at 13:00 in Sarajevo
 * ("2026-12-04T13:00:00+01:00").
 */
export const openingAt: string | null = null;

const instant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/;

/** An instant written in full, as milliseconds; null for anything else. */
export function readOpening(value: string | null | undefined): number | null {
  const text = value?.trim() ?? "";
  if (!instant.test(text)) return null;
  const moment = Date.parse(text);
  return Number.isFinite(moment) ? moment : null;
}

/** The moment of opening: the server setting when it gives one, otherwise the value kept here. */
export function openingMoment(
  setting: string | null | undefined,
  kept: string | null = openingAt,
): number | null {
  if (setting?.trim().toLowerCase() === "off") return null;
  return readOpening(setting) ?? readOpening(kept);
}

/** Whether the opening is still ahead at `now`. */
export function beforeOpening(moment: number | null, now: number): moment is number {
  return moment !== null && now < moment;
}

/**
 * With no day set, the app stays closed until the owner opens it (his decision of 2026-11-29,
 * taken after the app had been open that morning): guests see the web presentation and can make
 * an account, and nobody but the administration enters the app. Opening is one change: `false`
 * here, or AHIBIZZ_OPENING_AT=off on the server, which needs no new build. A day set above or
 * in the server setting opens the app by itself at that moment. AHIBIZZ_OPENING_AT=closed
 * closes it without a day whatever stands here; the checks of the closed app run with it.
 *
 * Opening sends nobody a message. Telling the people who registered is a separate, deliberate
 * step.
 */
export const closedUntilOpening: boolean = true;

/** Whether the app is closed at `now`, and until when if a day is set. */
export type Opening = { closed: false } | { closed: true; opensAt: number | null };

/**
 * The state of the opening. In the server setting "off" opens the app and "closed" closes it
 * without a day. A day, from the setting or the one kept here, closes it until that moment.
 * With no day it is closed only while `withoutDay` says so.
 */
export function openingState(
  setting: string | null | undefined,
  now: number,
  kept: string | null = openingAt,
  withoutDay: boolean = closedUntilOpening,
): Opening {
  const word = setting?.trim().toLowerCase();
  if (word === "off") return { closed: false };
  if (word === "closed") return { closed: true, opensAt: null };
  const moment = openingMoment(setting, kept);
  if (moment !== null) return now < moment ? { closed: true, opensAt: moment } : { closed: false };
  return withoutDay ? { closed: true, opensAt: null } : { closed: false };
}

/**
 * Who enters the app while it is closed: the administration only. That is an approved account
 * with a confirmed e-mail that either holds the administrator's role (`role='owner'`, which the
 * "AhiBizz administracija" account does) or carries the founder mark (`founder`, the owner's
 * personal account after he handed administration over). The values come from the database row,
 * never from the browser.
 */
export function entersBeforeOpening(
  account: {
    role?: unknown;
    founder?: unknown;
    approval?: unknown;
    emailVerified?: unknown;
  } | null,
): boolean {
  return (
    account !== null &&
    account.approval === "approved" &&
    account.emailVerified === true &&
    (account.role === "owner" || account.founder === true)
  );
}

/** The address of the page. It carries where the visitor was going as "od". */
export const openingPath = "/uskoro";

/**
 * What everyone still reaches while the app is closed: the pages beside the landing page,
 * signing in and joining, recovering a password, the texts a registration links to, the
 * instructions for deleting an account (they must stay public), the choice of language,
 * help with its contact form, "O nama" and installing the app from the browser (the landing
 * page's install card, 2026-11-30). The landing page itself ("/") is open too, see below. Everything
 * else is the app: the directory, accounts and administration included, which only the
 * administration enters (it signs in at /prijava?administracija=1).
 */
const openPaths = [
  "/ekosistem",
  "/zajednica",
  "/investment",
  "/prijava",
  "/registracija",
  "/zaboravljena-lozinka",
  "/nova-lozinka",
  "/privatnost",
  "/pravila-zajednice",
  "/brisanje-naloga",
  "/jezik",
  "/pomoc",
  "/o-nama",
  "/instaliraj",
  // "Oglašavanje na AhiBizzu" (2026-12-07), beside the landing page.
  "/oglasavanje",
  "/store-unavailable",
  // The intro with slides (2026-12-14), shown once to a guest opening the installed app.
  "/uvod",
  openingPath,
];

/**
 * Whether a page stays reachable while the app is closed. "/" is the landing page for a browser,
 * and so open; for the installed app (its start address is "/?source=pwa") and in the Play
 * edition the same address is the directory home, and so closed.
 */
export function openBeforeOpening(
  pathname: string,
  front: { installedApp: boolean; playEdition: boolean } = {
    installedApp: false,
    playEdition: false,
  },
): boolean {
  if (pathname === "/") return !front.installedApp && !front.playEdition;
  return openPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/**
 * The top-level folders of the app's pages (the route groups (public) and (viewer)). Only an
 * address under one of them, or the front address, is a page of the app; any other address is
 * no page at all and gets the "not found" page with its 404, for everyone, instead of "Uskoro
 * otvaramo". tests/opening.test.ts checks this list against the folders on disk, so a new
 * section is added here together with its folder.
 */
export const appSections = [
  "administracija",
  "ahi-investment",
  "akcije",
  "blog",
  "blokirani-korisnici",
  "djelatnosti",
  "inspekcija",
  "k",
  "kategorije",
  "ljudi",
  "mapa",
  "meni",
  "nalog",
  "naplata",
  "pocetna",
  "podrzi",
  "pregled-naslovne",
  "pretraga",
  "prijavi-sadrzaj",
  "recenzija",
  "reels",
  "sacuvane-pretrage",
  "sadrzaj",
  "story",
  "uzivo",
] as const;

/** Whether an address belongs to the app: the front address or one of the app's sections. */
export function isAppPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return appSections.some(
    (section) => pathname === `/${section}` || pathname.startsWith(`/${section}/`),
  );
}

/**
 * Who is asking, for the opening's purposes only: nobody signed in, a signed-in person, or the
 * administration (`entersBeforeOpening`).
 */
export type OpeningVisitor = "guest" | "member" | "administration";

/**
 * What kind of page an address is while the app is closed: the landing page, a page that stays
 * open, "Uskoro otvaramo" itself, or a page of the app. The interfaces under /api are none of
 * these: the opening never touches them. Neither is an address that is no page at all
 * (`isAppPath`): it answers "not found" whoever asks.
 */
export type OpeningPlace = "landing" | "open" | "opening" | "app";

export function openingPlace(
  pathname: string,
  front?: { installedApp: boolean; playEdition: boolean },
): OpeningPlace | null {
  if (pathname === "/api" || pathname.startsWith("/api/")) return null;
  if (pathname === openingPath) return "opening";
  if (openBeforeOpening(pathname, front)) return pathname === "/" ? "landing" : "open";
  return isAppPath(pathname) ? "app" : null;
}

/**
 * The whole rule of the closed app in one place: where a visitor is sent from a kind of page,
 * or null when the page is shown. The administration is never held at "Uskoro otvaramo" and
 * everyone else never gets past it, so no two answers lead to each other. A signed-in person
 * has no landing page (the front address is her directory home), so she is sent on from it.
 */
export function sentWhileClosed(place: OpeningPlace, visitor: OpeningVisitor): string | null {
  if (visitor === "administration") return place === "opening" ? homePath : null;
  if (place === "app") return openingPath;
  return place === "landing" && visitor === "member" ? openingPath : null;
}

/**
 * A path on this site to go on to, or null: never another site, never the page itself. Only as a
 * browser writes an address, in plain printable characters, because the server puts it in a
 * redirect once the day has come.
 */
export function returnPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 512) return null;
  if (!/^\/(?![/\\])[\x21-\x5b\x5d-\x7e]*$/.test(value)) return null;
  const path = value.split(/[?#]/)[0] ?? "";
  return path === "/" || path === openingPath || path.startsWith(`${openingPath}/`) ? null : value;
}

/** The administration's own sign-in form, where the name "administrator" is typed. */
export const administrationSignInPath = "/prijava?administracija=1";

/**
 * Where "Prijava" on the page leads, given where the visitor was going (`returnPath`). Someone
 * on the way to the administration or to editing content gets the administration's own form,
 * which nothing else links to while the app is closed; everyone else the ordinary one, with the
 * way back. The form grants nothing: the server still asks for the administrator's account.
 */
export function openingSignIn(from: string | null): string {
  if (!from) return "/prijava";
  const path = from.split(/[?#]/)[0] ?? "";
  if (["/administracija", "/sadrzaj"].some((own) => path === own || path.startsWith(`${own}/`)))
    return administrationSignInPath;
  return `/prijava?${new URLSearchParams({ nastavi: from })}`;
}

/** What is left until the opening, in whole days, hours, minutes and seconds. */
export function countdownParts(seconds: number) {
  const left = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return {
    days: Math.floor(left / 86_400),
    hours: Math.floor((left % 86_400) / 3600),
    minutes: Math.floor((left % 3600) / 60),
    seconds: left % 60,
  };
}

/**
 * The word under a number of days or hours. The number stands above it, so the text is the
 * word alone; each translation still needs the count to pick its own form.
 */
export function dayWord(count: number) {
  return bosnianForm(
    count,
    msg("{count|dan|dan}"),
    msg("{count|dana|dana}"),
    msg("{count|dana|dana}"),
  );
}
export function hourWord(count: number) {
  return bosnianForm(
    count,
    msg("{count|sat|sat}"),
    msg("{count|sata|sata}"),
    msg("{count|sati|sati}"),
  );
}

const onBosnianDay = [
  "u ponedjeljak",
  "u utorak",
  "u srijedu",
  "u četvrtak",
  "u petak",
  "u subotu",
  "u nedjelju",
];

/**
 * The day and the hour of the opening on the clock of Sarajevo, as it stands in a sentence:
 * "u srijedu, 2. 12. 2026. u 12:00". Bosnian is written by hand; other languages use their own
 * names of days and months.
 */
export function openingWhen(moment: number, locale: Locale = "bs"): string {
  const timeZone = "Europe/Sarajevo";
  const date = new Date(moment);
  if (!Number.isFinite(date.getTime())) return "—";
  if (locale !== "bs")
    return new Intl.DateTimeFormat(`${intlLocale[locale]}-u-ca-gregory-nu-latn`, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: locale === "en" ? "h12" : "h23",
      timeZone,
    }).format(date);
  const local = businessLocalTime(timeZone, date);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-ca-gregory-nu-latn", {
      day: "numeric",
      month: "numeric",
      year: "numeric",
      timeZone,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  if (!local) return "—";
  const clock = `${String(Math.floor(local.minute / 60)).padStart(2, "0")}:${String(local.minute % 60).padStart(2, "0")}`;
  // The day and the month stand without a leading zero, whatever the formatter pads.
  return `${onBosnianDay[local.weekday - 1]}, ${Number(parts.day)}. ${Number(parts.month)}. ${parts.year}. u ${clock}`;
}
