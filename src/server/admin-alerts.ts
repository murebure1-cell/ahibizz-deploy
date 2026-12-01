import type { PoolClient } from "pg";
import { type AlertItem, alertRules, buildAlerts } from "../lib/admin-alerts";
import { readAdminDecisionRows } from "./admin-decisions";
import { readAdminMembershipRows } from "./admin-memberships";
import { readEndingPromotions, readPositive } from "./admin-overview";

type Query = Pick<PoolClient, "query">;

/** Every alert the database can support, built by the rules in src/lib/admin-alerts.ts. */
export async function readAdminAlertItems(client: Query): Promise<AlertItem[]> {
  const decisions = await readAdminDecisionRows(client);
  const missing = await client.query<{
    businessId: string;
    title: string;
    ownerName: string;
    hasPin: boolean;
    photos: number;
    descriptionLength: number;
    since: Date | null;
  }>(
    `SELECT b.id AS "businessId", b.title, u.name AS "ownerName", b.latitude IS NOT NULL AS "hasPin",
            (SELECT count(*)::int FROM directory_business_image i WHERE i.business_id=b.id AND i.kind<>'logo') AS photos,
            char_length(COALESCE(btrim(b.description),''))::int AS "descriptionLength",
            b.published_at AS since
     FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id AND u.erased_at IS NULL
     WHERE b.status='published' AND b.deleted_at IS NULL
       AND (b.latitude IS NULL
            OR char_length(COALESCE(btrim(b.description),'')) < $1
            OR NOT EXISTS (SELECT 1 FROM directory_business_image i WHERE i.business_id=b.id AND i.kind<>'logo'))
     ORDER BY b.published_at NULLS LAST, b.id LIMIT 200`,
    [alertRules.shortDescription],
  );
  const memberships = await readAdminMembershipRows(client);
  return buildAlerts(
    {
      waiting: decisions.rows
        .filter((row) => row.column === "novo")
        .map((row) => ({ kind: row.kind, id: row.id, title: row.title, since: row.at })),
      unconfirmed: decisions.rows
        .filter((row) => row.kind === "nalog" && row.column === "dopuna")
        .map((row) => ({ id: row.id, name: row.title, since: row.at })),
      promotions: await readEndingPromotions(client, alertRules.promotionDays),
      missing: missing.rows.map((row) => ({
        ...row,
        since: row.since ? new Date(row.since).toISOString() : null,
      })),
      memberships: memberships.rows,
      positive: await readPositive(client),
    },
    Date.now(),
  );
}
