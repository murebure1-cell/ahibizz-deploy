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
  banner: msg("Velika slika na početnoj, u gradu koji izabereš."),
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

/** Prices in credits per place and duration. */
export type SponsoredPrices = Record<SponsoredKind, Record<SponsoredDays, number>>;
