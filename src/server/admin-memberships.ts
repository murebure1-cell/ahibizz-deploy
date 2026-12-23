import type { PoolClient } from "pg";
import { billingCell } from "../lib/admin-billing";
import {
  type AdminMemberships,
  csv,
  type MembershipFilter,
  type MembershipRow,
  type MembershipView,
  membershipsPerPage,
  overPackage,
} from "../lib/admin-overview";
import { accountDate } from "../lib/display-date";
import {
  isPackageId,
  type PackageId,
  packageBusinessLimit,
  packageIds,
  packageName,
  packageReels,
  packageUnitLimit,
} from "../lib/packages";
import { localToday, weekStart } from "./admin-overview";
import {
  membershipStanding,
  payingMemberSql,
  readPaidThisMonth,
  type StandingRow,
  standingColumns,
  standingJoins,
} from "./billing/admin";
import { billingMode } from "./billing/config";
import { liveSubscriptionStatuses } from "./billing/free-term";
import { chargedKm } from "./billing/invoices";
import { foldedSearch, privateSearchWords } from "./directory/read-service";

type Query = Pick<PoolClient, "query">;

const allowed = packageIds.map((id) => {
  const reels = packageReels(id);
  return `('${id}',${packageBusinessLimit(id)},${packageUnitLimit(id)},${reels.count},'${reels.per}')`;
});
/**
 * Every member's membership (who never chose one holds Basic), until when it lasts and what goes
 * beyond it. $1 the billing mode, null while it is off, $2 the live statuses, $3 the words: the
 * owner or a business of theirs. A function, because this file and billing/admin.ts load each
 * other through auth/accounts.ts: at load time its constants may not be there yet.
 */
const memberships = () => `
  WITH allowed(package, businesses, units, reels, per) AS (VALUES ${allowed.join(",")}),
  listed AS (
    SELECT business_id, count(*)::int AS n FROM (
      SELECT business_id FROM stay_unit WHERE archived_at IS NULL
      UNION ALL SELECT business_id FROM rental_vehicle WHERE archived_at IS NULL) unit GROUP BY 1
  ), owned AS (
    SELECT b.owner_user_id AS id, count(*)::int AS n, array_agg(COALESCE(l.n,0)) AS units,
           array_agg(b.title ORDER BY b.created_at, b.id) AS titles
      FROM directory_business b LEFT JOIN listed l ON l.business_id=b.id
     WHERE b.deleted_at IS NULL AND b.status<>'archived' GROUP BY 1
  ), reel AS (
    SELECT b.owner_user_id AS id, count(*)::int AS week,
           (count(*) FILTER (WHERE (r.published_at AT TIME ZONE 'Europe/Sarajevo')::date=${localToday}))::int AS today
      FROM business_reel r JOIN directory_business b ON b.id=r.business_id
     WHERE r.published_at >= ${weekStart} GROUP BY 1
  ), member AS (
    SELECT u.id, u.name, u.email, ${standingColumns},
           CASE WHEN s.status IS NOT NULL THEN s.paid_through
                WHEN a.package='basic' THEN f.free_until END AS until,
           ${payingMemberSql("u.id", "$1")} AS pays,
           u.id IN (SELECT i.user_id FROM billing_webhook_inbox i WHERE i.mode=$1 AND i.status='held'
                       AND i.resolved_at IS NULL AND i.user_id IS NOT NULL) AS waits,
           COALESCE(o.n,0) AS businesses, COALESCE(o.titles,'{}') AS titles,
           a.businesses AS "limit", a.reels AS "reelsAllowed", a.per,
           (SELECT COALESCE(sum(greatest(n-a.units,0)),0)::int FROM unnest(o.units) n) AS "unitsOver",
           COALESCE(r.week,0) AS "reelsThisWeek", COALESCE(r.today,0) AS "reelsToday",
           (cardinality($3::text[])=0
             OR ${foldedSearch("concat_ws(' ',u.name,u.email,array_to_string(o.titles,' '))")}
                ILIKE ALL ($3::text[])) AS found
      FROM auth_user u ${standingJoins}
      JOIN allowed a ON a.package=COALESCE(p.package,'basic')
      LEFT JOIN owned o ON o.id=u.id LEFT JOIN reel r ON r.id=u.id
     WHERE u.account_kind='personal' AND u.erased_at IS NULL
  )`;

const holds = (id: PackageId) => `NOT exempt AND held='${id}'`;
const filters: Record<MembershipFilter, string> = {
  svi: "true",
  placaju: "pays",
  // One that Dodo renews by itself does not run out.
  istice: `until > now() AND until <= now() + interval '7 days'
           AND (status IS DISTINCT FROM 'active' OR cancel_at_period_end)`,
  provjera: "waits",
  // The same three rules as `overPackage`, which says them in words.
  iznad: `NOT exempt AND (businesses > "limit" OR "unitsOver" > 0
          OR CASE per WHEN 'week' THEN "reelsThisWeek" ELSE "reelsToday" END > "reelsAllowed")`,
  basic: holds("basic"),
  startup: holds("startup"),
  business: holds("business"),
};

