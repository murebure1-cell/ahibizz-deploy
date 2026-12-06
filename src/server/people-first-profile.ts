/**
 * A member's personal profile is public from the first entry (the owner's decision of
 * 2026-12-06), so the person shows in "Ljudi" and can be added as a friend; anyone hides it
 * again under "Vidljivost". This runs when a session is made and writes only where no profile
 * row exists yet, so a choice once made (also "Skriven") is never undone.
 *
 * It applies to accounts made from that day on and to pre-registered people, who enter for the
 * first time now. An account from before that day keeps what it found: hidden until its owner
 * says otherwise. The administration's own account (role "owner") is never listed.
 */
export const publicProfileSince = "2026-12-06T00:00:00Z";

export async function openProfileAtEntry(
  database: { query(text: string, values?: unknown[]): Promise<{ rowCount?: number | null }> },
  userId: string,
): Promise<boolean> {
  const made = await database.query(
    `INSERT INTO personal_profile (user_id, is_public, version)
     SELECT u.id, true, 1 FROM auth_user u
      WHERE u.id = $1 AND u.erased_at IS NULL AND u.role = 'member'
        AND u.approval = 'approved' AND u."emailVerified"
        AND (u."createdAt" >= $2::timestamptz
             OR EXISTS (SELECT 1 FROM preregistration_account a WHERE a.user_id = u.id))
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, publicProfileSince],
  );
  return made.rowCount === 1;
}
