/**
 * The packages the owner set on 2026-11-25 (docs/PROIZVOD.md). A package decides how many
 * businesses an account may keep; it never grants an identity or Halal badge. The names are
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
  /** In convertible marks (KM) a month. */
  monthlyPrice: number;
  /** Months at the start that cost nothing. */
  freeMonths: number;
  reels: PackageReels;
};

// The one place the package facts are kept. Showing a price activates nothing: charging is not
// switched on, and an administrator sets an account's package (docs/BILLING.md). The Reels
// numbers are the owner's terms; the code does not enforce them by package yet.
const catalogue: Record<PackageId, PackageFacts> = {
  basic: {
    name: "Basic",
    businessLimit: 1,
    monthlyPrice: 19.9,
    freeMonths: 12,
    reels: { count: 1, per: "week" },
  },
  startup: {
    name: "Startup",
    businessLimit: 3,
    monthlyPrice: 39.9,
    freeMonths: 0,
    reels: { count: 3, per: "week" },
  },
  business: {
    name: "Business",
    businessLimit: 10,
    monthlyPrice: 79.9,
    freeMonths: 0,
    reels: { count: 1, per: "day" },
  },
};

export function isPackageId(value: unknown): value is PackageId {
  return typeof value === "string" && (packageIds as readonly string[]).includes(value);
}
export function packageName(id: PackageId): string {
  return catalogue[id].name;
}
export function packageBusinessLimit(id: PackageId): number {
  return catalogue[id].businessLimit;
}

/** The monthly price in convertible marks; format it for the reader where it is shown. */
export function packageMonthlyPrice(id: PackageId): number {
  return catalogue[id].monthlyPrice;
}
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
  "Tvoj paket ne dozvoljava još jednu djelatnost. Basic dozvoljava jednu, Startup do 3, a Business do 10.",
);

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
