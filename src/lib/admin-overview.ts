/**
 * What the web administration reads: the overview, the decision board, članarine, statistics and
 * alerts. Every figure comes from a database row. A figure without a source is never sent as 0:
 * it is null, or the tile is left out and named in docs/ADMIN.md.
 *
 * The readers accept only the documented shape, so a changed or broken answer shows as an error
 * on the screen instead of a wrong number.
 */
import { isPackageId, type PackageId, packageIds } from "./packages";

export const decisionKinds = ["nalog", "djelatnost", "reel", "prijava", "investitor"] as const;
export type DecisionKind = (typeof decisionKinds)[number];
export const decisionColumns = ["novo", "dopuna", "rijeseno"] as const;
export type DecisionColumn = (typeof decisionColumns)[number];
export const promotionKinds = ["home", "nearby", "category", "banner"] as const;
export type PromotionKind = (typeof promotionKinds)[number];

export type PositiveItem = {
  kind: "najposjeceniji" | "termini" | "rast";
  businessId: string;
  title: string;
  ownerName: string;
  category: string;
  city: string | null;
  /** Views in 7 days, bookings in 7 days, or views in 30 days. */
  value: number;
  /** Only for growth: per cent against the 30 days before. */
  percent: number | null;
};
export type PromotionItem = {
  id: string;
  businessId: string;
  title: string;
  ownerName: string;
  kind: PromotionKind;
  endsAt: string;
};
export type AdminOverview = {
  accounts: { total: number; thisWeek: number };
  businesses: { active: number; thisMonth: number };
  /** Profile and business views on the Sarajevo calendar day. */
  views: { today: number; yesterday: number };
  /** Appointments, rentals and stays that start this week, cancelled and declined left out. */
  bookings: { week: number; requested: number };
  positive: PositiveItem[];
  promotions: PromotionItem[];
};

export type BusinessFacts = {
  category: string;
  city: string | null;
  address: string | null;
  hasPin: boolean;
  descriptionLength: number;
  photos: number;
  hasLogo: boolean;
  ownerName: string;
  package: PackageId | null;
  verified: boolean;
  status: "draft" | "pending" | "published" | "archived";
  /** When the owner last sent it for review, if known. */
  submittedAt: string | null;
};
export type DecisionRow = {
  kind: DecisionKind;
  id: string;
  title: string;
  detail: string;
  /** When it started waiting, or when it was decided for the done column. */
  at: string;
  column: DecisionColumn;
  outcome: "odobreno" | "vraceno" | null;
  reason: string | null;
  /** Shown, but not decided here (an account that has not confirmed its e-mail yet). */
  readOnly: boolean;
  /** Related business to open. A returned draft has no review target until resubmission. */
  businessId: string | null;
  business: BusinessFacts | null;
};
export type AdminDecisions = { rows: DecisionRow[]; open: number; truncated: boolean };

export type MembershipRow = {
  userId: string;
  name: string;
  /** Null for the founder and the administration, who hold no package limit. */
  package: PackageId | null;
  businesses: number;
  businessTitles: string[];
  limit: number | null;
  /** Rooms, apartments or vehicles listed beyond the package, summed over the businesses. */
  unitsOver: number;
  reelsThisWeek: number;
  reelsToday: number;
  lastChange: { at: string; reason: string; previous: PackageId } | null;
};
export type AdminMemberships = {
  counts: Record<PackageId, number>;
  rows: MembershipRow[];
  truncated: boolean;
};

export const statisticsPeriods = [7, 30, 90] as const;
export type StatisticsPeriod = (typeof statisticsPeriods)[number];
export type AdminStatistics = {
  days: StatisticsPeriod;
  from: string;
  to: string;
  registrations: { day: string; count: number }[];
  registrationsPrevious: number;
  top: {
    businessId: string;
    title: string;
    category: string;
    city: string | null;
    views: number;
    previous: number;
  }[];
  searchByCity: { city: string; views: number }[];
  categories: { name: string; views: number }[];
  funnel: { views: number; messageTouches: number; bookings: number };
  packages: Record<PackageId, number>;
  hours: { weekday: number; hour: number; views: number }[];
};

