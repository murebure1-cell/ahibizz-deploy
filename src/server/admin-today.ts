import type { PoolClient } from "pg";
import type { AdminListId, AdminTodayRow } from "../lib/admin-today";
import { billingMode } from "./billing/config";
import { watchedNow } from "./system-log";

/**
 * What the administration's frame shows on every screen. The phone app reads `queues` alone, so
 * the other two may grow beside it.
 */
export async function readAdminNow(client: PoolClient) {
  const lists = await client.query<Record<AdminListId, number>>(`
    SELECT (SELECT count(*)::int FROM auth_user WHERE erased_at IS NULL) AS members,
           (SELECT count(*)::int FROM preregistration_record) AS preregistrations,
           (SELECT count(*)::int FROM investor_application) AS investors`);
  return {
    queues: await readAdminTodayQueues(client),
    lists: lists.rows[0],
    problems: watchedNow().problems.length,
  };
}

/** Read one database snapshot. A business with both editorial and image proposals is one decision. */
export async function readAdminTodayQueues(client: PoolClient): Promise<AdminTodayRow[]> {
  const { rows } = await client.query<Omit<AdminTodayRow, "oldestAt"> & { oldestAt: Date | null }>(
    `
    SELECT 'accounts' AS id, count(*)::int AS count, min("createdAt") AS "oldestAt"
    FROM auth_user WHERE approval='pending' AND role='member' AND "emailVerified"
    UNION ALL
    SELECT 'businesses', count(*)::int, min(least(CASE WHEN b.status='pending' OR b.editorial_revision IS NOT NULL THEN b.updated_at END, images.oldest))
    FROM directory_business b
    LEFT JOIN (SELECT business_id,min(updated_at) AS oldest FROM directory_business_image_proposal GROUP BY business_id) images ON images.business_id=b.id
    WHERE b.deleted_at IS NULL AND (b.status='pending' OR b.editorial_revision IS NOT NULL OR images.business_id IS NOT NULL)
    UNION ALL
    SELECT 'reports',count(*)::int,min(created_at) FROM support_request WHERE resolved_at IS NULL
    UNION ALL
    SELECT 'investors',count(*)::int,min(created_at) FROM investor_application WHERE status='new'
    UNION ALL
    SELECT 'reels',count(*)::int,min(r.created_at) FROM business_reel r
    JOIN directory_business b ON b.id=r.business_id WHERE r.status='pending' AND b.deleted_at IS NULL
    UNION ALL
    SELECT 'reviews',count(*)::int,min(created_at) FROM business_review_report WHERE status='open'
    UNION ALL
    -- An inspector still on the way is not a decision; a finding brought back is.
    SELECT 'moderation',count(*)::int,min(at) FROM (
      SELECT created_at AS at FROM business_report WHERE status='open'
      UNION ALL SELECT reported_at FROM inspection WHERE status='reported') cases
    UNION ALL
    SELECT 'payments',count(*)::int,min(received_at) FROM billing_webhook_inbox
    WHERE status='held' AND resolved_at IS NULL AND mode=$1
    UNION ALL
    SELECT 'banners',count(*)::int,min(created_at) FROM promotion_order
    WHERE kind='banner' AND status='pending' AND paid_credits IS NOT NULL
  `,
    [billingMode()],
  );
  return rows.map((row) => ({ ...row, oldestAt: row.oldestAt?.toISOString() ?? null }));
}
