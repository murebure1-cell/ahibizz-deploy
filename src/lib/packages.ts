/**
 * The packages the owner set on 2026-11-25, priced anew on 2026-11-30 (docs/PROIZVOD.md). A
 * package decides how many
 * businesses an account may keep and how many rooms/apartments or vehicles each of its
 * businesses may list; it never grants an identity or Halal badge. The names are
 * product names and stay untranslated.
 */
import { msg } from "./i18n/translate";

export const packageIds = ["basic", "startup", "business"] as const;
export type PackageId = (typeof packageIds)[number];

/** How many Reels a package allows, counted per account across all its businesses. */
export type PackageReels = { count: number; per: "week" | "day" };
type PackageFacts = {
  name: string;
  businessLimit: number;
  /** Rooms/apartments, or vehicles, one business may list (owner's decision of 2026-11-30). */
  unitLimit: number;
  /** In convertible marks (KM) a month. */
  monthlyPrice: number;
  /** What the web checkout charges a month, in euro cents: a fixed number, never computed from KM. */
  monthlyChargeEurCents: number;
  /** Months at the start that cost nothing. */
  freeMonths: number;
  reels: PackageReels;
};

/**
 * The most rooms/apartments, or vehicles, one business may list under any package: the slot
 * range of stay_unit and rental_vehicle (migration 0070). Business, the founder and the
 * administration reach only this.
 */
export const unitCeiling = 200;

// The one place the package facts are kept. Showing a price activates nothing. An administrator
// sets an account's package by hand (docs/BILLING.md); with web billing on (AHIBIZZ_BILLING,
// src/server/billing) a paid membership sets it too, and charges `monthlyChargeEurCents`. The Reels
// numbers are the owner's terms; the code does not enforce them by package yet.
const catalogue: Record<PackageId, PackageFacts> = {
  basic: {
    name: "Basic",
    businessLimit: 1,
    unitLimit: 1,
    monthlyPrice: 29.9,
    monthlyChargeEurCents: 1529,
    freeMonths: 12,
    reels: { count: 1, per: "week" },
  },
  startup: {
    name: "Startup",
    businessLimit: 3,
    unitLimit: 3,
    monthlyPrice: 49.9,
    monthlyChargeEurCents: 2551,
    freeMonths: 0,
    reels: { count: 3, per: "week" },
  },
  business: {
    name: "Business",
    businessLimit: 10,
    // "As many as he wants"; the database keeps a technical ceiling (migration 0070).
    unitLimit: unitCeiling,
    monthlyPrice: 89.9,
    monthlyChargeEurCents: 4597,
    freeMonths: 0,
    reels: { count: 1, per: "day" },
  },
};

/**
 * Enterprise (owner's decision of 2026-11-30): everything in Business and more, on terms agreed
 * one by one. It is an offer shown on the landing page with a way to write to us, not a package:
 * it has no id in `packageIds`, an account cannot hold it or be given it, and it has no price
 * and no checkout. Like every package it never grants a verification or Halal badge.
 */
export const enterpriseOffer = { name: "Enterprise", contactHref: "/pomoc#kontakt" } as const;

export function isPackageId(value: unknown): value is PackageId {
  return typeof value === "string" && (packageIds as readonly string[]).includes(value);
}
export function packageName(id: PackageId): string {
  return catalogue[id].name;
}
export function packageBusinessLimit(id: PackageId): number {
  return catalogue[id].businessLimit;
}

export function packageUnitLimit(id: PackageId): number {
  return catalogue[id].unitLimit;
}

/**
 * What one business may list, from its owner's account. The founder and administration accounts
 * hold no package limit and are treated like Business; `package` is then null.
 */
export type UnitAllowance = { package: PackageId | null; limit: number };
export function unitAllowance(owner: {
  package: PackageId;
  role: string;
  founder: boolean;
}): UnitAllowance {
  if (owner.founder || owner.role !== "member") return { package: null, limit: unitCeiling };
  return { package: owner.package, limit: packageUnitLimit(owner.package) };
}
/**
 * True when a business has no room for another unit. A business that already lists more than its
 * package allows (after a package change) keeps them; it only cannot add one.
 */
export function unitLimitReached(listed: number, allowance: UnitAllowance): boolean {
  return listed >= allowance.limit;
}
/** Whether the screen names the package rule; Business has no ceiling worth showing. */
export function unitLimitShown(allowance: UnitAllowance): boolean {
  return allowance.package !== null && allowance.package !== "business";
}

