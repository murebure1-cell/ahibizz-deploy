import type { PoolClient } from "pg";
import { type AdminStatistics, csv, type StatisticsPeriod } from "../lib/admin-overview";
import { isPackageId, type PackageId, packageName } from "../lib/packages";
import { localToday } from "./admin-overview";

type Query = Pick<PoolClient, "query">;

/** "?dani=7|30|90" with an optional "&izvoz=csv", each at most once. */
export function readStatisticsQuery(
  params: URLSearchParams,
): { days: StatisticsPeriod; csv: boolean } | null {
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length || keys.some((key) => key !== "dani" && key !== "izvoz"))
    return null;
  const days = params.get("dani") ?? "30";
  const exported = params.get("izvoz");
  if (!["7", "30", "90"].includes(days) || (exported !== null && exported !== "csv")) return null;
  return { days: Number(days) as StatisticsPeriod, csv: exported === "csv" };
}

/**
 * The platform's numbers for a period ending today (Sarajevo days). No visitor is named: the
 * counters hold only sums per business and day. Searches are not logged, so "by city" counts
 * profile views that came from search, labelled exactly so.
 */
export async function readAdminStatisticsRows(
  client: Query,
  days: StatisticsPeriod,
): Promise<AdminStatistics> {
  const since = `${localToday} - ${days - 1}`;
  const before = `${localToday} - ${days * 2 - 1}`;
  const range = (column: string) => `${column} >= ${since} AND ${column} <= ${localToday}`;
  const bounds = (
    await client.query<{ from: string; to: string }>(
      `SELECT to_char(${since},'YYYY-MM-DD') AS "from", to_char(${localToday},'YYYY-MM-DD') AS "to"`,
    )
  ).rows[0];
  if (!bounds) throw new Error("admin_statistics_unavailable");
  const registrations = await client.query<{ day: string; count: number }>(
    `SELECT to_char(d.day,'YYYY-MM-DD') AS day,
            (SELECT count(*)::int FROM auth_user u WHERE u.account_kind='personal'
              AND (u."createdAt" AT TIME ZONE 'Europe/Sarajevo')::date=d.day::date) AS count
     FROM generate_series(${since}, ${localToday}, interval '1 day') AS d(day) ORDER BY d.day`,
  );
  const previous = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM auth_user WHERE account_kind='personal'
       AND ("createdAt" AT TIME ZONE 'Europe/Sarajevo')::date >= ${before}
       AND ("createdAt" AT TIME ZONE 'Europe/Sarajevo')::date < ${since}`,
  );
  const top = await client.query<{
    businessId: string;
    title: string;
    category: string;
    city: string | null;
    views: number;
    previous: number;
  }>(
    `WITH totals AS (
       SELECT business_id,
              COALESCE(sum(views) FILTER (WHERE ${range("day")}),0)::int AS views,
              COALESCE(sum(views) FILTER (WHERE day >= ${before} AND day < ${since}),0)::int AS previous
       FROM business_view_day WHERE day >= ${before} AND day <= ${localToday} GROUP BY business_id
     )
     SELECT b.id AS "businessId", b.title, c.name AS category, NULLIF(btrim(b.city),'') AS city,
            t.views, t.previous
     FROM totals t
     JOIN directory_business b ON b.id=t.business_id AND b.deleted_at IS NULL
     JOIN directory_category c ON c.id=b.category_id
     WHERE t.views > 0 ORDER BY t.views DESC, b.id LIMIT 10`,
  );
  const searchByCity = await client.query<{ city: string; views: number }>(
    `SELECT btrim(b.city) AS city, sum(s.views)::int AS views
     FROM business_source_day s JOIN directory_business b ON b.id=s.business_id
     WHERE s.source='search' AND ${range("s.day")} AND NULLIF(btrim(b.city),'') IS NOT NULL
     GROUP BY btrim(b.city) HAVING sum(s.views) > 0 ORDER BY views DESC, city LIMIT 8`,
  );
  const categories = await client.query<{ name: string; views: number }>(
    `SELECT c.name, sum(v.views)::int AS views
     FROM business_view_day v JOIN directory_business b ON b.id=v.business_id
     JOIN directory_category c ON c.id=b.category_id
     WHERE ${range("v.day")} GROUP BY c.id, c.name HAVING sum(v.views) > 0
     ORDER BY views DESC, c.name LIMIT 12`,
  );
  const funnel = (
    await client.query<{ views: number; touches: number; bookings: number }>(
      `SELECT
         (SELECT COALESCE(sum(views),0)::int FROM business_view_day WHERE ${range("day")}) AS views,
         (SELECT COALESCE(sum(touches),0)::int FROM business_touch_day WHERE kind='message' AND ${range("day")}) AS touches,
         (SELECT count(*)::int FROM booking_entry WHERE kind='customer'
            AND ${range("(created_at AT TIME ZONE 'Europe/Sarajevo')::date")})
         + (SELECT count(*)::int FROM rental_booking_event WHERE action='request'
            AND ${range("(created_at AT TIME ZONE 'Europe/Sarajevo')::date")})
         + (SELECT count(*)::int FROM stay_booking_event WHERE action='request'
            AND ${range("(created_at AT TIME ZONE 'Europe/Sarajevo')::date")}) AS bookings`,
    )
  ).rows[0];
  const packages = await client.query<{ package: PackageId; n: number }>(
    `SELECT COALESCE(p.package,'basic') AS package, count(*)::int AS n
     FROM auth_user u LEFT JOIN account_package p ON p.user_id=u.id
     WHERE u.account_kind='personal' AND u.erased_at IS NULL AND u.role='member' AND NOT u.founder
       AND EXISTS (SELECT 1 FROM directory_business b WHERE b.owner_user_id=u.id
                   AND b.deleted_at IS NULL AND b.status<>'archived')
     GROUP BY 1`,
  );
  const hours = await client.query<{ weekday: number; hour: number; views: number }>(
    `SELECT extract(isodow FROM day)::int AS weekday, hour::int AS hour, sum(views)::int AS views
     FROM business_view_hour WHERE ${range("day")} GROUP BY 1, 2 HAVING sum(views) > 0 ORDER BY 1, 2`,
  );
  const counts: Record<PackageId, number> = { basic: 0, startup: 0, business: 0 };
  for (const row of packages.rows) if (isPackageId(row.package)) counts[row.package] = row.n;
  return {
    days,
    from: bounds.from,
    to: bounds.to,
    registrations: registrations.rows,
    registrationsPrevious: previous.rows[0]?.n ?? 0,
    top: top.rows,
    searchByCity: searchByCity.rows,
    categories: categories.rows,
    funnel: {
      views: funnel?.views ?? 0,
      messageTouches: funnel?.touches ?? 0,
      bookings: funnel?.bookings ?? 0,
    },
    packages: counts,
    hours: hours.rows,
  };
}

const weekdays = [
  "",
  "ponedjeljak",
  "utorak",
  "srijeda",
  "četvrtak",
  "petak",
  "subota",
  "nedjelja",
];

/** One file, one section per chart, the same numbers as the screen. */
export function statisticsCsv(data: AdminStatistics): string {
  return csv([
    ["odjeljak", "naziv", "vrijednost", "prethodni_period"],
    ...data.registrations.map((row) => ["registracije", row.day, row.count, null]),
    [
      "registracije_ukupno",
      `${data.from} – ${data.to}`,
      data.registrations.reduce((sum, row) => sum + row.count, 0),
      data.registrationsPrevious,
    ],
    ...data.top.map((row) => ["najposjecenije", row.title, row.views, row.previous]),
    ...data.searchByCity.map((row) => ["pregledi_iz_pretrage_po_gradu", row.city, row.views, null]),
    ...data.categories.map((row) => ["pregledi_po_kategoriji", row.name, row.views, null]),
    ["lijevak", "pregledi_profila", data.funnel.views, null],
    ["lijevak", "dodir_poruka", data.funnel.messageTouches, null],
    ["lijevak", "rezervacije", data.funnel.bookings, null],
    ...(["basic", "startup", "business"] as const).map((id) => [
      "clanarine",
      packageName(id),
      data.packages[id],
      null,
    ]),
    ...data.hours.map((row) => ["sati", `${weekdays[row.weekday]} ${row.hour}h`, row.views, null]),
  ]);
}
