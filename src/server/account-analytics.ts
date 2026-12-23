import type { Pool, PoolClient } from "pg";
import {
  type AccountAnalytics,
  type AnalyticsMetric,
  type AnalyticsPart,
  type AnalyticsPeriod,
  type AnalyticsSource,
  analyticsCityMinimum,
  analyticsPeriods,
} from "../lib/account-analytics";
import { isPackageId, type PackageId } from "../lib/packages";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import type { AuthService } from "./auth/service";

type Query = Pick<PoolClient, "query">;
const today = "(clock_timestamp() AT TIME ZONE 'Europe/Sarajevo')::date";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AnalyticsInput = { business: string | null; days: AnalyticsPeriod; csv: boolean };

/** "?djelatnost=…&dana=7|30|90|365&izvoz=csv", each at most once. */
export function readAnalyticsInput(params: URLSearchParams): AnalyticsInput {
  const keys = [...params.keys()];
  if (
    keys.some((key) => !["djelatnost", "dana", "izvoz"].includes(key)) ||
    new Set(keys).size !== keys.length
  )
    throw new AccountAccessError(400, "INVALID_ANALYTICS_QUERY");
  const business = params.get("djelatnost");
  const days = Number(params.get("dana") ?? 30);
  const csv = params.get("izvoz");
  if (
    (business !== null && !uuid.test(business)) ||
    !analyticsPeriods.includes(days as AnalyticsPeriod) ||
    (csv !== null && csv !== "csv")
  )
    throw new AccountAccessError(400, "INVALID_ANALYTICS_QUERY");
  return {
    business: business?.toLowerCase() ?? null,
    days: days as AnalyticsPeriod,
    csv: csv === "csv",
  };
}

/** The same rule as "Moj profil": founder shows Business, the administrator sees everything. */
async function accountPackage(client: Query, user: string): Promise<PackageId | null> {
  const row = (
    await client.query<{ role: string; founder: boolean; held: string }>(
      `SELECT u.role,u.founder,COALESCE((SELECT package FROM account_package p WHERE p.user_id=u.id),'basic') AS held
       FROM auth_user u WHERE u.id=$1`,
      [user],
    )
  ).rows[0];
  if (!row) throw new AccountAccessError(404, "ACCOUNT_NOT_FOUND");
  if (row.founder) return "business";
  if (row.role !== "member") return null;
  return isPackageId(row.held) ? row.held : "basic";
}

/** What one day counted; the screens' totals, bars and trends are all sums of these. */
type Day = { day: string } & Record<AnalyticsMetric, number>;

/** Every day of the period `offset` periods back, oldest first; a day without a row is zeros. */
async function readDays(client: Query, user: string, ids: string[], days: number, offset = 0) {
  const last = `${today} - ${days * offset}`;
  return (
    await client.query<Day>(
      `SELECT to_char(d.day,'YYYY-MM-DD') AS day, COALESCE(v.views,0)::integer AS view,
         COALESCE(t.call,0)::integer AS call, COALESCE(t.message,0)::integer AS message,
         COALESCE(t.map,0)::integer AS map, COALESCE(t.web,0)::integer AS web,
         COALESCE(p.views,0)::integer AS profile
       FROM generate_series(${last} - ${days - 1}, ${last}, interval '1 day') AS d(day)
       LEFT JOIN (SELECT day, sum(views) AS views FROM business_view_day
          WHERE business_id=ANY($2::uuid[]) GROUP BY day) v ON v.day=d.day::date
       LEFT JOIN (SELECT day, sum(touches) FILTER (WHERE kind='call') AS call,
            sum(touches) FILTER (WHERE kind='message') AS message,
            sum(touches) FILTER (WHERE kind='map') AS map,
            sum(touches) FILTER (WHERE kind='web') AS web
          FROM business_touch_day WHERE business_id=ANY($2::uuid[]) GROUP BY day) t ON t.day=d.day::date
       LEFT JOIN profile_view_day p ON p.user_id=$1 AND p.day=d.day::date
       ORDER BY d.day`,
      [user, ids],
    )
  ).rows;
}

