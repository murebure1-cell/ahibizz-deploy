import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { accountDate } from "../../lib/display-date";
import { openingState } from "../../lib/opening";
import type { BillingEmail } from "../mail/billing";
import { mailTries } from "../system-log";
import type { BillingConfig } from "./config";
import { liveSubscriptionStatuses } from "./free-term";

/**
 * The reminders about the end of Basic's free year: their queue (migration 0079, table
 * billing_notice_mail) and its delivery, by the same claim, five-minute lease and back-off as
 * the moderation mail (src/server/moderation/mail.ts): 2^failures minutes, at most six hours,
 * given up after forty failures.
 *
 * Who is reminded: an approved, verified member who is not the founder, holds Basic, has a free
 * term and no subscription that is alive or still gives a package. Each kind is queued once per
 * term. Nobody lapses sooner than seven days after the 7-day reminder was queued, even when
 * billing is switched on late. While the app is closed nothing is queued and nothing is sent.
 */
export type BillingEmailSender = (message: BillingEmail) => Promise<void>;

// The members a reminder may concern, as a FROM clause: u is the account, f its free term.
// $1 is the mode, $2 the live statuses.
const concerned = `auth_user u JOIN account_free_period f ON f.user_id=u.id
  WHERE u.role='member' AND COALESCE(u.founder,false)=false AND u.approval='approved'
    AND u."emailVerified" AND u.erased_at IS NULL
    AND COALESCE((SELECT package FROM account_package p WHERE p.user_id=u.id),'basic')='basic'
    AND NOT EXISTS (SELECT 1 FROM billing_subscription s WHERE s.user_id=u.id AND s.mode=$1
                      AND (s.granted OR s.status=ANY($2::text[])))`;

/** Step 5 of the sweep: queues what is due now. The caller has checked that the app is open. */
export async function queueFreeTermReminders(
  pool: Pick<Pool, "query">,
  config: BillingConfig,
  now: Date = new Date(),
): Promise<void> {
  const values = [config.mode, liveSubscriptionStatuses, now];
  const insert = (kind: string, when: string) =>
    pool.query(
      `INSERT INTO billing_notice_mail (id, kind, recipient_user_id, term_end, next_attempt_at)
       SELECT gen_random_uuid(), '${kind}', u.id, f.free_until, $3::timestamptz
         FROM ${concerned} AND ${when}
       ON CONFLICT (kind, recipient_user_id, term_end) DO NOTHING`,
      values,
    );
  await insert(
    "free-30",
    `f.free_until - interval '30 days' <= $3::timestamptz
       AND $3::timestamptz < f.free_until - interval '7 days'`,
  );
  await insert("free-7", `f.free_until - interval '7 days' <= $3::timestamptz`);
  await pool.query(
    `INSERT INTO billing_free_term (user_id, lapses_at)
     SELECT u.id, GREATEST(f.free_until, $3::timestamptz + interval '7 days')
       FROM ${concerned} AND f.free_until - interval '7 days' <= $3::timestamptz
     ON CONFLICT (user_id) DO NOTHING`,
    values,
  );
  await insert(
    "free-ended",
    `EXISTS (SELECT 1 FROM billing_free_term t
              WHERE t.user_id=u.id AND t.lapses_at <= $3::timestamptz)`,
  );
}

type Claimed = {
  id: string;
  kind: "free-30" | "free-7" | "free-ended";
  term_end: Date;
  email: string | null;
};

/**
 * Claims one due reminder and sends it. "skipped": the recipient no longer qualifies (paid in the
 * meantime, moved to another package, suspended, erased), and the row is closed without sending.
 * Nothing about the recipient is logged here.
 */
export async function deliverNextBillingNotice(
  pool: Pool,
  config: BillingConfig,
  baseURL: string,
  send: BillingEmailSender,
  closed: boolean = openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
): Promise<"idle" | "accepted" | "skipped" | "failed"> {
  // Members are not written to while the app is closed; every row keeps its place.
  if (closed) return "idle";
  const claimId = randomUUID();
  const { rows } = await pool.query<Claimed>(
    `WITH candidate AS (
       SELECT m.id FROM billing_notice_mail m
        WHERE m.accepted_at IS NULL AND m.skipped_at IS NULL AND m.failures < ${mailTries}
          AND m.next_attempt_at <= now()
        ORDER BY m.next_attempt_at, m.id
        LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE billing_notice_mail m
        SET claim_id = $3, next_attempt_at = now() + interval '5 minutes'
       FROM candidate WHERE candidate.id = m.id
     RETURNING m.id, m.kind, m.term_end,
       (SELECT u.email FROM ${concerned} AND u.id = m.recipient_user_id
           AND f.free_until = m.term_end) AS email`,
    [config.mode, liveSubscriptionStatuses, claimId],
  );
  const item = rows[0];
  if (!item) return "idle";
  const close = (column: "accepted_at" | "skipped_at") =>
    pool.query(
      `UPDATE billing_notice_mail SET ${column} = now(), claim_id = NULL
        WHERE id = $1 AND claim_id = $2`,
      [item.id, claimId],
    );
  if (!item.email) {
    await close("skipped_at");
    return "skipped";
  }
  try {
    await send({
      kind: `membership-${item.kind}`,
      to: item.email,
      mailId: item.id,
      url: new URL("/naplata", baseURL).href,
      until: accountDate(item.term_end),
    });
  } catch {
    await pool.query(
      `UPDATE billing_notice_mail SET failures = failures + 1, claim_id = NULL,
           skipped_at = CASE WHEN failures + 1 >= ${mailTries} THEN now() ELSE skipped_at END,
           next_attempt_at = now() + interval '1 minute' * LEAST(360, power(2, failures))
       WHERE id = $1 AND claim_id = $2`,
      [item.id, claimId],
    );
    return "failed";
  }
  await close("accepted_at");
  return "accepted";
}
