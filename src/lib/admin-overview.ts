/**
 * What the web administration reads of its numbers: članarine, statistics, and what deserves a
 * word of praise. Every figure comes from a database row. A figure without a source is never sent
 * as 0: it is null, or it is left out and named in docs/ADMIN.md.
 *
 * The readers accept only the documented shape, so a changed or broken answer shows as an error
 * on the screen instead of a wrong number.
 */
import type { MembershipBilling } from "./admin-billing";
import { type ListView, listViewQuery, readListView } from "./admin-list";
import { adminSectionPath } from "./admin-navigation";
import { numbers } from "./admin-today";
import { accountDate, shortDate } from "./display-date";
import { isPackageId, type PackageId, packageIds, packageName, packageReels } from "./packages";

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

/** "Članarine": the membership of every member in one list (src/server/admin-memberships.ts). */
export const membershipFilters = {
  svi: "Svi",
  placaju: "Plaćaju",
  istice: "Ističe ove sedmice",
  provjera: "Čeka provjeru",
  iznad: "Iznad članarine",
  basic: packageName("basic"),
  startup: packageName("startup"),
  business: packageName("business"),
};
export type MembershipFilter = keyof typeof membershipFilters;
export const membershipFilterIds = Object.keys(membershipFilters) as MembershipFilter[];

export const membershipsPerPage = 30;
export type MembershipView = ListView<MembershipFilter>;
export const readMembershipView = (params: URLSearchParams): MembershipView =>
  readListView(params, membershipFilters, "svi");
export const membershipViewQuery = (view: MembershipView) => listViewQuery(view, "svi");
export function membershipListPath(view: MembershipView): string {
  const query = membershipViewQuery(view);
  return `${adminSectionPath("memberships")}${query ? `&${query}` : ""}`;
}

export type MembershipRow = {
  userId: string;
  name: string;
  email: string;
  /** Null for the founder and the administration, who hold no package limit. */
  package: PackageId | null;
  businesses: number;
  businessTitles: string[];
  limit: number | null;
  /** Rooms, apartments or vehicles listed beyond the package, summed over the businesses. */
  unitsOver: number;
  reelsThisWeek: number;
  reelsToday: number;
  billing: MembershipBilling;
  /** A payment of theirs waits for somebody to look at it. */
  held: boolean;
  /** The last membership payment that stands, at its price in KM. */
  lastPayment: { at: string; km: number } | null;
  lastChange: { at: string; reason: string; previous: PackageId } | null;
};
export type AdminMemberships = {
  /** How many members hold each membership, whatever the list is searched for. */
  members: Record<PackageId, number>;
  /** What was paid this month in KM; null while billing is off. */
  paidMonth: number | null;
  counts: Record<MembershipFilter, number>;
  rows: MembershipRow[];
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
  /** Who deserves a word of praise now, whatever the period. */
  positive: PositiveItem[];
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

export function readPositiveItem(value: unknown): PositiveItem {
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
    ownerName: text(row.ownerName, 1000),
    category: filled(row.category, 80),
    city: maybe(row.city, (city) => text(city, 100)),
    value: count(row.value),
    percent,
  };
}
/** Whether an account published more Reels than its članarina names (information only). */
export function reelsOver(pkg: PackageId | null, week: number, today: number): boolean {
  if (!pkg) return false;
  const allowed = packageReels(pkg);
  return allowed.per === "week" ? week > allowed.count : today > allowed.count;
}

/** What an account holds beyond its članarina, in words; an empty list when it holds none. */
export function overPackage(row: MembershipRow): string[] {
  const reasons: string[] = [];
  if (row.limit !== null && row.businesses > row.limit)
    reasons.push(`${row.businesses} djelatnosti od dozvoljenih ${row.limit}`);
  if (row.unitsOver > 0)
    reasons.push(`${counted(row.unitsOver, ["jedinica", "jedinice", "jedinica"])} iznad članarine`);
  if (reelsOver(row.package, row.reelsThisWeek, row.reelsToday))
    reasons.push(`Reelsi: ${row.reelsThisWeek} ove sedmice, ${row.reelsToday} danas`);
  return reasons;
}

