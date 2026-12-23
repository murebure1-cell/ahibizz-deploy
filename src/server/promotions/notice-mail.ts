import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { accountDate } from "../../lib/display-date";
import { openingState } from "../../lib/opening";
import { isSponsoredKind, sponsoredNames, sponsoredPath } from "../../lib/sponsored";
import type { BillingConfig } from "../billing/config";
import type { SponsoredEmail } from "../mail/sponsored";
import { mailTries } from "../system-log";

/**
 * The mails about a place paid with Ahi credits (migration 0086): queued by the billing sweep,
 * sent by the mail worker with the same claim, five-minute lease and back-off as the membership
 * reminders (src/server/billing/notice-mail.ts).
 *
 * started: the place is showing (a banner from the moment the administration approved it).
 * ending: three days or less are left. ended: its time is over. Only places of the current
 * billing mode, and only recent ones, so switching this on never mails about old places.
 * While the app is closed nothing is queued and nothing is sent.
 */
export type SponsoredEmailSender = (message: SponsoredEmail) => Promise<void>;

/** Queues what is due now. The caller has checked that the app is open. */
export async function queueSponsoredNotices(
  pool: Pick<Pool, "query">,
  config: Pick<BillingConfig, "mode">,
  now: Date = new Date(),
): Promise<void> {
  const insert = (kind: string, when: string) =>
    pool.query(
      `INSERT INTO promotion_notice_mail (id, kind, order_id, next_attempt_at)
       SELECT gen_random_uuid(), '${kind}', p.id, $2::timestamptz
         FROM promotion_order p
        WHERE p.paid_credits IS NOT NULL AND p.credit_mode = $1 AND ${when}
       ON CONFLICT (kind, order_id) DO NOTHING`,
      [config.mode, now],
    );
  await insert(
    "started",
    `p.status = 'active' AND p.starts_at <= $2::timestamptz AND p.ends_at > $2::timestamptz
       AND p.starts_at > $2::timestamptz - interval '2 days'`,
  );
  await insert(
    "ending",
    `p.status = 'active' AND p.ends_at > $2::timestamptz
       AND p.ends_at - interval '3 days' <= $2::timestamptz`,
  );
  await insert(
    "ended",
    `p.status IN ('active', 'completed') AND p.ends_at <= $2::timestamptz
       AND p.ends_at > $2::timestamptz - interval '2 days'`,
  );
}

type Claimed = {
  id: string;
  kind: "started" | "ending" | "ended";
  place: string;
  business_id: string;
  business: string | null;
  ends_at: Date;
  showing: boolean;
  email: string | null;
};

/**
 * Claims one due mail and sends it. "skipped": the owner can no longer be written to (erased,
 * not approved), the business is gone, or a place that should be showing was cancelled.
 */
export async function deliverNextSponsoredNotice(
  pool: Pool,
  baseURL: string,
  send: SponsoredEmailSender,
  closed: boolean = openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
): Promise<"idle" | "accepted" | "skipped" | "failed"> {
  if (closed) return "idle";
  const claimId = randomUUID();
  const { rows } = await pool.query<Claimed>(
    `WITH candidate AS (
       SELECT m.id FROM promotion_notice_mail m
        WHERE m.accepted_at IS NULL AND m.skipped_at IS NULL AND m.failures < ${mailTries}
          AND m.next_attempt_at <= now()
        ORDER BY m.next_attempt_at, m.id
        LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE promotion_notice_mail m
        SET claim_id = $1, next_attempt_at = now() + interval '5 minutes'
       FROM candidate, promotion_order p
      WHERE candidate.id = m.id AND p.id = m.order_id
     RETURNING m.id, m.kind, p.kind AS place, p.business_id, p.ends_at,
       (p.status = 'active') AS showing,
       (SELECT b.title FROM directory_business b
         WHERE b.id = p.business_id AND b.deleted_at IS NULL AND b.owner_user_id = p.owner_id) AS business,
       (SELECT u.email FROM auth_user u
         WHERE u.id = p.owner_id AND u.erased_at IS NULL AND u.approval = 'approved'
           AND u."emailVerified") AS email`,
    [claimId],
  );
  const item = rows[0];
  if (!item) return "idle";
  const close = (column: "accepted_at" | "skipped_at") =>
    pool.query(
      `UPDATE promotion_notice_mail SET ${column} = now(), claim_id = NULL
        WHERE id = $1 AND claim_id = $2`,
      [item.id, claimId],
    );
  if (
    !item.email ||
    !item.business ||
    !isSponsoredKind(item.place) ||
    (item.kind !== "ended" && !item.showing)
  ) {
    await close("skipped_at");
    return "skipped";
  }
  try {
    const url = new URL(sponsoredPath, baseURL);
    url.searchParams.set("djelatnost", item.business_id);
    await send({
      kind: `sponsored-${item.kind}`,
      to: item.email,
      mailId: item.id,
      url: url.href,
      business: item.business,
      place: sponsoredNames[item.place],
      until: accountDate(item.ends_at),
    });
  } catch {
    await pool.query(
      `UPDATE promotion_notice_mail SET failures = failures + 1, claim_id = NULL,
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
