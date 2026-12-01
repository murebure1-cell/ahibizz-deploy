import type { PoolClient } from "pg";
import { overPackage } from "../lib/admin-alerts";
import { type AdminMemberships, csv, type MembershipRow } from "../lib/admin-overview";
import {
  isPackageId,
  type PackageId,
  packageBusinessLimit,
  packageName,
  packageUnitLimit,
} from "../lib/packages";
import { localToday, weekStart } from "./admin-overview";

type Query = Pick<PoolClient, "query">;
const limit = 300;

/**
 * Who holds which članarina: personal accounts that keep at least one business. The database
 * records only the članarina and its manual changes, no start, end or payment, so this is all
 * the table can say (docs/ADMIN.md). Over-limit facts are information only: the code does not
 * enforce Reels by članarina yet.
 */
export async function readAdminMembershipRows(client: Query): Promise<AdminMemberships> {
  const { rows } = await client.query<{
    user_id: string;
    name: string;
    package: PackageId;
    exempt: boolean;
    businesses: number;
    titles: string[];
    unit_counts: number[];
    reels_week: number;
    reels_today: number;
    changed_at: Date | null;
    reason: string | null;
    previous: string | null;
  }>(
    `SELECT u.id AS user_id, u.name, COALESCE(p.package,'basic') AS package,
            (u.role='owner' OR u.founder OR u.account_kind='administration') AS exempt,
            count(b.id)::int AS businesses,
            (array_agg(b.title ORDER BY b.created_at, b.id))[1:3] AS titles,
            array_agg((SELECT count(*)::int FROM stay_unit s WHERE s.business_id=b.id AND s.archived_at IS NULL)
                    + (SELECT count(*)::int FROM rental_vehicle v WHERE v.business_id=b.id AND v.archived_at IS NULL)
                      ORDER BY b.id) AS unit_counts,
            (SELECT count(*)::int FROM business_reel r JOIN directory_business rb ON rb.id=r.business_id
              WHERE rb.owner_user_id=u.id AND r.published_at >= ${weekStart}) AS reels_week,
            (SELECT count(*)::int FROM business_reel r JOIN directory_business rb ON rb.id=r.business_id
              WHERE rb.owner_user_id=u.id AND (r.published_at AT TIME ZONE 'Europe/Sarajevo')::date=${localToday}) AS reels_today,
            d.decided_at AS changed_at, d.reason, d.previous_package AS previous
     FROM auth_user u
     JOIN directory_business b ON b.owner_user_id=u.id AND b.deleted_at IS NULL AND b.status<>'archived'
     LEFT JOIN account_package p ON p.user_id=u.id
     LEFT JOIN LATERAL (SELECT decided_at, reason, previous_package FROM account_package_decision d
                        WHERE d.user_id=u.id ORDER BY d.result_version DESC LIMIT 1) d ON true
     WHERE u.account_kind='personal' AND u.erased_at IS NULL
     GROUP BY u.id, u.name, p.package, d.decided_at, d.reason, d.previous_package
     ORDER BY u.name, u.id LIMIT ${limit + 1}`,
  );
  // Counted apart from the page, so the tiles stay right when the table is cut.
  const totals = await client.query<{ package: PackageId; n: number }>(
    `SELECT COALESCE(p.package,'basic') AS package, count(*)::int AS n
     FROM auth_user u LEFT JOIN account_package p ON p.user_id=u.id
     WHERE u.account_kind='personal' AND u.erased_at IS NULL AND u.role='member' AND NOT u.founder
       AND EXISTS (SELECT 1 FROM directory_business b WHERE b.owner_user_id=u.id
                   AND b.deleted_at IS NULL AND b.status<>'archived')
     GROUP BY 1`,
  );
  const counts: Record<PackageId, number> = { basic: 0, startup: 0, business: 0 };
  for (const row of totals.rows) if (isPackageId(row.package)) counts[row.package] = row.n;
  const result: MembershipRow[] = rows.slice(0, limit).map((row) => {
    const pkg = row.exempt ? null : row.package;
    const unitLimit = pkg ? packageUnitLimit(pkg) : null;
    return {
      userId: row.user_id,
      name: row.name,
      package: pkg,
      businesses: row.businesses,
      businessTitles: row.titles,
      limit: pkg ? packageBusinessLimit(pkg) : null,
      unitsOver:
        unitLimit === null
          ? 0
          : row.unit_counts.reduce((sum, units) => sum + Math.max(0, units - unitLimit), 0),
      reelsThisWeek: row.reels_week,
      reelsToday: row.reels_today,
      lastChange:
        row.changed_at && row.reason && isPackageId(row.previous)
          ? {
              at: new Date(row.changed_at).toISOString(),
              reason: row.reason,
              previous: row.previous,
            }
          : null,
    };
  });
  return { counts, rows: result, truncated: rows.length > limit };
}

export function membershipsCsv(data: AdminMemberships): string {
  return csv([
    [
      "vlasnik",
      "clanarina",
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
      row.package ? packageName(row.package) : "bez ograničenja",
      row.businesses,
      row.limit,
      row.unitsOver,
      row.reelsThisWeek,
      row.reelsToday,
      overPackage(row).join("; "),
      row.lastChange?.at.slice(0, 10) ?? null,
      row.lastChange?.reason ?? null,
      row.businessTitles.join("; "),
    ]),
  ]);
}
