/**
 * For the sign-in library's "password was reset" hook. A person who set a password through the
 * link sent to her address has that address: for an account the import made, which had no other
 * way to confirm it, that confirms the address. Every other account keeps the ordinary
 * confirmation by its own link. Approval is not touched.
 */
export async function confirmPreregisteredEmail(
  database: { query(text: string, values?: unknown[]): Promise<unknown> },
  userId: string,
): Promise<void> {
  await database.query(
    `UPDATE auth_user SET "emailVerified"=true, "updatedAt"=clock_timestamp()
      WHERE id=$1 AND NOT "emailVerified" AND erased_at IS NULL
        AND EXISTS (SELECT 1 FROM preregistration_account a
                     WHERE a.user_id=$1 AND a.account_created)`,
    [userId],
  );
}

/**
 * For the sign-in library's "somebody registered with an address that has an account" hook.
 * True for an account the import made that still has no password: its person has no way in but
 * the recovery link, and registering again is the natural thing for her to try. The caller then
 * sends her that link instead of the silence every other existing address gets.
 */
export async function awaitsFirstPassword(
  database: { query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }> },
  userId: string,
): Promise<boolean> {
  const found = await database.query(
    `SELECT 1 FROM auth_user u
      WHERE u.id=$1 AND u.erased_at IS NULL AND u.approval<>'suspended'
        AND EXISTS (SELECT 1 FROM preregistration_account a
                     WHERE a.user_id=u.id AND a.account_created)
        AND NOT EXISTS (SELECT 1 FROM auth_account c
                         WHERE c."userId"=u.id AND c."providerId"='credential'
                           AND c.password IS NOT NULL)`,
    [userId],
  );
  return found.rows.length > 0;
}