function bad(): never {
  throw new Error("invalid_admin_answer");
}
type Row = Record<string, unknown>;
function exact(value: unknown, keys: readonly string[]): Row {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key))
  )
    bad();
  return value as Row;
}
function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) bad();
  return value;
}
function text(value: unknown, max = 300): string {
  if (typeof value !== "string" || value.length > max) bad();
  return value;
}
function filled(value: unknown, max = 300): string {
  const result = text(value, max);
  if (!result.trim()) bad();
  return result;
}
function maybe<T>(value: unknown, read: (value: unknown) => T): T | null {
  return value === null ? null : read(value);
}
function instant(value: unknown): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) bad();
  return value;
}
function day(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) bad();
  return value;
}
function list<T>(value: unknown, read: (value: unknown) => T, max = 1000): T[] {
  if (!Array.isArray(value) || value.length > max) bad();
  return value.map(read);
}
function oneOf<T extends string>(value: unknown, options: readonly T[]): T {
  if (typeof value !== "string" || !(options as readonly string[]).includes(value)) bad();
  return value as T;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function businessId(value: unknown): string {
  if (typeof value !== "string" || !uuid.test(value)) bad();
  return value;
}
function packageCounts(value: unknown): Record<PackageId, number> {
  const row = exact(value, packageIds);
  return { basic: count(row.basic), startup: count(row.startup), business: count(row.business) };
}

function positive(value: unknown): PositiveItem {
  const row = exact(value, [
    "kind",
    "businessId",
    "title",
    "ownerName",
    "category",
    "city",
    "value",
    "percent",
  ]);
  const kind = oneOf(row.kind, ["najposjeceniji", "termini", "rast"] as const);
  const percent = maybe(row.percent, count);
  if ((kind === "rast") !== (percent !== null)) bad();
  return {
    kind,
    businessId: businessId(row.businessId),
    title: filled(row.title, 120),
    ownerName: filled(row.ownerName, 100),
    category: filled(row.category, 80),
    city: maybe(row.city, (city) => text(city, 100)),
    value: count(row.value),
    percent,
  };
}
export function readPromotion(value: unknown): PromotionItem {
  const row = exact(value, ["id", "businessId", "title", "ownerName", "kind", "endsAt"]);
  return {
    id: businessId(row.id),
    businessId: businessId(row.businessId),
    title: filled(row.title, 120),
    ownerName: filled(row.ownerName, 100),
    kind: oneOf(row.kind, promotionKinds),
    endsAt: instant(row.endsAt),
  };
}

export function readAdminOverview(value: unknown): AdminOverview {
  const row = exact(value, [
    "accounts",
    "businesses",
    "views",
    "bookings",
    "positive",
    "promotions",
  ]);
  const accounts = exact(row.accounts, ["total", "thisWeek"]);
  const businesses = exact(row.businesses, ["active", "thisMonth"]);
  const views = exact(row.views, ["today", "yesterday"]);
  const bookings = exact(row.bookings, ["week", "requested"]);
  const result: AdminOverview = {
    accounts: { total: count(accounts.total), thisWeek: count(accounts.thisWeek) },
    businesses: { active: count(businesses.active), thisMonth: count(businesses.thisMonth) },
    views: { today: count(views.today), yesterday: count(views.yesterday) },
    bookings: { week: count(bookings.week), requested: count(bookings.requested) },
    positive: list(row.positive, positive, 20),
    promotions: list(row.promotions, readPromotion, 200),
  };
  if (result.bookings.requested > result.bookings.week) bad();
  if (result.businesses.thisMonth > result.businesses.active) bad();
  return result;
}

function facts(value: unknown): BusinessFacts {
  const row = exact(value, [
    "category",
    "city",
    "address",
    "hasPin",
    "descriptionLength",
    "photos",
    "hasLogo",
    "ownerName",
    "package",
    "verified",
    "status",
    "submittedAt",
  ]);
  if (
    typeof row.hasPin !== "boolean" ||
    typeof row.hasLogo !== "boolean" ||
    typeof row.verified !== "boolean"
  )
    bad();
  return {
    category: filled(row.category, 80),
    city: maybe(row.city, (city) => text(city, 100)),
    address: maybe(row.address, (address) => text(address, 200)),
    hasPin: row.hasPin,
    descriptionLength: count(row.descriptionLength),
    photos: count(row.photos),
    hasLogo: row.hasLogo,
    ownerName: filled(row.ownerName, 100),
    package: maybe(row.package, (id) => (isPackageId(id) ? id : bad())),
    verified: row.verified,
    status: oneOf(row.status, ["draft", "pending", "published", "archived"] as const),
    submittedAt: maybe(row.submittedAt, instant),
  };
}
function decision(value: unknown): DecisionRow {
  const row = exact(value, [
    "kind",
    "id",
    "title",
    "detail",
    "at",
    "column",
    "outcome",
    "reason",
    "readOnly",
    "businessId",
    "business",
  ]);
  if (typeof row.readOnly !== "boolean") bad();
  const column = oneOf(row.column, decisionColumns);
  const outcome = maybe(row.outcome, (item) => oneOf(item, ["odobreno", "vraceno"] as const));
  if ((column === "rijeseno") !== (outcome !== null)) bad();
  const kind = oneOf(row.kind, decisionKinds);
  const business = maybe(row.business, facts);
  if (business && kind !== "djelatnost") bad();
  return {
    kind,
    id: filled(row.id, 128),
    title: filled(row.title, 200),
    detail: text(row.detail, 300),
    at: instant(row.at),
    column,
    outcome,
    reason: maybe(row.reason, (reason) => text(reason, 600)),
    readOnly: row.readOnly,
    businessId: maybe(row.businessId, businessId),
    business,
  };
}
export function readAdminDecisions(value: unknown): AdminDecisions {
  const row = exact(value, ["rows", "open", "truncated"]);
  if (typeof row.truncated !== "boolean") bad();
  const rows = list(row.rows, decision, 600);
  const open = count(row.open);
  if (rows.filter((item) => item.column === "novo").length > open) bad();
  return { rows, open, truncated: row.truncated };
}

function membership(value: unknown): MembershipRow {
  const row = exact(value, [
    "userId",
    "name",
    "package",
    "businesses",
    "businessTitles",
    "limit",
    "unitsOver",
    "reelsThisWeek",
    "reelsToday",
    "lastChange",
  ]);
  const pkg = maybe(row.package, (id) => (isPackageId(id) ? id : bad()));
  const limit = maybe(row.limit, count);
  if ((pkg === null) !== (limit === null)) bad();
  return {
    userId: filled(row.userId, 128),
    name: filled(row.name, 100),
    package: pkg,
    businesses: count(row.businesses),
    businessTitles: list(row.businessTitles, (title) => filled(title, 120), 10),
    limit,
    unitsOver: count(row.unitsOver),
    reelsThisWeek: count(row.reelsThisWeek),
    reelsToday: count(row.reelsToday),
    lastChange: maybe(row.lastChange, (change) => {
      const item = exact(change, ["at", "reason", "previous"]);
      return {
        at: instant(item.at),
        reason: filled(item.reason, 500),
        previous: isPackageId(item.previous) ? item.previous : bad(),
      };
    }),
  };
}
export function readAdminMemberships(value: unknown): AdminMemberships {
  const row = exact(value, ["counts", "rows", "truncated"]);
  if (typeof row.truncated !== "boolean") bad();
  return {
    counts: packageCounts(row.counts),
    rows: list(row.rows, membership, 500),
    truncated: row.truncated,
  };
}

export function isStatisticsPeriod(value: unknown): value is StatisticsPeriod {
  return (statisticsPeriods as readonly unknown[]).includes(value);
}
export function readAdminStatistics(value: unknown): AdminStatistics {
  const row = exact(value, [
    "days",
    "from",
    "to",
    "registrations",
    "registrationsPrevious",
    "top",
    "searchByCity",
    "categories",
    "funnel",
    "packages",
    "hours",
  ]);
  if (!isStatisticsPeriod(row.days)) bad();
  const funnel = exact(row.funnel, ["views", "messageTouches", "bookings"]);
  const registrations = list(
    row.registrations,
    (item) => {
      const entry = exact(item, ["day", "count"]);
      return { day: day(entry.day), count: count(entry.count) };
    },
    90,
  );
  if (registrations.length !== row.days) bad();
  return {
    days: row.days,
    from: day(row.from),
    to: day(row.to),
    registrations,
    registrationsPrevious: count(row.registrationsPrevious),
    top: list(
      row.top,
      (item) => {
        const entry = exact(item, ["businessId", "title", "category", "city", "views", "previous"]);
        return {
          businessId: businessId(entry.businessId),
          title: filled(entry.title, 120),
          category: filled(entry.category, 80),
          city: maybe(entry.city, (city) => text(city, 100)),
          views: count(entry.views),
          previous: count(entry.previous),
        };
      },
      10,
    ),
    searchByCity: list(
      row.searchByCity,
      (item) => {
        const entry = exact(item, ["city", "views"]);
        return { city: filled(entry.city, 100), views: count(entry.views) };
      },
      10,
    ),
    categories: list(
      row.categories,
      (item) => {
        const entry = exact(item, ["name", "views"]);
        return { name: filled(entry.name, 80), views: count(entry.views) };
      },
      12,
    ),
    funnel: {
      views: count(funnel.views),
      messageTouches: count(funnel.messageTouches),
      bookings: count(funnel.bookings),
    },
    packages: packageCounts(row.packages),
    hours: list(
      row.hours,
      (item) => {
        const entry = exact(item, ["weekday", "hour", "views"]);
        const weekday = count(entry.weekday),
          hour = count(entry.hour);
        if (weekday < 1 || weekday > 7 || hour > 23) bad();
        return { weekday, hour, views: count(entry.views) };
      },
      168,
    ),
  };
}

/** Per cent change, or null when there is nothing to compare with (never "+∞ %"). */
export function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** A share in whole per cent; null when the whole is 0. */
export function share(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** Spreadsheet-safe CSV cell: quoted, and a leading formula sign is neutralised. */
export function csvCell(value: string | number | null): string {
  const raw = value === null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
export function csv(rows: (string | number | null)[][]): string {
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/** "2.140": Bosnian digit groups, without relying on Bosnian data in Intl. */
export function groupDigits(value: number): string {
  const whole = Math.round(Math.abs(value));
  return `${value < 0 ? "−" : ""}${String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

/** "+18 %", "−7 %", "0 %". */
export function signedPercent(value: number): string {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)} %`;
}

/** The trailing average of the last up to seven values, for the line over the daily bars. */
export function trailingAverage(values: readonly number[], window = 7): number[] {
  return values.map((_, index) => {
    const part = values.slice(Math.max(0, index - window + 1), index + 1);
    return part.reduce((sum, value) => sum + value, 0) / part.length;
  });
}
