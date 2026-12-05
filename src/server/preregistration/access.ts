import { openingState } from "../../lib/opening";
import { packageFreeMonths } from "../../lib/packages";

/**
 * The first access of a pre-registered person (the owner's decision of 2026-12-03): the day she
 * first gets into the app, Basic's free first 12 months start, not on the day of the import.
 * A password set through the recovery link, a new session or a signed-in account overview can
 * record first access. Whichever happens first with the app open counts, once.
 *
 * While the app is closed nobody but the administration enters, so nothing starts then: a
 * password set before the opening waits until the person signs in or returns with that session.
 *
 * The day is noted on the import's own mark of the account (`first_access_at`) and the term in
 * `account_free_period` (migration 0078). An account holds Basic without any row, so no package
 * is written; an account the administration has moved to a larger package gets no free term.
 * Nothing here charges anybody. Returns whether this call was the first access.
 */
export async function recordFirstAccess(
  database: { query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }> },
  userId: string,
  closed: () => boolean = () => openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
): Promise<boolean> {
  if (closed()) return false;
  const started = await database.query(
    `WITH first AS (
       UPDATE preregistration_account a SET first_access_at=now()
         FROM auth_user u
        WHERE a.user_id=$1 AND u.id=a.user_id AND a.first_access_at IS NULL
          AND u.erased_at IS NULL AND u.role='member' AND u.approval='approved'
          AND u."emailVerified"
       RETURNING a.user_id, a.first_access_at
     ), term AS (
       INSERT INTO account_free_period (user_id, package, started_at, free_until, source)
       SELECT f.user_id, 'basic', f.first_access_at,
              f.first_access_at + make_interval(months => $2::int), 'preregistration'
         FROM first f
        WHERE NOT EXISTS (SELECT 1 FROM account_package p
                           WHERE p.user_id=f.user_id AND p.package<>'basic')
       ON CONFLICT (user_id) DO NOTHING
     )
     SELECT user_id FROM first`,
    [userId, packageFreeMonths("basic")],
  );
  return started.rows.length > 0;
}