const standings = ["exempt", "free", "paid", "manual", "lapsed"] as const;
function membership(value: unknown): MembershipRow {
  const row = exact(value, [
    "userId",
    "name",
    "email",
    "package",
    "businesses",
    "businessTitles",
    "limit",
    "unitsOver",
    "reelsThisWeek",
    "reelsToday",
    "billing",
    "held",
    "lastPayment",
    "lastChange",
  ]);
  const pkg = maybe(row.package, (id) => (isPackageId(id) ? id : bad()));
  const limit = maybe(row.limit, count);
  if ((pkg === null) !== (limit === null)) bad();
  const billing = exact(row.billing, [
    "standing",
    "paidThrough",
    "freeUntil",
    "cancelAtPeriodEnd",
    "paymentProblem",
    "nextPackage",
  ]);
  return {
    userId: filled(row.userId, 128),
    // Nothing but spaces was once accepted as a name.
    name: text(row.name, 1000).trim() || filled(row.email),
    email: filled(row.email),
    package: pkg,
    businesses: count(row.businesses),
    businessTitles: list(row.businessTitles, (title) => filled(title, 120)),
    limit,
    unitsOver: count(row.unitsOver),
    reelsThisWeek: count(row.reelsThisWeek),
    reelsToday: count(row.reelsToday),
    billing: {
      standing: oneOf(billing.standing, standings),
      paidThrough: maybe(billing.paidThrough, instant),
      freeUntil: maybe(billing.freeUntil, instant),
      cancelAtPeriodEnd: billing.cancelAtPeriodEnd === true,
      paymentProblem: billing.paymentProblem === true,
      nextPackage: maybe(billing.nextPackage, (id) => (isPackageId(id) ? id : bad())),
    },
    held: row.held === true,
    lastPayment: maybe(row.lastPayment, (payment) => {
      const item = exact(payment, ["at", "km"]);
      if (typeof item.km !== "number" || !(item.km >= 0)) bad();
      return { at: instant(item.at), km: item.km };
    }),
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
  const row = exact(value, ["members", "paidMonth", "counts", "rows"]);
  const paidMonth = row.paidMonth;
  if (paidMonth !== null && (typeof paidMonth !== "number" || !Number.isFinite(paidMonth))) bad();
  numbers(row.counts, membershipFilterIds);
  return {
    members: packageCounts(row.members),
    paidMonth,
    counts: row.counts as AdminMemberships["counts"],
    rows: list(row.rows, membership, membershipsPerPage),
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
    "positive",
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
    positive: list(row.positive, readPositiveItem, 10),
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
function csvCell(value: string | number | null): string {
  // A number is no formula: a refund stays a number with its minus.
  if (typeof value === "number") return `"${String(value).replace(".", ",")}"`;
  const safe = value && /^[=+\-@\t\r]/.test(value) ? `'${value}` : (value ?? "");
  return `"${safe.replaceAll('"', '""')}"`;
}
/**
 * A table as Excel opens it on a computer set to Bosnian: semicolons between the cells, a comma in
 * a number, and the mark at the start without which č, ć, š, ž and đ come out wrong.
 */
export function csv(rows: (string | number | null)[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}\r\n`;
}

/** "2.140": Bosnian digit groups, without relying on Bosnian data in Intl. */
export function groupDigits(value: number): string {
  const whole = Math.round(Math.abs(value));
  return `${value < 0 ? "−" : ""}${String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

/** "480 KM", "1.250,50 KM"; `exact` writes the feninga of a payment even when there are none. */
export function kmText(value: number, exact = false): string {
  const minor = Math.round(value * 100);
  const rest = minor % 100;
  const feninga = exact || rest ? `,${String(rest).padStart(2, "0")}` : "";
  return `${groupDigits((minor - rest) / 100)}${feninga} KM`;
}

/** "9. 1. 2027.": a day in a table; with `now`, the running year goes unsaid. */
export function plainDate(value: string, now?: Date): string {
  const year = accountDate(value).slice(-5);
  return now && accountDate(now).endsWith(year) ? shortDate(value) : `${shortDate(value)} ${year}`;
}

/** A count and its word as Bosnian bends it: ["nova", "nove", "novih"] gives "1 nova", "4 nove", "9 novih". */
export function counted(
  value: number,
  [one, few, many]: readonly [string, string, string],
): string {
  const ones = value % 10,
    tens = value % 100;
  const word =
    ones === 1 && tens !== 11 ? one : ones > 1 && ones < 5 && (tens < 12 || tens > 14) ? few : many;
  return `${groupDigits(value)} ${word}`;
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
