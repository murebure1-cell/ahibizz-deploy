/**
 * "Akcije s QR kodom" (docs/RAST.md, section 3): what a business announces, how the input is
 * checked and how the benefit reads. Shared by the server, the owner's screens and the public
 * list. The rules the owner accepted on 2026-12-16 with "kreni s akcijama": 5 to 50 percent,
 * at most 30 days, once / daily / weekly per person, and the offer is frozen after its first use.
 */

import type { Locale } from "./i18n/locales";
import { msg, type Translate } from "./i18n/translate";
import { localNumber } from "./number-format";
import type { PackageId } from "./packages";

export const offerKinds = ["percent", "amount", "gift"] as const;
export type OfferKind = (typeof offerKinds)[number];
export const offerRepeats = ["once", "daily", "weekly"] as const;
export type OfferRepeat = (typeof offerRepeats)[number];

export const offerLimits = {
  title: 50,
  gift: 60,
  terms: 300,
  percentMin: 5,
  percentMax: 50,
  /** In fenings: 1 KM to 1000 KM. */
  amountMin: 100,
  amountMax: 100_000,
  days: 30,
  maxTotal: 100_000,
} as const;

/**
 * Live offers one business may have at a time (docs/RAST.md, open question 1, recommendation):
 * offers are the strongest reason for a customer to open the app, so Basic keeps one.
 * The founder and the administration count as Business.
 */
const liveOffers: Record<PackageId, number> = { basic: 1, startup: 3, business: 10 };
export function offerLimit(packageId: PackageId | null): number {
  return packageId ? liveOffers[packageId] : liveOffers.business;
}

export type OfferInput = {
  title: string;
  kind: OfferKind;
  /** Percent (5–50) or fenings (100–100000); null for a gift. */
  value: number | null;
  gift: string | null;
  terms: string | null;
  repeat: OfferRepeat;
  /** YYYY-MM-DD on Sarajevo's clock. */
  startsOn: string;
  endsOn: string;
  maxTotal: number | null;
  /** A slot of the business gallery (1–8); the server checks that it holds a picture. */
  photoSlot: number | null;
  /** false publishes without the "Akcija u blizini" notification. */
  notify: boolean;
};

export type PublicOffer = {
  id: string;
  businessId: string;
  businessTitle: string;
  city: string | null;
  title: string;
  kind: OfferKind;
  value: number | null;
  gift: string | null;
  terms: string | null;
  repeat: OfferRepeat;
  startsOn: string;
  endsOn: string;
  /** Read through /api/business-media/public/{businessId}/gallery/{slot}. */
  photoSlot: number | null;
};

/** The buyer's code (board Akcija-qr): a QR (`token`) and "ZRNO · 4821" (`label` · `code`). */
export type OfferPass = {
  id: string;
  token: string;
  code: string;
  label: string;
  expiresAt: string;
  secondsLeft: number;
  offer: PublicOffer;
};
export type OfferPassState = {
  state: "waiting" | "used" | "expired";
  checkCode: string | null;
  at: string | null;
};

export type OfferState = "upcoming" | "live" | "ended";
export type OwnOffer = PublicOffer & {
  maxTotal: number | null;
  state: OfferState;
  uses: number;
  usesToday: number;
};

/** One use as the counter screen lists it: first name, initial, time and the check code. */
export type OfferUse = { name: string; at: string; checkCode: string };

export class OfferInputError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
const bad = (code = "INVALID_OFFER"): never => {
  throw new OfferInputError(code);
};

const isoDay = /^\d{4}-\d{2}-\d{2}$/;
function day(value: unknown): string {
  if (typeof value !== "string" || !isoDay.test(value)) bad();
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) bad();
  return value as string;
}
function text(value: unknown, max: number, required: boolean): string | null {
  if (value === undefined || value === null || value === "") return required ? bad() : null;
  if (typeof value !== "string") bad();
  const clean = (value as string).trim();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are refused.
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(clean)) bad();
  if (!clean) return required ? bad() : null;
  if (clean.length > max || (required && clean.length < 2)) bad();
  return clean;
}
function whole(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max)
    bad();
  return value as number;
}
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * The owner's new offer, checked field by field; `today` is Sarajevo's date. The database checks
 * the same rules again (migration 0102).
 */
export function readOfferInput(input: unknown, today: string): OfferInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) bad();
  const value = input as Record<string, unknown>;
  const allowed = new Set([
    "title",
    "kind",
    "value",
    "gift",
    "terms",
    "repeat",
    "startsOn",
    "endsOn",
    "maxTotal",
    "photoSlot",
    "notify",
  ]);
  if (Object.keys(value).some((key) => !allowed.has(key))) bad();
  const title = text(value.title, offerLimits.title, true) as string;
  if (!offerKinds.includes(value.kind as OfferKind)) bad();
  const kind = value.kind as OfferKind;
  if (!offerRepeats.includes(value.repeat as OfferRepeat)) bad();
  const repeat = value.repeat as OfferRepeat;
  const amount =
    kind === "percent"
      ? whole(value.value, offerLimits.percentMin, offerLimits.percentMax)
      : kind === "amount"
        ? whole(value.value, offerLimits.amountMin, offerLimits.amountMax)
        : value.value === undefined || value.value === null
          ? null
          : bad();
  const gift = kind === "gift" ? text(value.gift, offerLimits.gift, true) : null;
  if (kind !== "gift" && value.gift !== undefined && value.gift !== null && value.gift !== "")
    bad();
  const terms = text(value.terms, offerLimits.terms, false);
  const startsOn = day(value.startsOn);
  const endsOn = day(value.endsOn);
  if (startsOn < today) bad("OFFER_STARTS_IN_PAST");
  if (endsOn < startsOn || daysBetween(startsOn, endsOn) > offerLimits.days) bad("OFFER_TOO_LONG");
  const maxTotal =
    value.maxTotal === undefined || value.maxTotal === null
      ? null
      : whole(value.maxTotal, 1, offerLimits.maxTotal);
  const slot = value.photoSlot;
  if (
    slot !== undefined &&
    slot !== null &&
    (typeof slot !== "number" || !Number.isInteger(slot) || slot < 1 || slot > 8)
  )
    bad("OFFER_PHOTO_INVALID");
  const photoSlot = (slot as number | null | undefined) ?? null;
  if (value.notify !== undefined && typeof value.notify !== "boolean") bad();
  const notify = value.notify !== false;
  return {
    title,
    kind,
    value: amount,
    gift,
    terms,
    repeat,
    startsOn,
    endsOn,
    maxTotal,
    photoSlot,
    notify,
  };
}

/** "5% popusta", "10 KM popusta" or the gift itself. */
export function offerBenefit(
  offer: Pick<PublicOffer, "kind" | "value" | "gift">,
  t: Translate,
  locale: Locale,
): string {
  if (offer.kind === "percent") return t("{value}% popusta", { value: offer.value ?? 0 });
  if (offer.kind === "amount")
    return t("{value} KM popusta", {
      value: localNumber(locale, (offer.value ?? 0) / 100, { maximumFractionDigits: 2 }),
    });
  return offer.gift ?? "";
}

export const offerRepeatLabel: Record<OfferRepeat, string> = {
  once: msg("Jednom po osobi"),
  daily: msg("Jednom dnevno po osobi"),
  weekly: msg("Jednom sedmično po osobi"),
};

/** The address in the QR code: the customer's camera opens it. */
export function offerScanPath(token: string): string {
  return `/k/${token}`;
}
