import { appNewsPath } from "./admin-navigation";
import { IS_PLAY_EDITION } from "./distribution";
import type { Locale, TargetLocale } from "./i18n/locales";
import { msg } from "./i18n/translate";
import { membershipPath } from "./packages";

export { appNewsPath };

/**
 * "Novosti u aplikaciji" (the owner's "ok radi" of 2026-12-12, migration 0097): the
 * administration writes a short announcement, and a signed-in person sees the newest published
 * one she has not seen, once, when she opens the app. An announcement is the administration's own
 * text, so it does not go through the catalogue: Bosnian is required, the other four languages
 * are optional and whoever has no translation reads the Bosnian. Its button, if it has one, leads
 * only to a page of this app. Nothing here sends an e-mail or a push notification.
 */
export const appNewsLimits = {
  title: { min: 2, max: 60 },
  body: { min: 2, max: 500 },
  button: { min: 2, max: 30 },
  target: 200,
} as const;

export const appNewsLocales = ["en", "de", "ar", "tr"] as const satisfies readonly TargetLocale[];

export type AppNewsStatus = "draft" | "published" | "withdrawn";
export type AppNewsText = { title: string; body: string; button: string | null };

/** What the administration's form holds once it is read and checked. */
export type AppNewsInput = {
  title: string;
  body: string;
  /** The button's words and where it leads, both or neither. */
  button: { label: string; target: string } | null;
  /** The last day the announcement is shown ("2026-12-31"), on Sarajevo's clock; null, no end. */
  showsUntil: string | null;
  translations: Partial<Record<TargetLocale, AppNewsText>>;
};

/** One announcement as the administration's list and form show it. */
export type AppNewsAdmin = AppNewsInput & {
  id: string;
  status: AppNewsStatus;
  publishedAt: string | null;
  withdrawnAt: string | null;
  createdAt: string;
  /** The moment of the last change, in milliseconds; the form sends it back with every action. */
  version: string;
};

/**
 * The sheet's own words around an announcement. They go through the catalogue like the rest of
 * the interface; the administration's preview reads them in every language.
 */
export const appNewsChrome = {
  kicker: msg("Novo u AhiBizzu"),
  done: msg("U redu"),
  close: msg("Zatvori"),
} as const;
export type AppNewsChrome = Record<keyof typeof appNewsChrome, string>;

/** What the person sees: the text in her language (or Bosnian) and the button, if any. */
export type AppNewsView = {
  id: string;
  title: string;
  body: string;
  button: { label: string; target: string } | null;
};

export type AppNewsField =
  | "title"
  | "body"
  | "button"
  | "target"
  | "showsUntil"
  | (typeof appNewsLocales)[number];

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function appNewsId(value: unknown): string | null {
  return typeof value === "string" && uuid.test(value) ? value : null;
}

/**
 * The pages a button may lead to, as the administration's form offers them. Each is a page a
 * signed-in person may open; none is a step of signing in, registering, paying or sending a
 * request, and none is the administration.
 */
export const appNewsTargets = [
  { path: "/pocetna", label: msg("Početna") },
  { path: "/pretraga", label: msg("Pretraga") },
  { path: "/mapa", label: msg("Karta") },
  { path: "/reels", label: msg("Reels") },
  { path: "/ljudi", label: msg("Ljudi") },
  { path: "/blog", label: msg("Blog") },
  { path: "/nalog?odjeljak=sacuvani", label: msg("Sačuvano") },
  { path: "/nalog?odjeljak=termini", label: msg("Termini") },
  { path: "/nalog?odjeljak=poruke", label: msg("Poruke") },
  { path: "/nalog", label: msg("Profil") },
  { path: "/nalog?odjeljak=djelatnosti", label: msg("Moje djelatnosti") },
  { path: "/nalog?odjeljak=postavke", label: msg("Postavke") },
  { path: membershipPath, label: msg("Članarine") },
  { path: "/pomoc", label: msg("Pomoć") },
] as const;

/**
 * Whether this edition has the page at all: the Play edition has no "Članarine" (next.config.ts
 * answers it with "not available"), so an announcement there keeps its text and loses the button.
 */
export function appNewsTargetOffered(target: string, playEdition = IS_PLAY_EDITION): boolean {
  return !(playEdition && target === membershipPath);
}

/** The form's choice for a destination that is one business or one article of the blog. */
export const appNewsOtherTarget = "druga";

