import { notBlockedBy } from "../account-blocks";
import { type Database, getDatabase } from "../db";

/**
 * The owner named on a business's public profile (owner, 2026-12-06): the name of every approved
 * owner, and `open` only where the personal profile is public by the conditions of the person's
 * own page (also for this viewer), so the name links there. A failed read gives no owner line at all.
 */
export async function readBusinessOwner(
  businessId: string,
  viewerId: string | null = null,
  database: Pick<Database, "query" | "configured"> = getDatabase(),
): Promise<{ id: string; name: string; open: boolean } | null> {
  if (!database.configured()) return null;
  try {
    const result = await database.query(
      `SELECT u.id, u.name,
              (u."emailVerified" = true AND EXISTS (SELECT 1 FROM personal_profile p
                WHERE p.user_id = u.id AND p.is_public = true)
               AND ${notBlockedBy("u.id", "$2")}) AS open
         FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
        WHERE b.id = $1 AND b.deleted_at IS NULL AND b.status = 'published'
          AND u.approval = 'approved' AND u.role IN ('member', 'owner')
          AND u.account_kind = 'personal'`,
      [businessId, viewerId],
    );
    const row = result.rows[0] as { id: string; name: string | null; open: boolean } | undefined;
    return row?.name?.trim()
      ? // The id of a person whose profile is not public stays on the server.
        { id: row.open === true ? row.id : "", name: row.name.trim(), open: row.open === true }
      : null;
  } catch {
    return null;
  }
}
