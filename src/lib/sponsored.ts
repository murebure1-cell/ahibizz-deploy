import { msg } from "./i18n/translate";

/**
 * "Sponzorisano" (the owner's decision of 2026-12-07): four places, each for 7, 14 or 30 days,
 * paid with Ahi krediti. The places are the kinds of promotion_order (migration 0054); their
 * prices are the rows of promotion_price, 1 KM = 10 credits. A place always carries the label
 * "Sponzorisano" and never grants a verification or Halal badge.
 */
export const sponsoredKinds = ["banner", "nearby", "category", "home"] as const;
export type SponsoredKind = (typeof sponsoredKinds)[number];
export const sponsoredDays = [7, 14, 30] as const;
export type SponsoredDays = (typeof sponsoredDays)[number];

/**
 * How far a place is seen (the owner's decision of 2026-12-22, migration 0131): a banner and
 * "Prvi u kategoriji" are bought for a city, a country or the whole world, narrowest first.
 */
export const sponsoredReaches = ["city", "country", "world"] as const;
export type SponsoredReach = (typeof sponsoredReaches)[number];
export type SponsoredReachKind = "banner" | "category";
export const hasReach = (kind: SponsoredKind): kind is SponsoredReachKind =>
  kind === "banner" || kind === "category";
export const isSponsoredReach = (value: unknown): value is SponsoredReach =>
  (sponsoredReaches as readonly unknown[]).includes(value);
/** The reaches wider than the one a place already has; all of them while it is off. */
export const widerReaches = (reach?: SponsoredReach): SponsoredReach[] =>
  sponsoredReaches.slice(reach ? sponsoredReaches.indexOf(reach) + 1 : 0);
export const reachNames: Record<SponsoredReach, string> = {
  city: msg("Grad"),
  country: msg("Država"),
  world: msg("Cijeli svijet"),
};

export const sponsoredPath = "/naplata/sponzorisano";
/** "Ahi krediti", where the credits are bought. */
export const creditsPath = "/naplata/krediti";
export const advertisingPath = "/oglasavanje";
/** A banner picture as uploaded: at most 1 MB; it is stored as WebP of at most 1600 × 1200. */
export const sponsoredImageMaxBytes = 1048576;

export const sponsoredNames: Record<SponsoredKind, string> = {
  banner: msg("Baner na početnoj"),
  nearby: msg("Prvi u blizini"),
  category: msg("Prvi u kategoriji"),
  home: msg("Prvi u pretrazi"),
};
export const sponsoredLines: Record<SponsoredKind, string> = {
  banner: msg("Velika slika na početnoj, u gradu, državi ili cijelom svijetu."),
  nearby: msg("Prvi na listi „U blizini” i istaknut marker na mapi."),
  category: msg("Prvi među djelatnostima svoje kategorije."),
  home: msg("Prvi u rezultatima pretrage."),
};

export function isSponsoredKind(value: unknown): value is SponsoredKind {
  return typeof value === "string" && (sponsoredKinds as readonly string[]).includes(value);
}
export function isSponsoredDays(value: unknown): value is SponsoredDays {
  return typeof value === "number" && (sponsoredDays as readonly number[]).includes(value);
}

/** Credits for a price in feninga (promotion_price.amount_bam_minor); null if not whole. */
export function creditsOfPrice(amountBamMinor: number): number | null {
  return Number.isSafeInteger(amountBamMinor) && amountBamMinor > 0 && amountBamMinor % 10 === 0
    ? amountBamMinor / 10
    : null;
}

/** Prices in credits per place and duration; a banner's and a category's are for one city. */
export type SponsoredPrices = Record<SponsoredKind, Record<SponsoredDays, number>>;
/** Prices in credits of the places bought for a city, a country or the whole world. */
export type SponsoredReachPrices = Record<
  SponsoredReachKind,
  Record<SponsoredReach, Record<SponsoredDays, number>>
>;

/** "Sponzorisano" opened with a choice already made on the profile's tab "Isticanje". */
export type SponsoredChoice = { kind: SponsoredKind; reach: SponsoredReach; days: SponsoredDays };
export function sponsoredChoicePath({
  business,
  kind,
  reach,
  days,
}: SponsoredChoice & { business: string }): string {
  return `${sponsoredPath}?${new URLSearchParams({
    djelatnost: business,
    mjesto: kind,
    domet: reach,
    dana: String(days),
  })}`;
}
/** The choice in the address; null unless the whole of it is one the screen offers. */
export function readSponsoredChoice(
  query: Record<string, string | string[] | undefined>,
): SponsoredChoice | null {
  const days = Number(query.dana);
  return isSponsoredKind(query.mjesto) && isSponsoredReach(query.domet) && isSponsoredDays(days)
    ? { kind: query.mjesto, reach: query.domet, days }
    : null;
}