const businessTarget =
  /^\/djelatnosti\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const articleTarget = /^\/blog\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;

/** The business a destination names ("/djelatnosti/<id>"), or null. */
export function appNewsTargetBusiness(target: string): string | null {
  return businessTarget.exec(target)?.[1] ?? null;
}
/** The article a destination names ("/blog/<slug>"), or null. */
export function appNewsTargetArticle(target: string): string | null {
  const slug = articleTarget.exec(target)?.[1];
  return slug && slug.length <= 80 ? slug : null;
}

/**
 * Where a button leads: a page from the list above, one business or one article, always as a
 * path of this app. A link copied from the app's own address bar loses its origin (`origin` is
 * the app's address); a link to any other host, a path that could be read as another host
 * ("//x", "/\x") and every other page (the administration, sign-in, payment) is no destination.
 */
export function readAppNewsTarget(value: unknown, origin?: string | null): string | null {
  if (typeof value !== "string") return null;
  let path = value.trim();
  if (origin && path.startsWith(`${origin}/`)) path = path.slice(origin.length);
  if (!path.startsWith("/") || path.length > appNewsLimits.target || /[\s\\]/.test(path))
    return null;
  if (appNewsTargets.some((target) => target.path === path)) return path;
  // What follows a business's or an article's own address (a place, an anchor) is dropped.
  const bare = path.replace(/[?#].*$/, "").toLowerCase();
  return appNewsTargetBusiness(bare) || appNewsTargetArticle(bare) ? bare : null;
}

// No control characters, none of the invisible marks that reorder text and no half of a
// character (a surrogate that stands alone), as the banner's and the investors' forms refuse them.
const invisible: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x2069],
  [0xd800, 0xdfff],
  [0xfeff, 0xfeff],
];
function unsafe(value: string): boolean {
  for (const letter of value) {
    const code = letter.codePointAt(0) ?? 0;
    if (invisible.some(([from, to]) => code >= from && code <= to)) return true;
  }
  return false;
}
/**
 * Text within its bounds, trimmed, with spaces folded and counted in characters as the table
 * counts: null when empty, undefined when refused. The announcement's text (`lines`) keeps its
 * line breaks, at most one empty line between two paragraphs.
 */
function text(
  value: unknown,
  { min, max }: { min: number; max: number },
  lines = false,
): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const fold = (line: string) => line.replace(/\t/g, " ").trim().replace(/ {2,}/g, " ");
  const clean = lines
    ? value
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map(fold)
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : fold(value);
  if (!clean) return null;
  if (unsafe(lines ? clean.replace(/\n/g, "") : clean)) return undefined;
  const length = [...clean].length;
  return length < min || length > max ? undefined : clean;
}

/** "2026-12-31" as a real day of the calendar, or null. */
export function readAppNewsDay(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (year < 2026 || year > 2100 || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day)
    return null;
  return match[0];
}

