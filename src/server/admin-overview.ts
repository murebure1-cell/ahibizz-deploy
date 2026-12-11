import type { PoolClient } from "pg";
import type { AdminOverview, PositiveItem, PromotionItem } from "../lib/admin-overview";

type Query = Pick<PoolClient, "query">;

/** Sarajevo's calendar, the same as the view counters (src/server/views.ts). */
export const localNow = "(clock_timestamp() AT TIME ZONE 'Europe/Sarajevo')";
export const localToday = `${localNow}::date`;
/** Monday 00:00 of this ISO week in Sarajevo, as an instant. */
export const weekStart = `(date_trunc('week', ${localNow}) AT TIME ZONE 'Europe/Sarajevo')`;

/** Good news needs a real lead: a leader with a handful of views is never congratulated. */
export const positiveFloor = { views: 20, bookings: 5, growthPrevious: 20, growthPercent: 25 };

const iso = (value: Date | string) => new Date(value).toISOString();

export async function readPositive(client: Query): Promise<PositiveItem[]> {
  const leaders = await client.query<{
    businessId: string;
    title: string;
    ownerName: string;
    category: string;
    city: string | null;
    value: number;
  }>(
    `WITH totals AS (
       SELECT b.id, b.title, b.category_id, NULLIF(btrim(b.city),'') AS city, u.name AS owner_name,
              sum(v.views)::int AS views
       FROM business_view_day v
       JOIN directory_business b ON b.id=v.business_id AND b.status='published' AND b.deleted_at IS NULL
       JOIN auth_user u ON u.id=b.owner_user_id AND u.erased_at IS NULL
       WHERE v.day > ${localToday} - 7 AND v.day <= ${localToday}
       GROUP BY b.id, b.title, b.category_id, NULLIF(btrim(b.city),''), u.name
     ), ranked AS (
       SELECT t.*, row_number() OVER w AS place, lead(t.views) OVER w AS runner,
              row_number() OVER c AS category_place, lead(t.views) OVER c AS category_runner
       FROM totals t
       WINDOW w AS (PARTITION BY t.category_id, t.city ORDER BY t.views DESC, t.id),
              c AS (PARTITION BY t.category_id ORDER BY t.views DESC, t.id)
     )
     SELECT r.id AS "businessId", r.title, r.owner_name AS "ownerName", c.name AS category,
            r.city, r.views AS value
     FROM ranked r JOIN directory_category c ON c.id=r.category_id
     WHERE r.views >= $1 AND CASE
       -- A business without a city is told it leads its whole category, so it must lead it.
       WHEN r.city IS NULL THEN r.category_place=1 AND (r.category_runner IS NULL OR r.views > r.category_runner)
       ELSE r.place=1 AND (r.runner IS NULL OR r.views > r.runner) END
     ORDER BY r.views DESC, r.id LIMIT 3`,
    [positiveFloor.views],
  );
  const bookings = await client.query<{
    businessId: string;
    title: string;
    ownerName: string;
    category: string;
    city: string | null;
    value: number;
    runner: number | null;
  }>(
    // Customers' bookings that fall in this calendar week, the same week as the tile
    // "Termini ove sedmice"; entries the owner typed in himself are not counted.
    `WITH week AS (SELECT ${weekStart} AS start, ${weekStart} + interval '7 days' AS finish,
                         date_trunc('week', ${localNow})::date AS first_day),
     entries AS (
       SELECT e.business_id FROM booking_entry e, week
       WHERE e.kind='customer' AND e.status NOT IN ('cancelled','declined')
         AND e.starts_at >= week.start AND e.starts_at < week.finish
       UNION ALL
       SELECT r.business_id FROM rental_booking r, week
       WHERE r.kind='customer' AND r.status NOT IN ('cancelled','declined')
         AND r.starts_at >= week.start AND r.starts_at < week.finish
       UNION ALL
       SELECT s.business_id FROM stay_booking s, week
       WHERE s.kind='customer' AND s.status NOT IN ('cancelled','declined')
         AND s.check_in >= week.first_day AND s.check_in < week.first_day + 7
     ), totals AS (
       SELECT business_id, count(*)::int AS n FROM entries GROUP BY business_id
     ), ranked AS (
       SELECT t.*, lead(t.n) OVER (ORDER BY t.n DESC, t.business_id) AS runner,
              row_number() OVER (ORDER BY t.n DESC, t.business_id) AS place FROM totals t
     )
     SELECT b.id AS "businessId", b.title, u.name AS "ownerName", c.name AS category,
            NULLIF(btrim(b.city),'') AS city, r.n AS value, r.runner
     FROM ranked r
     JOIN directory_business b ON b.id=r.business_id AND b.status='published' AND b.deleted_at IS NULL
     JOIN auth_user u ON u.id=b.owner_user_id AND u.erased_at IS NULL
     JOIN directory_category c ON c.id=b.category_id
     WHERE r.place=1 AND r.n >= $1 AND (r.runner IS NULL OR r.n > r.runner)`,
    [positiveFloor.bookings],
  );
  const growth = await client.query<{
    businessId: string;
    title: string;
    ownerName: string;
    category: string;
    city: string | null;
    value: number;
    previous: number;
  }>(
    `WITH totals AS (
       SELECT v.business_id,
              sum(v.views) FILTER (WHERE v.day > ${localToday} - 30)::int AS current,
              sum(v.views) FILTER (WHERE v.day <= ${localToday} - 30)::int AS previous
       FROM business_view_day v
       WHERE v.day > ${localToday} - 60 AND v.day <= ${localToday}
       GROUP BY v.business_id
     )
     SELECT b.id AS "businessId", b.title, u.name AS "ownerName", c.name AS category,
            NULLIF(btrim(b.city),'') AS city, t.current AS value, t.previous
     FROM totals t
     JOIN directory_business b ON b.id=t.business_id AND b.status='published' AND b.deleted_at IS NULL
     JOIN auth_user u ON u.id=b.owner_user_id AND u.erased_at IS NULL
     JOIN directory_category c ON c.id=b.category_id
     WHERE t.previous >= $1 AND t.current * 100 >= t.previous * (100 + $2)
     ORDER BY (t.current::numeric / t.previous) DESC, b.id LIMIT 2`,
    [positiveFloor.growthPrevious, positiveFloor.growthPercent],
  );
  return [
    ...leaders.rows.map((row) => ({ kind: "najposjeceniji" as const, ...row, percent: null })),
    ...bookings.rows.map(({ runner: _, ...row }) => ({
      kind: "termini" as const,
      ...row,
      percent: null,
    })),
    ...growth.rows.map(({ previous, ...row }) => ({
      kind: "rast" as const,
      ...row,
      percent: Math.round(((row.value - previous) / previous) * 100),
    })),
  ];
}

