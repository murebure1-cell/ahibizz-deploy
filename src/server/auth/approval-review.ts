import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { adminSectionPath } from "../../lib/admin-navigation";
import {
  approvalReviewDue,
  approvalReviewNames,
  approvalReviewSpacingMinutes,
} from "../../lib/opening-mail";
import { retried } from "../preregistration/retry";
import type { ApprovalReviewEmailSender } from "./mail";

/**
 * The e-mail to the administration that accounts wait for approval (the owner's request of
 * 2026-11-30; migration 0069).
 *
 * An account is announced once it is ready for the administration's decision: an ordinary
 * person's account (a member, not the founder, not the administration account), its address
 * confirmed, its approval pending, not erased. Accounts the import of pre-registrations made are
 * not announced one by one (the administration brought them in itself); they are only counted in
 * the total that waits.
 *
 * Who receives it: every administration account with a confirmed address that may enter the
 * closed app (lib/opening.ts, `entersBeforeOpening`): the account with the administrator's role
 * ("AhiBizz administracija", or the founder's own account before the hand-over) and the
 * founder's personal account once it carries the founder mark.
 *
 * One administration account gets at most one message in ten minutes. It names the accounts
 * announced to it for the first time (by name only, at most `approvalReviewNames`) and how many
 * wait in all; the rest follow in the next message. Each named account is recorded against that
 * recipient before the claim is let go, so a restart or a second instance never names it again.
 * A failed message rests and is tried again, names and all. Only a stop in the moment between
 * the mail server taking a message and the record of it can repeat its names, once, and never
 * sooner than ten minutes later (a claim holds that long); losing a name instead was not
 * preferred. Nothing of a person is logged.
 */

const readyAccount = `a.erased_at IS NULL AND a.role='member' AND NOT a.founder
  AND a.account_kind='personal' AND a."emailVerified" AND a.approval='pending'`;

/** Accounts not yet named to this recipient, oldest first. `$1` the recipient, `$2` the limit. */
async function newAccounts(pool: Pool, recipientId: string) {
  return (
    await pool.query<{ id: string; name: string }>(
      `SELECT a.id, a.name FROM auth_user a
        WHERE ${readyAccount}
          AND NOT EXISTS (SELECT 1 FROM preregistration_account p
                           WHERE p.user_id=a.id AND p.account_created)
          AND NOT EXISTS (SELECT 1 FROM approval_review_notice n
                           WHERE n.recipient_id=$1 AND n.user_id=a.id)
        ORDER BY a."createdAt", a.id LIMIT $2`,
      [recipientId, approvalReviewNames],
    )
  ).rows;
}

export type ApprovalReviewRound = { sent: number; failed: number };

/**
 * One round: every administration account that is due and has someone new gets one message.
 * Called by the background worker; safe to run on several instances at once.
 */
export async function deliverApprovalReviews(
  pool: Pool,
  baseURL: string,
  send: ApprovalReviewEmailSender,
  now: () => number = Date.now,
): Promise<ApprovalReviewRound> {
  const recipients = (
    await pool.query<{
      id: string;
      email: string;
      lastSentAt: Date | null;
      attemptAt: Date | null;
      failures: number | null;
    }>(
      `SELECT r.id, r.email, m.last_sent_at AS "lastSentAt", m.attempt_at AS "attemptAt",
              m.failures
         FROM auth_user r LEFT JOIN approval_review_mail m ON m.recipient_id=r.id
        WHERE r.erased_at IS NULL AND r.approval='approved' AND r."emailVerified"
          AND (r.role='owner' OR r.founder)
        ORDER BY r.id`,
    )
  ).rows;
  const round: ApprovalReviewRound = { sent: 0, failed: 0 };
  const url = new URL(adminSectionPath("approvalQueue"), baseURL).href;
  for (const recipient of recipients) {
    const state =
      recipient.failures === null
        ? null
        : {
            lastSentAt: recipient.lastSentAt?.getTime() ?? null,
            attemptAt: recipient.attemptAt?.getTime() ?? null,
            failures: recipient.failures,
          };
    if (!approvalReviewDue(state, now())) continue;
    if (/[\r\n]/.test(recipient.email)) continue;
    if ((await newAccounts(pool, recipient.id)).length === 0) continue;
    // The database decides again, on the row it locks: never twice in ten minutes, never while
    // a failed attempt rests, and never on two instances at once. A claim holds the recipient
    // for at least ten minutes too: if the process stops after the message went out but before
    // it was recorded, the next message cannot come sooner than ten minutes after it.
    const claimed = (
      await pool.query(
        `INSERT INTO approval_review_mail AS m (recipient_id, attempt_at) VALUES ($1, now())
         ON CONFLICT (recipient_id) DO UPDATE SET attempt_at = now()
           WHERE (m.last_sent_at IS NULL
                  OR m.last_sent_at <= now() - make_interval(mins => $2))
             AND (m.attempt_at IS NULL
                  OR m.attempt_at <= now() - make_interval(
                       mins => GREATEST($2, LEAST(60, power(2, LEAST(6, m.failures)))::int)))
         RETURNING m.recipient_id`,
        [recipient.id, approvalReviewSpacingMinutes],
      )
    ).rows[0];
    if (!claimed) continue;
    const named = await newAccounts(pool, recipient.id);
    if (named.length === 0) {
      await pool.query("UPDATE approval_review_mail SET attempt_at=NULL WHERE recipient_id=$1", [
        recipient.id,
      ]);
      continue;
    }
    const total = (
      await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM auth_user a WHERE ${readyAccount}`,
      )
    ).rows[0];
    try {
      await send({
        kind: "approval-review",
        to: recipient.email,
        url,
        names: named.map((account) => account.name),
        total: Math.max(total?.n ?? 0, named.length),
        mailId: randomUUID(),
      });
    } catch {
      await pool.query(
        "UPDATE approval_review_mail SET failures=failures+1 WHERE recipient_id=$1",
        [recipient.id],
      );
      round.failed++;
      continue;
    }
    // The message is out: what it named is recorded with it, in one statement that must not
    // be lost to a passing fault.
    await retried(() =>
      pool.query(
        `WITH named AS (
           INSERT INTO approval_review_notice (recipient_id, user_id)
           SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING
         )
         UPDATE approval_review_mail
            SET last_sent_at=now(), attempt_at=NULL, failures=0
          WHERE recipient_id=$1`,
        [recipient.id, named.map((account) => account.id)],
      ),
    );
    round.sent++;
  }
  return round;
}