/** Today on Sarajevo's clock, as the table's date ("2026-12-12"). */
export function sarajevoDay(now: number | Date = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA-u-nu-latn", {
    timeZone: "Europe/Sarajevo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

/**
 * The administration's form, read and checked in full; every refused field is named. Bosnian
 * title and text are required. A button has both its words and its destination, or there is no
 * button. A translation is whole or absent: title and text together, and the button's words too
 * when the announcement has a button.
 */
export function readAppNewsInput(
  form: Record<string, unknown>,
  origin?: string | null,
): { ok: true; value: AppNewsInput } | { ok: false; fields: AppNewsField[] } {
  const fields: AppNewsField[] = [];
  const title = text(form.title, appNewsLimits.title);
  if (!title) fields.push("title");
  const body = text(form.body, appNewsLimits.body, true);
  if (!body) fields.push("body");

  const label = text(form.button, appNewsLimits.button);
  const choice = typeof form.target === "string" ? form.target.trim() : "";
  const written = choice === appNewsOtherTarget ? form.targetPath : choice;
  const target = choice ? readAppNewsTarget(written, origin) : null;
  if (label === undefined || (choice && !label)) fields.push("button");
  if ((choice && !target) || (label && !choice)) fields.push("target");
  const button = label && target ? { label, target } : null;

  const dayText = typeof form.showsUntil === "string" ? form.showsUntil.trim() : "";
  const showsUntil = dayText ? readAppNewsDay(dayText) : null;
  if (form.showsUntil !== undefined && typeof form.showsUntil !== "string")
    fields.push("showsUntil");
  else if (dayText && !showsUntil) fields.push("showsUntil");

  const translations: AppNewsInput["translations"] = {};
  for (const locale of appNewsLocales) {
    const translatedTitle = text(form[`title_${locale}`], appNewsLimits.title);
    const translatedBody = text(form[`body_${locale}`], appNewsLimits.body, true);
    const translatedButton = text(form[`button_${locale}`], appNewsLimits.button);
    if (translatedTitle === null && translatedBody === null && translatedButton === null) continue;
    // A button's words in a language without the button itself are left out, not refused.
    const whole =
      translatedTitle && translatedBody && translatedButton !== undefined
        ? !label || !choice || Boolean(translatedButton)
        : false;
    if (!whole) fields.push(locale);
    else
      translations[locale] = {
        title: translatedTitle as string,
        body: translatedBody as string,
        button: button ? (translatedButton ?? null) : null,
      };
  }
  if (fields.length || !title || !body) return { ok: false, fields };
  return { ok: true, value: { title, body, button, showsUntil, translations } };
}

/** The text a reader of `locale` gets: its translation when there is one, else the Bosnian. */
export function appNewsText(
  news: Pick<AppNewsInput, "title" | "body" | "button" | "translations">,
  locale: Locale,
): { title: string; body: string; button: { label: string; target: string } | null } {
  const translated = locale === "bs" ? undefined : news.translations[locale];
  return {
    title: translated?.title ?? news.title,
    body: translated?.body ?? news.body,
    button: news.button
      ? { label: translated?.button ?? news.button.label, target: news.button.target }
      : null,
  };
}

export type AppNewsState = "draft" | "published" | "expired" | "withdrawn";
/** Where an announcement stands on one day; only "published" ones can reach a person. */
export function appNewsState(
  news: Pick<AppNewsAdmin, "status" | "showsUntil">,
  today = sarajevoDay(),
): AppNewsState {
  if (news.status !== "published") return news.status;
  return news.showsUntil && news.showsUntil < today ? "expired" : "published";
}
export const appNewsStates = {
  draft: { label: msg("Nacrt"), tone: undefined },
  published: { label: msg("Objavljeno"), tone: "ok" },
  expired: { label: msg("Isteklo"), tone: "wait" },
  withdrawn: { label: msg("Povučeno"), tone: undefined },
} as const;

/** What the page says after an action, by the word in the address. */
export const appNewsNotices = {
  sacuvano: { text: msg("Sačuvano."), bad: false },
  objavljeno: {
    text: msg("Najava je objavljena. Prijavljene osobe je vide kad otvore aplikaciju."),
    bad: false,
  },
  povuceno: { text: msg("Najava je povučena i više se ne prikazuje."), bad: false },
  obrisano: { text: msg("Nacrt je obrisan."), bad: false },
  potvrdi: { text: msg("Za brisanje označi potvrdu."), bad: true },
  provjeri: { text: msg("Izmjena nije sačuvana. Provjeri polja i pokušaj ponovo."), bad: true },
  izmijenjena: {
    text: msg("Najava je u međuvremenu izmijenjena. Pogledaj je i pokušaj ponovo."),
    bad: true,
  },
  odrediste: { text: msg("Djelatnost ili članak na koji dugme vodi ne postoji."), bad: true },
  istekla: {
    text: msg("Datum „Prikazuj do” je već prošao. Promijeni ga ili ukloni, pa objavi."),
    bad: true,
  },
  stanje: { text: msg("Ta radnja više nije moguća za ovu najavu."), bad: true },
} as const;
export type AppNewsNotice = keyof typeof appNewsNotices;
export function appNewsNotice(value: unknown): AppNewsNotice | null {
  return typeof value === "string" && Object.hasOwn(appNewsNotices, value)
    ? (value as AppNewsNotice)
    : null;
}

/** The names of the refused fields, as the notice lists them. */
export const appNewsFieldLabels: Record<AppNewsField, string> = {
  title: msg("Naslov"),
  body: msg("Tekst"),
  button: msg("Tekst dugmeta"),
  target: msg("Kuda vodi dugme"),
  showsUntil: msg("Prikazuj do"),
  en: "English",
  de: "Deutsch",
  ar: "العربية",
  tr: "Türkçe",
};
export function appNewsFields(value: unknown): AppNewsField[] {
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .filter((name): name is AppNewsField => Object.hasOwn(appNewsFieldLabels, name));
}
