import type { Pool } from "pg";

/**
 * Where the versions of reminders start. A row of account_activity is unique by recipient, kind,
 * subject and version, and the versions of an appointment's own changes count up from 1, so a
 * number from here on is a row of its own.
 */
export const reminderVersion = 2_000_000_000;
/**
 * The version of the reminder for one start: the base plus the start's minute since 1970 (below
 * the integer limit until 2249). An appointment that is moved gets a reminder of its own, and
 * the one written for the old time no longer matches and is not shown (account-activity.ts).
 */
export const reminderVersionSql = (alias: string) =>
  `(${reminderVersion}+floor(extract(epoch FROM ${alias}.starts_at)/60)::integer)`;

function localClock(moment: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-ca-gregory-nu-latn", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(moment)
      .map((part) => [part.type, part.value]),
  );
  return {
    day: Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86_400_000,
    hour: Number(parts.hour),
  };
}

/**
 * "Podsjetnik" is due the day before the appointment, between 17 and 20 h on the clock of the
 * appointment's own time zone. An appointment made later that evening gets none.
 */
export function reminderDue(now: Date, startsAt: Date, timeZone: string): boolean {
  try {
    const here = localClock(now, timeZone);
    return here.hour >= 17 && here.hour < 20 && localClock(startsAt, timeZone).day === here.day + 1;
  } catch {
    return false;
  }
}

/**
 * Writes service / reminder to each member whose confirmed appointment is tomorrow; the push
 * follows from the row, under her choice for bookings. Safe to run every minute and from several
 * processes: the row's key lets it be written once. Returns how many were written.
 */
export async function remindOfAppointments(pool: Pool, now = new Date()): Promise<number> {
  // Tomorrow ends at most 31 hours after 17 h today.
  const due = (
    await pool.query<{ id: string; starts_at: Date; timezone: string }>(
      `SELECT e.id,e.starts_at,e.timezone FROM booking_entry e
       WHERE e.kind='customer' AND e.status='confirmed' AND e.starts_at>$1 AND e.starts_at<$1::timestamptz+interval '31 hours'
         AND NOT EXISTS (SELECT 1 FROM account_activity a WHERE a.recipient_id=e.customer_user_id
           AND a.kind='service' AND a.subject_id=e.id AND a.version=${reminderVersionSql("e")})
       ORDER BY e.starts_at LIMIT 500`,
      [now.toISOString()],
    )
  ).rows.filter((row) => reminderDue(now, row.starts_at, row.timezone));
  if (!due.length) return 0;
  const written = await pool.query(
    `INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id)
     SELECT e.customer_user_id,'service',e.id,${reminderVersionSql("e")},'reminder',e.business_id FROM booking_entry e
     WHERE e.id=ANY($1::uuid[]) AND e.kind='customer' AND e.status='confirmed'
     ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING`,
    [due.map((row) => row.id)],
  );
  return written.rowCount ?? 0;
}