/** The monthly price in convertible marks; format it for the reader where it is shown. */
export function packageMonthlyPrice(id: PackageId): number {
  return catalogue[id].monthlyPrice;
}
/** The monthly charge of the web checkout in euro cents (the amount actually charged). */
export function packageMonthlyChargeEurCents(id: PackageId): number {
  return catalogue[id].monthlyChargeEurCents;
}
/** Basic 0, Startup 1, Business 2: which of two packages is the higher one. */
export function packageRank(id: PackageId): number {
  return packageIds.indexOf(id);
}
/** The fixed rate of the convertible mark, as shown beside a price in euros. */
export const kmPerEur = 1.95583;
export function packageFreeMonths(id: PackageId): number {
  return catalogue[id].freeMonths;
}
export function packageReels(id: PackageId): PackageReels {
  return catalogue[id].reels;
}

/** Said wherever an account with a full package reaches for one more business. */
/** True when a package with a known limit has no room for another business. */
export function businessLimitReached(facts: { businesses: number; businessLimit: number | null }) {
  return facts.businessLimit !== null && facts.businesses >= facts.businessLimit;
}
export const packageFullText = msg(
  "Tvoja članarina ne dozvoljava još jednu djelatnost. Basic dozvoljava jednu, Startup do 3, a Business do 10.",
);
/** Said when a business with a full package reaches for one more room or apartment. */
export const stayPackageFullText = msg(
  "Tvoja članarina ne dozvoljava još jednu jedinicu u ovoj djelatnosti. Basic dozvoljava jednu, Startup do 3, a Business koliko želiš.",
);
/** Said when a business with a full package reaches for one more vehicle. */
export const rentalPackageFullText = msg(
  "Tvoja članarina ne dozvoljava još jedan automobil u ovoj djelatnosti. Basic dozvoljava jedan, Startup do 3, a Business koliko želiš.",
);

/**
 * Said instead of the three texts above to an account whose free Basic year ended unpaid (web
 * billing on): nothing is deleted, it only cannot add until it pays. Shown with a link to
 * "Moja članarina".
 */
export const membershipLapsedText = msg(
  "Besplatna godina je istekla. Plati Basic da dodaješ djelatnosti, sobe i vozila. Ništa nije obrisano.",
);
/** "Moja članarina", where a membership is paid and managed. */
export const membershipPath = "/naplata";
/** A unit allowance of nothing under Basic is the lapsed account's (server/account-package.ts). */
export function lapsedUnitAllowance(allowance: UnitAllowance | undefined): boolean {
  return allowance?.package === "basic" && allowance.limit === 0;
}

export type AccountPackageDecision = {
  previousPackage: PackageId;
  package: PackageId;
  reason: string;
  actorName: string | null;
  at: string;
};
/** What an administrator sees before changing an account's package. */
export type AccountPackageSnapshot = {
  id: string;
  subjectLabel: string;
  identity: string;
  package: PackageId;
  version: number;
  businesses: number;
  businessLimit: number;
  lastDecision: AccountPackageDecision | null;
};
export type AccountPackageInput = { package: PackageId; expectedVersion: number; reason: string };

function invalid(): never {
  throw new Error("invalid_account_package_response");
}
function exact(value: unknown, fields: readonly string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== fields.length ||
    fields.some((key) => !Object.hasOwn(value, key))
  )
    invalid();
  return value as Record<string, unknown>;
}
function count(value: unknown, maximum: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= maximum;
}
function label(value: unknown, maximum: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maximum;
}

/** Accept only the documented fields for the account that was asked about. */
export function readAccountPackage(value: unknown, expectedId: string): AccountPackageSnapshot {
  const row = exact(value, [
    "id",
    "subjectLabel",
    "identity",
    "package",
    "version",
    "businesses",
    "businessLimit",
    "lastDecision",
  ]);
  if (
    row.id !== expectedId ||
    !label(row.subjectLabel, 1000) ||
    !label(row.identity, 254) ||
    !isPackageId(row.package) ||
    !count(row.version, 2147483646) ||
    !count(row.businesses, 1000000) ||
    row.businessLimit !== packageBusinessLimit(row.package)
  )
    invalid();
  let lastDecision: AccountPackageDecision | null = null;
  if (row.lastDecision !== null) {
    const decision = exact(row.lastDecision, [
      "previousPackage",
      "package",
      "reason",
      "actorName",
      "at",
    ]);
    if (
      row.version === 0 ||
      !isPackageId(decision.previousPackage) ||
      decision.package !== row.package ||
      decision.previousPackage === decision.package ||
      !label(decision.reason, 500) ||
      (decision.actorName !== null && !label(decision.actorName, 1000)) ||
      typeof decision.at !== "string" ||
      !Number.isFinite(Date.parse(decision.at))
    )
      invalid();
    lastDecision = {
      previousPackage: decision.previousPackage,
      package: row.package,
      reason: decision.reason,
      actorName: decision.actorName,
      at: decision.at,
    };
  } else if (row.version !== 0 || row.package !== "basic") invalid();
  return {
    id: expectedId,
    subjectLabel: row.subjectLabel,
    identity: row.identity,
    package: row.package,
    version: row.version,
    businesses: row.businesses,
    businessLimit: packageBusinessLimit(row.package),
    lastDecision,
  };
}
