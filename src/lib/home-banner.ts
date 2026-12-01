import { homeBannerPath } from "./admin-navigation";
import { msg } from "./i18n/translate";

export { homeBannerPath };

/**
 * The home's one sponsored banner (migration 0074, owner 2026-12-01). The administration alone
 * sets it; it is never charged, names no price or payment, belongs to no package and grants no
 * mark. Nothing here touches promotion_* or any payment code.
 */
export const homeBannerDefaultCta = "Pošalji upit";
export const homeBannerLimits = {
  title: { min: 2, max: 60 },
  subtitle: 120,
  cta: { min: 2, max: 24 },
  url: 500,
  position: 99,
} as const;
/** A server action's whole body stays under the framework's default limit of one megabyte. */
export const homeBannerImageMaxBytes = 900 * 1024;

/** What the home page draws: the banner and where its button leads. */
export type HomeBannerView = {
  id: string;
  title: string;
  subtitle: string | null;
  ctaLabel: string;
  /** The business profile, a page of this site, or an https address. */
  href: string;
  external: boolean;
  businessName: string | null;
  businessCity: string | null;
  image: { src: string; width: number; height: number } | null;
};

/** One banner as the administration's list shows it. */
export type HomeBannerAdmin = {
  id: string;
  businessId: string | null;
  businessTitle: string | null;
  url: string | null;
  title: string;
  subtitle: string | null;
  ctaLabel: string;
  startsAt: string;
  endsAt: string | null;
  active: boolean;
  position: number;
  image: { width: number; height: number; version: number } | null;
  /** The moment of the last change, in milliseconds; the form sends it back on save. */
  version: string;
  createdAt: string;
  updatedAt: string | null;
};

export type HomeBannerInput = {
  businessId: string | null;
  url: string | null;
  title: string;
  subtitle: string | null;
  ctaLabel: string;
  startsAt: Date;
  endsAt: Date | null;
  active: boolean;
  position: number;
};

export type HomeBannerField =
  | "target"
  | "title"
  | "subtitle"
  | "ctaLabel"
  | "startsAt"
  | "endsAt"
  | "position";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function homeBannerId(value: unknown): string | null {
  return typeof value === "string" && uuid.test(value) ? value : null;
}

// No control characters, no line breaks, none of the invisible marks that reorder text and no
// half of a character (a surrogate that stands alone), as the investors' form refuses them.
const invisible: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x2069],
  [0xd800, 0xdfff],
  [0xfeff, 0xfeff],
];
function unsafe(text: string): boolean {
  for (const letter of text) {
    const code = letter.codePointAt(0) ?? 0;
    if (invisible.some(([from, to]) => code >= from && code <= to)) return true;
  }
  return false;
}
/** One line of text, trimmed, with spaces folded; counted in characters as the table counts. */
function line(value: unknown, min: number, max: number): string | null | undefined {
  if (value === undefined || value === null) return min ? undefined : null;
  if (typeof value !== "string") return undefined;
  const text = value.trim().replace(/ {2,}/g, " ");
  if (!text) return min ? undefined : null;
  if (unsafe(text)) return undefined;
  const length = [...text].length;
  return length < Math.max(min, 1) || length > max ? undefined : text;
}

/**
 * The business a banner leads to: its id, or a link to its profile as copied from the address
 * bar (".../djelatnosti/<id>"). Anything else is no business.
 */
export function readBannerBusiness(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (uuid.test(text)) return text;
  const match = /(?:^|\/)djelatnosti\/([0-9a-f-]{36})(?:[/?#].*)?$/.exec(text);
  return match?.[1] && uuid.test(match[1]) ? match[1] : null;
}

/**
 * Where a banner without a business leads: a path of this site ("/mapa") or an https address.
 * A path that another host could be read from ("//x", "/\x") is refused.
 */
export function readBannerUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text || text.length > homeBannerLimits.url || /\s/.test(text) || unsafe(text)) return null;
  if (text.startsWith("/")) return /^\/(?![/\\])/.test(text) && !text.includes("\\") ? text : null;
  if (!text.startsWith("https://")) return null;
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || !parsed.hostname)
      return null;
    return text;
  } catch {
    return null;
  }
}

/** Minutes east of UTC that Sarajevo's clock shows at one moment. */
function sarajevoOffset(moment: number): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-nu-latn", {
      timeZone: "Europe/Sarajevo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(moment))
      .map((part) => [part.type, part.value]),
  );
  const wall = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  );
  return Math.round((wall - Math.floor(moment / 60_000) * 60_000) / 60_000);
}

/** "2026-12-01T09:30" from a date field, read on Sarajevo's clock; null for anything else. */
export function readSarajevoTime(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wall);
  if (
    year < 2026 ||
    year > 2100 ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  )
    return null;
  // Two steps settle the offset, also on the days the clock changes.
  let moment = wall - sarajevoOffset(wall) * 60_000;
  moment = wall - sarajevoOffset(moment) * 60_000;
  return new Date(moment);
}

/** A moment as a date field shows it on Sarajevo's clock ("2026-12-01T09:30"). */
export function sarajevoField(value: string | Date): string {
  const moment = new Date(value).getTime();
  if (!Number.isFinite(moment)) return "";
  const local = new Date(moment + sarajevoOffset(moment) * 60_000);
  return local.toISOString().slice(0, 16);
}