/** Active sponsored placements that end within the given number of days. */
export async function readEndingPromotions(
  client: Query,
  days: number,
): Promise<(PromotionItem & { published: boolean })[]> {
  const { rows } = await client.query<{
    id: string;
    businessId: string;
    title: string;
    ownerName: string;
    kind: PromotionItem["kind"];
    endsAt: Date;
    published: boolean;
  }>(
    `SELECT p.id, b.id AS "businessId", b.title, u.name AS "ownerName", p.kind, p.ends_at AS "endsAt",
            (b.status='published' AND b.deleted_at IS NULL) AS published
     FROM promotion_order p
     JOIN directory_business b ON b.id=p.business_id
     JOIN auth_user u ON u.id=b.owner_user_id
     WHERE p.status='active' AND p.ends_at > clock_timestamp()
       AND p.ends_at <= clock_timestamp() + make_interval(days => $1)
     ORDER BY p.ends_at, p.id LIMIT 200`,
    [days],
  );
  return rows.map((row) => ({ ...row, endsAt: iso(row.endsAt) }));
}

export async function readAdminOverviewFacts(client: Query): Promise<AdminOverview> {
  const { rows } = await client.query<{
    accounts: number;
    accounts_week: number;
    businesses: number;
    businesses_month: number;
    views_today: number;
    views_yesterday: number;
    bookings_week: number;
    bookings_requested: number;
  }>(`
    WITH week AS (SELECT ${weekStart} AS start, ${weekStart} + interval '7 days' AS finish,
                         date_trunc('week', ${localNow})::date AS first_day)
    SELECT
      (SELECT count(*)::int FROM auth_user
        WHERE account_kind='personal' AND approval='approved' AND "emailVerified" AND erased_at IS NULL) AS accounts,
      (SELECT count(*)::int FROM auth_user, week
        -- The same accounts as the total (active, address confirmed), so the week never exceeds it.
        WHERE account_kind='personal' AND approval='approved' AND "emailVerified" AND erased_at IS NULL
          AND "createdAt" >= week.start) AS accounts_week,
      (SELECT count(*)::int FROM directory_business
        WHERE status='published' AND deleted_at IS NULL) AS businesses,
      (SELECT count(*)::int FROM directory_business
        WHERE status='published' AND deleted_at IS NULL
          AND published_at >= (date_trunc('month', ${localNow}) AT TIME ZONE 'Europe/Sarajevo')) AS businesses_month,
      (SELECT COALESCE(sum(views),0)::int FROM business_view_day WHERE day=${localToday})
        + (SELECT COALESCE(sum(views),0)::int FROM profile_view_day WHERE day=${localToday}) AS views_today,
      (SELECT COALESCE(sum(views),0)::int FROM business_view_day WHERE day=${localToday} - 1)
        + (SELECT COALESCE(sum(views),0)::int FROM profile_view_day WHERE day=${localToday} - 1) AS views_yesterday,
      (SELECT count(*)::int FROM booking_entry, week WHERE kind<>'block'
          AND status NOT IN ('cancelled','declined') AND starts_at >= week.start AND starts_at < week.finish)
        + (SELECT count(*)::int FROM rental_booking, week WHERE kind='customer'
          AND status NOT IN ('cancelled','declined') AND starts_at >= week.start AND starts_at < week.finish)
        + (SELECT count(*)::int FROM stay_booking, week WHERE kind='customer'
          AND status NOT IN ('cancelled','declined') AND check_in >= week.first_day AND check_in < week.first_day + 7)
        AS bookings_week,
      (SELECT count(*)::int FROM booking_entry, week WHERE kind<>'block'
          AND status='requested' AND starts_at >= week.start AND starts_at < week.finish)
        + (SELECT count(*)::int FROM rental_booking, week WHERE kind='customer'
          AND status='requested' AND starts_at >= week.start AND starts_at < week.finish)
        + (SELECT count(*)::int FROM stay_booking, week WHERE kind='customer'
          AND status='requested' AND check_in >= week.first_day AND check_in < week.first_day + 7)
        AS bookings_requested
  `);
  const row = rows[0];
  if (!row) throw new Error("admin_overview_unavailable");
  return {
    accounts: { total: row.accounts, thisWeek: row.accounts_week },
    businesses: { active: row.businesses, thisMonth: row.businesses_month },
    views: { today: row.views_today, yesterday: row.views_yesterday },
    bookings: { week: row.bookings_week, requested: row.bookings_requested },
    positive: await readPositive(client),
    promotions: (await readEndingPromotions(client, 30)).map(({ published: _, ...item }) => item),
  };
}