const total = (rows: readonly Day[], metric: AnalyticsMetric) =>
  rows.reduce((sum, row) => sum + row[metric], 0);
const touchTotals = (rows: readonly Day[]) => ({
  call: total(rows, "call"),
  message: total(rows, "message"),
  map: total(rows, "map"),
  web: total(rows, "web"),
});

/** The days in at most ten equal steps. */
export function trendOf(rows: readonly Day[], metric: AnalyticsMetric) {
  const steps = Math.min(10, rows.length);
  const trend = new Array<number>(steps).fill(0);
  rows.forEach((row, index) => {
    const step = Math.floor((index * steps) / rows.length);
    trend[step] = (trend[step] ?? 0) + row[metric];
  });
  return trend;
}

/** A bar per day, or per month over 30 days. */
export function chartOf(rows: readonly Day[]): NonNullable<AccountAnalytics["chart"]> {
  const unit = rows.length > 30 ? ("month" as const) : ("day" as const);
  const groups = new Map<string, Day[]>();
  for (const row of rows) {
    const key = unit === "month" ? row.day.slice(0, 7) : row.day;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const bars = [...groups.values()];
  const values = (metric: AnalyticsMetric) => bars.map((group) => total(group, metric));
  return {
    unit,
    from: bars.map((group) => group[0]?.day ?? ""),
    view: values("view"),
    call: values("call"),
    message: values("message"),
    map: values("map"),
    web: values("web"),
  };
}

export async function readAnalytics(
  client: Query,
  user: string,
  input: AnalyticsInput,
): Promise<AccountAnalytics> {
  const pack = await accountPackage(client, user);
  const businesses = (
    await client.query<{ id: string; title: string }>(
      `SELECT id,title FROM directory_business WHERE owner_user_id=$1 AND deleted_at IS NULL
       AND status<>'archived' ORDER BY (status='published') DESC, updated_at DESC, id LIMIT 50`,
      [user],
    )
  ).rows;
  if (input.business && !businesses.some((item) => item.id === input.business))
    throw new AccountAccessError(404, "BUSINESS_NOT_FOUND");
  const ids = input.business ? [input.business] : businesses.map((item) => item.id);
  const days = input.days;
  const window = (column: string, offset: number) =>
    `${column} > ${today} - ${days * (offset + 1)} AND ${column} <= ${today} - ${days * offset}`;
  const full = pack === null || pack === "business";
  const detailed = full || pack === "startup";
  const rows = await readDays(client, user, ids, days);
  const { web, ...touches } = touchTotals(rows);
  const metrics: AnalyticsMetric[] = ["view", "call", "message", "map", "profile"];
  if (detailed) metrics.push("web");
  const result: AccountAnalytics = {
    package: pack,
    businesses,
    business: input.business,
    days,
    profileViews: total(rows, "profile"),
    businessViews: total(rows, "view"),
    touches: detailed ? { ...touches, web } : touches,
    trend: Object.fromEntries(metrics.map((metric) => [metric, trendOf(rows, metric)])),
    previous: null,
    daily: null,
    chart: null,
    record: null,
    sources: null,
    week: null,
    peak: null,
    hours: null,
    cities: null,
    parts: null,
    waiting: null,
  };
  if (detailed) {
    result.chart = chartOf(rows);
    const fortnight = await readDays(client, user, ids, 14);
    result.daily = fortnight.map(({ day, view }) => ({ day, views: view }));
    if (full)
      result.week = {
        now: total(fortnight.slice(7), "view"),
        before: total(fortnight.slice(0, 7), "view"),
      };
    result.record =
      (
        await client.query<{ day: string; views: number }>(
          `SELECT to_char(day,'YYYY-MM-DD') AS day, sum(views)::integer AS views FROM business_view_day
           WHERE business_id=ANY($1::uuid[]) GROUP BY business_view_day.day HAVING sum(views)>0
           ORDER BY views DESC, business_view_day.day DESC LIMIT 1`,
          [ids],
        )
      ).rows[0] ?? null;
    const sources: Record<AnalyticsSource, number> = {
      search: 0,
      category: 0,
      map: 0,
      reels: 0,
      sponsored: 0,
      other: 0,
    };
    for (const row of (
      await client.query<{ source: AnalyticsSource; value: number }>(
        `SELECT source, sum(views)::integer AS value FROM business_source_day
         WHERE business_id=ANY($1::uuid[]) AND ${window("day", 0)} GROUP BY source`,
        [ids],
      )
    ).rows)
      sources[row.source] = row.value;
    result.sources = sources;
  }
  if (full) {
    const before = await readDays(client, user, ids, days, 1);
    const byTouch = touchTotals(before);
    result.previous = {
      profileViews: total(before, "profile"),
      businessViews: total(before, "view"),
      touches: byTouch.call + byTouch.message + byTouch.map + byTouch.web,
      byTouch,
    };
    result.hours = (
      await client.query<{ weekday: number; hour: number; views: number }>(
        `SELECT extract(isodow FROM day)::integer AS weekday, hour::integer AS hour, sum(views)::integer AS views
         FROM business_view_hour WHERE business_id=ANY($1::uuid[]) AND ${window("day", 0)}
         GROUP BY 1,2 ORDER BY views DESC, 1, 2`,
        [ids],
      )
    ).rows;
    const [peak] = result.hours;
    result.peak = peak ? { weekday: peak.weekday, hour: peak.hour } : null;
    // Towns as the visitors wrote them on their profiles; one town in two spellings of case is one.
    result.cities = (
      await client.query<{ city: string; views: number }>(
        `SELECT min(city) AS city, sum(views)::integer AS views FROM business_city_day
         WHERE business_id=ANY($1::uuid[]) AND ${window("day", 0)}
         GROUP BY lower(city) HAVING sum(views) >= ${analyticsCityMinimum}
         ORDER BY views DESC, city LIMIT 5`,
        [ids],
      )
    ).rows;
    result.parts = (
      await client.query<{ part: AnalyticsPart; views: number; previous: number }>(
        `SELECT part, COALESCE(sum(views) FILTER (WHERE ${window("day", 0)}),0)::integer AS views,
           COALESCE(sum(views) FILTER (WHERE ${window("day", 1)}),0)::integer AS previous
         FROM business_part_day WHERE business_id=ANY($1::uuid[]) AND day > ${today} - ${days * 2}
         GROUP BY part HAVING COALESCE(sum(views) FILTER (WHERE ${window("day", 0)}),0) > 0
         ORDER BY views DESC, part`,
        [ids],
      )
    ).rows;
    const waiting = (
      await client.query<{ count: number; since: string | null }>(
        `SELECT count(*)::integer AS count,
           to_char(min(first.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS since
         FROM message_thread t
         JOIN message_thread_member own ON own.thread_id=t.id AND own.user_id=$1
         CROSS JOIN LATERAL (SELECT m.created_at FROM message_message m
            WHERE m.thread_id=t.id AND m.sequence>own.read_sequence AND m.sender_user_id<>$1
            ORDER BY m.sequence LIMIT 1) first
         WHERE t.kind='business' AND t.right_user_id=$1 AND t.business_id=ANY($2::uuid[])`,
        [user, ids],
      )
    ).rows[0];
    result.waiting = waiting?.since ? { count: waiting.count, since: waiting.since } : null;
  }
  return result;
}

/** One line per day of the period for the chosen business(es): day, views and each kind of tap. */
export async function readAnalyticsCsv(client: Query, user: string, input: AnalyticsInput) {
  const facts = await readAnalytics(client, user, input);
  if (!(facts.package === null || facts.package === "business"))
    throw new AccountAccessError(403, "PACKAGE_REQUIRED");
  const ids = input.business ? [input.business] : facts.businesses.map((item) => item.id);
  const rows = await readDays(client, user, ids, input.days);
  return [
    "dan,pregledi,pozivi,poruke,mapa,web",
    ...rows.map((row) => [row.day, row.view, row.call, row.message, row.map, row.web].join(",")),
  ].join("\n");
}

export function createAccountAnalyticsService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  return {
    async read(headers: Headers, input: AnalyticsInput) {
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, current, false, "read");
        return input.csv
          ? readAnalyticsCsv(client, actor.id, input)
          : readAnalytics(client, actor.id, input);
      });
    },
  };
}