/**
 * The administration's form, read and checked in full: every refused field is named, and the
 * banner leads to exactly one place, a business or an address.
 */
export function readHomeBannerInput(
  form: Record<string, unknown>,
): { ok: true; value: HomeBannerInput } | { ok: false; fields: HomeBannerField[] } {
  const fields: HomeBannerField[] = [];
  const businessText = typeof form.business === "string" ? form.business.trim() : "";
  const urlText = typeof form.url === "string" ? form.url.trim() : "";
  const businessId = businessText ? readBannerBusiness(businessText) : null;
  const url = urlText ? readBannerUrl(urlText) : null;
  if (
    Boolean(businessText) === Boolean(urlText) ||
    (businessText && !businessId) ||
    (urlText && !url)
  )
    fields.push("target");
  const title = line(form.title, homeBannerLimits.title.min, homeBannerLimits.title.max);
  if (!title) fields.push("title");
  const subtitle = line(form.subtitle, 0, homeBannerLimits.subtitle);
  if (subtitle === undefined) fields.push("subtitle");
  const ctaLabel =
    form.ctaLabel === undefined || (typeof form.ctaLabel === "string" && !form.ctaLabel.trim())
      ? homeBannerDefaultCta
      : line(form.ctaLabel, homeBannerLimits.cta.min, homeBannerLimits.cta.max);
  if (!ctaLabel) fields.push("ctaLabel");
  const startsAt = readSarajevoTime(form.startsAt);
  if (!startsAt) fields.push("startsAt");
  const endsText = typeof form.endsAt === "string" ? form.endsAt.trim() : "";
  const endsAt = endsText ? readSarajevoTime(endsText) : null;
  if ((endsText && !endsAt) || (endsAt && startsAt && endsAt <= startsAt)) fields.push("endsAt");
  const positionText =
    typeof form.position === "string" ? form.position.trim() || "0" : form.position;
  const position = typeof positionText === "string" ? Number(positionText) : Number.NaN;
  if (
    typeof positionText !== "string" ||
    !/^\d{1,2}$/.test(positionText) ||
    !Number.isInteger(position) ||
    position > homeBannerLimits.position
  )
    fields.push("position");
  if (fields.length) return { ok: false, fields };
  return {
    ok: true,
    value: {
      businessId: businessId ?? null,
      url: businessId ? null : url,
      title: title as string,
      subtitle: subtitle ?? null,
      ctaLabel: ctaLabel as string,
      startsAt: startsAt as Date,
      endsAt,
      active: form.active === "on" || form.active === true,
      position,
    },
  };
}

export type HomeBannerState = "live" | "scheduled" | "ended" | "off";
/** Where a banner stands at one moment; only "live" ones can reach the home page. */
export function homeBannerState(
  banner: Pick<HomeBannerAdmin, "active" | "startsAt" | "endsAt">,
  now = Date.now(),
): HomeBannerState {
  if (!banner.active) return "off";
  if (banner.endsAt && new Date(banner.endsAt).getTime() <= now) return "ended";
  if (new Date(banner.startsAt).getTime() > now) return "scheduled";
  return "live";
}
export const homeBannerStates = {
  live: { label: msg("Uživo"), pill: "ok" },
  scheduled: { label: msg("Zakazan"), pill: "wait" },
  ended: { label: msg("Istekao"), pill: "off" },
  off: { label: msg("Isključen"), pill: "off" },
} as const;

/** What the page says after an action, by the word in the address. */
export const homeBannerNotices = {
  sacuvano: { text: msg("Sačuvano."), bad: false },
  iskljuceno: { text: msg("Baner je isključen."), bad: false },
  obrisano: { text: msg("Baner je obrisan."), bad: false },
  potvrdi: { text: msg("Za brisanje označi potvrdu."), bad: true },
  djelatnost: { text: msg("Ta djelatnost ne postoji ili je obrisana."), bad: true },
  slika: { text: msg("Slika nije prihvaćena. Pošalji JPG, PNG ili WebP do 900 KB."), bad: true },
  provjeri: { text: msg("Izmjena nije sačuvana. Provjeri polja i pokušaj ponovo."), bad: true },
  izmijenjen: {
    text: msg("Baner je u međuvremenu izmijenjen. Pogledaj ga i sačuvaj ponovo."),
    bad: true,
  },
} as const;
/** The names of the refused fields, as the notice lists them. */
export const homeBannerFieldLabels: Record<HomeBannerField, string> = {
  target: msg("Djelatnost ili link"),
  title: msg("Naslov"),
  subtitle: msg("Podnaslov"),
  ctaLabel: msg("Tekst dugmeta"),
  startsAt: msg("Početak"),
  endsAt: msg("Kraj"),
  position: msg("Redoslijed"),
};
export function homeBannerFields(value: unknown): HomeBannerField[] {
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .filter((name): name is HomeBannerField => Object.hasOwn(homeBannerFieldLabels, name));
}
export type HomeBannerNotice = keyof typeof homeBannerNotices;
export function homeBannerNotice(value: unknown): HomeBannerNotice | null {
  return typeof value === "string" && Object.hasOwn(homeBannerNotices, value)
    ? (value as HomeBannerNotice)
    : null;
}
