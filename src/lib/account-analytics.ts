import type { PackageId } from "./packages";

/** The periods the server answers, in days; the screens offer 7, 30 and 365. */
export const analyticsPeriods = [7, 30, 90, 365] as const;
export const shownPeriods = [7, 30, 365] as const;
/** A town is shown from this many opens in the period, so one visitor cannot be told. */
export const analyticsCityMinimum = 5;
export type AnalyticsPeriod = (typeof analyticsPeriods)[number];
export type AnalyticsSource = "search" | "category" | "map" | "reels" | "sponsored" | "other";
export type AnalyticsTouch = "call" | "message" | "map" | "web";
export type AnalyticsPart =
  | "gallery"
  | "menu"
  | "products"
  | "services"
  | "vehicles"
  | "rooms"
  | "meat"
  | "reviews";
/** What is counted per day: opens of the business, each kind of tap, opens of the profile. */
export type AnalyticsMetric = "view" | AnalyticsTouch | "profile";

/**
 * What the owner sees on "Analitika" (his decision of 2026-12-23). What a membership does not
 * include is null and is never sent: Basic gets the totals with calls, messages and directions,
 * Startup adds the days, the record, the web page and the sources, Business the comparison with
 * the previous period, hours, towns, parts, what waits and the export.
 */
export type AccountAnalytics = {
  /** Null for the administrator account, which sees everything. */
  package: PackageId | null;
  businesses: { id: string; title: string }[];
  business: string | null;
  days: AnalyticsPeriod;
  profileViews: number;
  businessViews: number;
  /** `web` from Startup on. */
  touches: Record<Exclude<AnalyticsTouch, "web">, number> & { web?: number };
  /** The period in at most ten equal steps without their days: the small bars on the tiles. */
  trend: Partial<Record<AnalyticsMetric, number[]>>;
  previous:
    | ({ profileViews: number; businessViews: number; touches: number } & {
        byTouch: Record<AnalyticsTouch, number>;
      })
    | null;
  /** The last fourteen days, for the app before 1.1's tabs. */
  daily: { day: string; views: number }[] | null;
  /** The whole period, a bar per day, or per month when it is longer than 30 days. */
  chart:
    | ({ unit: "day" | "month"; from: string[] } & Record<
        Exclude<AnalyticsMetric, "profile">,
        number[]
      >)
    | null;
  /** The best day so far, over everything kept. */
  record: { day: string; views: number } | null;
  sources: Record<AnalyticsSource, number> | null;
  /** The last seven days and the seven before. */
  week: { now: number; before: number } | null;
  peak: { weekday: number; hour: number } | null;
  hours: { weekday: number; hour: number; views: number }[] | null;
  /** The five towns with most opens; a town under `analyticsCityMinimum` is left out. */
  cities: { city: string; views: number }[] | null;
  /** What people open inside the business, most first. */
  parts: { part: AnalyticsPart; views: number; previous: number }[] | null;
  /** Conversations with these businesses that wait for an answer, and since when. */
  waiting: { count: number; since: string } | null;
};

export function analyticsPath(business: string | null, days: AnalyticsPeriod) {
  const params = new URLSearchParams();
  if (business) params.set("djelatnost", business);
  if (days !== 30) params.set("dana", String(days));
  const query = params.toString();
  return `/nalog/analitika${query ? `?${query}` : ""}`;
}

/** Whole percent against the previous period; null when there is nothing to compare with. */
export function analyticsChange(now: number, before: number) {
  return before === 0 ? null : Math.round(((now - before) / before) * 100);
}

/** How a bar is drawn: the record in gold, a day under half the average in red. */
export function barTones(values: readonly number[], unit: "day" | "month") {
  const most = Math.max(0, ...values);
  const average = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  const record = most > 0 ? values.lastIndexOf(most) : -1;
  return {
    most,
    average,
    record,
    tones: values.map((value, index) =>
      value === 0
        ? ("none" as const)
        : index === record
          ? ("record" as const)
          : // Today and a month are not over yet, so they are never called weak.
            unit === "day" && index < values.length - 1 && value < average / 2
            ? ("weak" as const)
            : ("good" as const),
    ),
  };
}
