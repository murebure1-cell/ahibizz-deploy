import type { BusinessMediaAsset } from "./business-media";
import type { Locale } from "./i18n/locales";
import { localNumber } from "./number-format";

export const reelPartBytes = 768 * 1024;
/** 100 MB, the owner's decision of 2026-12-18; migration 0107 holds the same limit. */
export const reelMaxBytes = 100 * 1024 * 1024;
export const reelMaxParts = Math.ceil(reelMaxBytes / reelPartBytes);
export const reelMaxDuration = 90;
export const reelMinDuration = 1;
export const reelPosterEdge = 720;
export const reelBusinessLimit = 3;
export const reelAccountLimit = 12;
/** A published Reel is shown for at most this many hours, then its video and poster are deleted. */
export const reelLifetimeHours = 24;

export type ReelStatus =
  | "uploading"
  | "pending"
  | "published"
  | "rejected"
  | "withdrawn"
  | "expired"
  | "removed";
export type PublicReel = {
  id: string;
  businessId: string;
  businessTitle: string;
  businessLogo: BusinessMediaAsset | null;
  city: string | null;
  title: string;
  caption: string;
  durationMs: number;
  hasPoster: boolean;
  publishedAt: string | null;
  /** Counted views (one per viewer per Reel per day), shown on the card. */
  views: number;
  /** Where its business is, so the app can say "Tuzla · 1,2 km"; null without a pin. */
  latitude: number | null;
  longitude: number | null;
};
export type ReelFeedPage = { items: PublicReel[]; next: string | null };
export type ReelEngagement = {
  likes: number;
  views: number;
  liked: boolean;
  canLike: boolean;
  accountId: string | null;
  /** Saved by the reader; private, always false for a guest. */
  saved: boolean;
  /** Comments the reader can see. */
  comments: number;
};
/** A page of the member's saved Reels that are still published, newest save first. */
export type SavedReelPage = { items: PublicReel[]; page: number; hasMore: boolean; total: number };
export type ReelComment = {
  id: string;
  text: string;
  createdAt: string;
  /** Written by the reader; false for a guest. */
  mine: boolean;
  /** Full name, id and photo for a public profile, "Ime P." without an id otherwise. */
  author: { id: string | null; name: string; photoVersion: number | null };
};
export type ReelCommentPage = {
  items: ReelComment[];
  page: number;
  hasMore: boolean;
  total: number;
};
export const reelCommentMaxLength = 300;
export const reelCommentsPerHour = 20;
export type ManagedReel = Omit<PublicReel, "durationMs" | "businessLogo"> & {
  status: ReelStatus;
  durationMs: number | null;
  reviewReason: string | null;
  createdAt: string;
  /** When a published Reel stops being shown (ISO UTC), otherwise null. */
  expiresAt: string | null;
};

/** Remaining time of a published Reel in Bosnian, e.g. "još 5 h" or "još 20 min". */
export function reelTimeLeft(expiresAt: string, now = Date.now()) {
  const minutes = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 60000));
  if (!minutes) return "ističe sada";
  return minutes >= 60 ? `još ${Math.floor(minutes / 60)} h` : `još ${minutes} min`;
}
export function reelMedia(id: string, kind: "poster" | "video", preview = false) {
  return `/api/reels/media/${id}/${kind}${preview ? "?pregled=1" : ""}`;
}
export function reelDuration(durationMs: number) {
  const seconds = Math.floor(durationMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Thousands and millions in each interface language; the number itself goes through localNumber. */
const compactUnits: Record<Locale, [thousand: string, million: string]> = {
  bs: [" hilj.", " mil."],
  en: ["K", "M"],
  de: [" Tsd.", " Mio."],
  ar: [" ألف", " مليون"],
  tr: [" B", " Mn"],
};

/**
 * A view count short enough for a chip over a Reel's poster: 950, "1,2 hilj.", "1.2K", "3,4 mil.".
 * Rounded down to one decimal, so a card never shows more views than were counted.
 */
export function compactCount(locale: Locale, value: number) {
  const count = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  if (count < 1000) return localNumber(locale, count);
  const [thousand, million] = compactUnits[locale];
  const [scaled, unit] =
    count < 1_000_000 ? [count / 1000, thousand] : [count / 1_000_000, million];
  const shown = Math.floor(scaled * 10) / 10;
  return `${localNumber(locale, shown, { maximumFractionDigits: 1 })}${unit}`;
}

export function reelResubmissionNotice(admin: boolean) {
  if (admin) return "Vlasnik treba ponovo poslati reel.";
  // Reels can be sent from the web and from the Play edition alike.
  return "Povuci ovaj reel i pošalji ga ponovo.";
}
