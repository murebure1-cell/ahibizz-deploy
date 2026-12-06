import { type Database, getDatabase } from "../db";

/**
 * The owner shown on a business's public profile (owner, 2026-12-06): only a person whose
 * personal profile is public, by the same conditions as the person's own page, which already
 * lists their businesses. Anyone else, and a failed read, gives no owner line at all.
 */
export async function readBusinessOwner(
  businessId: string,
  database: Pick<Database, "query" | "configured"> = getDatabase(),
): Promise<{ id: string; name: string } | null> {
  if (!database.configured()) return null;
  try {
    const result = await database.query(
      `SELECT u.id, u.name FROM directory_business b
         JOIN auth_user u ON u.id = b.owner_user_id
         JOIN personal_profile p ON p.user_id = u.id AND p.is_public = true
        WHERE b.id = $1 AND b.deleted_at IS NULL AND b.status = 'published'
          AND u.approval = 'approved' AND u."emailVerified" = true AND u.role IN ('member', 'owner')`,
      [businessId],
    );
    const row = result.rows[0] as { id: string; name: string | null } | undefined;
    return row?.name?.trim() ? { id: row.id, name: row.name.trim() } : null;
  } catch {
    return null;
  }
}
