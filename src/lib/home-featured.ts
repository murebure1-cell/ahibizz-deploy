import { homeFeaturedPath } from "./admin-navigation";
import { readBannerBusiness } from "./home-banner";
import { msg } from "./i18n/translate";

export { homeFeaturedPath };

/**
 * "Istaknuto" on the home (migration 0075, owner 2026-12-01). The administration alone chooses
 * these businesses: no paid promotion, package or payment puts one here, and being chosen
 * grants no mark. It is no identity or Halal badge and says nothing about verification.
 */

/** The wide web mosaic holds one large and two small cards. */
export const homeFeaturedLimit = 3;
/** How many published businesses the administration's search shows at once. */
export const homeFeaturedSearchLimit = 10;
/** The longest search the administration's field accepts. */
export const homeFeaturedQueryMax = 80;

/** One chosen business as the administration's list shows it. */
export type HomeFeaturedAdmin = {
  businessId: string;
  position: number;
  title: string;
  category: string | null;
  city: string | null;
  /** Still in public view: published, not deleted, its owner approved. */
  public: boolean;
  chosenAt: string;
};

/** A published business found by the administration's search. */
export type HomeFeaturedCandidate = {
  businessId: string;
  title: string;
  category: string | null;
  city: string | null;
};

/** The business to add: its id, or a link to its profile as copied from the address bar. */
export function readFeaturedBusiness(value: unknown): string | null {
  return readBannerBusiness(value);
}

export type HomeFeaturedMove = "up" | "down";
export function readFeaturedMove(value: unknown): HomeFeaturedMove | null {
  return value === "up" || value === "down" ? value : null;
}

/** The search as typed: one line, trimmed, at least two letters and not too long. */
export function readFeaturedQuery(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if ([...text].length < 2 || [...text].length > homeFeaturedQueryMax) return null;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are refused.
  return /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/.test(text)
    ? null
    : text;
}

/**
 * The ordered list after one change, or null when the change cannot be made: at most three
 * businesses, none twice. Moving the first up or the last down leaves the list as it is.
 */
export function featuredAfter(
  current: readonly string[],
  change:
    | { add: string }
    | { remove: string }
    | { move: string; direction: HomeFeaturedMove }
    | { set: readonly string[] },
): string[] | null {
  let next: string[];
  if ("set" in change) next = [...change.set];
  else if ("add" in change) {
    if (current.includes(change.add)) return null;
    next = [...current, change.add];
  } else if ("remove" in change) next = current.filter((id) => id !== change.remove);
  else {
    const at = current.indexOf(change.move);
    if (at < 0) return null;
    const to = change.direction === "up" ? at - 1 : at + 1;
    next = [...current];
    if (to >= 0 && to < next.length)
      [next[at], next[to]] = [next[to] as string, next[at] as string];
  }
  if (next.length > homeFeaturedLimit || new Set(next).size !== next.length) return null;
  return next;
}

/** What the page says after an action, by the word in the address. */
export const homeFeaturedNotices = {
  dodano: { text: msg("Djelatnost je dodana."), bad: false },
  uklonjeno: { text: msg("Djelatnost je uklonjena s početne."), bad: false },
  pomjereno: { text: msg("Redoslijed je sačuvan."), bad: false },
  puno: { text: msg("Na početnoj mogu stajati najviše tri djelatnosti."), bad: true },
  vec: { text: msg("Ta djelatnost je već istaknuta."), bad: true },
  djelatnost: { text: msg("Ta djelatnost nije objavljena ili ne postoji."), bad: true },
  provjeri: { text: msg("Izmjena nije sačuvana. Pokušaj ponovo."), bad: true },
} as const;
export type HomeFeaturedNotice = keyof typeof homeFeaturedNotices;
export function homeFeaturedNotice(value: unknown): HomeFeaturedNotice | null {
  return typeof value === "string" && Object.hasOwn(homeFeaturedNotices, value)
    ? (value as HomeFeaturedNotice)
    : null;
}