type Stored = StandingRow & {
  id: string;
  name: string;
  email: string;
  waits: boolean;
  businesses: number;
  titles: string[];
  limit: number;
  unitsOver: number;
  reelsThisWeek: number;
  reelsToday: number;
  paidAt: Date | null;
  paidFor: string | null;
  gross: number | null;
  changedAt: Date | null;
  reason: string | null;
  previous: string | null;
};
/** What waits for a look first, then the higher membership, then the one that ends sooner. */
const order = `waits DESC, array_position('{${packageIds.join(",")}}'::text[],held) DESC,
               until NULLS LAST, name, id`;
export async function readAdminMembershipRows(
  client: Query,
  { show, q, page }: MembershipView = { show: "svi", q: "", page: 1 },
  /** Null reads the whole list, for the file. */
  size: number | null = membershipsPerPage,
): Promise<AdminMemberships> {
  const mode = billingMode();
  const given = [mode, liveSubscriptionStatuses, privateSearchWords(q)];
  const { rows } = await client.query<Stored>(
    `${memberships()}
     SELECT m.*, paid.at AS "paidAt", paid.package AS "paidFor", paid.gross,
            d.decided_at AS "changedAt", d.reason, d.previous_package AS previous
       FROM (SELECT * FROM member WHERE found AND ${filters[show]}
              ORDER BY ${order} LIMIT $4 OFFSET $5) m
       LEFT JOIN LATERAL (
         SELECT paid_at AS at, package, gross_minor AS gross FROM billing_payment b
          WHERE b.user_id=m.id AND b.mode=$1 AND b.status='succeeded' AND b.gross_minor>0
            AND b.package IS NOT NULL AND b.refunded_minor<b.gross_minor
          ORDER BY b.paid_at DESC LIMIT 1) paid ON true
       LEFT JOIN LATERAL (
         SELECT decided_at, reason, previous_package FROM account_package_decision c
          WHERE c.user_id=m.id ORDER BY c.result_version DESC LIMIT 1) d ON true
      ORDER BY ${order}`,
    [...given, size, size && (page - 1) * size],
  );
  const { rows: counted } = await client.query<
    Record<MembershipFilter, number> & { members: Record<PackageId, number> }
  >(
    `${memberships()} SELECT ${Object.entries(filters)
      .map(([id, where]) => `(count(*) FILTER (WHERE found AND ${where}))::int AS "${id}"`)
      .join(", ")}, json_build_object(${packageIds
      .map((id) => `'${id}', count(*) FILTER (WHERE ${filters[id]})`)
      .join(", ")}) AS members FROM member`,
    given,
  );
  if (!counted[0]) throw new Error("memberships_unavailable");
  const { members, ...counts } = counted[0];
  const now = new Date();
  return {
    members,
    paidMonth: mode && (await readPaidThisMonth(client, mode)),
    counts,
    rows: rows.map((row): MembershipRow => {
      const pkg = !row.exempt && isPackageId(row.held) ? row.held : null;
      return {
        userId: row.id,
        name: row.name,
        email: row.email,
        package: pkg,
        businesses: row.businesses,
        businessTitles: row.titles,
        limit: pkg && row.limit,
        unitsOver: pkg ? row.unitsOver : 0,
        reelsThisWeek: row.reelsThisWeek,
        reelsToday: row.reelsToday,
        billing: membershipStanding(row, now),
        held: row.waits,
        lastPayment:
          row.paidAt && row.gross && isPackageId(row.paidFor)
            ? { at: row.paidAt.toISOString(), km: chargedKm(row.paidFor, row.gross) }
            : null,
        lastChange:
          row.changedAt && row.reason && isPackageId(row.previous)
            ? { at: row.changedAt.toISOString(), reason: row.reason, previous: row.previous }
            : null,
      };
    }),
  };
}

export function membershipsCsv(data: AdminMemberships): string {
  return csv([
    [
      "vlasnik",
      "email",
      "clanarina",
      "naplata",
      "zadnja_uplata",
      "zadnja_uplata_km",
      "djelatnosti",
      "dozvoljeno",
      "jedinice_iznad",
      "reels_sedmica",
      "reels_danas",
      "iznad_clanarine",
      "zadnja_promjena",
      "razlog",
      "djelatnosti_nazivi",
    ],
    ...data.rows.map((row) => [
      row.name,
      row.email,
      row.package ? packageName(row.package) : "bez ograničenja",
      row.held ? "Čeka provjeru" : billingCell(row.billing),
      row.lastPayment && accountDate(row.lastPayment.at),
      row.lastPayment?.km ?? null,
      row.businesses,
      row.limit,
      row.unitsOver,
      row.reelsThisWeek,
      row.reelsToday,
      overPackage(row).join("; "),
      row.lastChange && accountDate(row.lastChange.at),
      row.lastChange?.reason ?? null,
      row.businessTitles.join("; "),
    ]),
  ]);
}
