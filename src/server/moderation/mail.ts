import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { accountSectionPath } from "../../lib/account-return";
import { type ModerationRule, moderationRules } from "../../lib/moderation";
import { openingState } from "../../lib/opening";
import type { ModerationEmail, ModerationEmailSender } from "../auth/mail";
import { mailTries } from "../system-log";

/**
 * The moderation mail queue (migration 0071, table moderation_mail). A decision queues one row in
 * its own transaction; the worker claims a row with a five-minute lease, reads the text from the
 * decision rows at send time and marks the row sent, or backs off 2^failures minutes (at most
 * six hours) and gives up after forty failures. The copy is approval-email.ts.
 */
export type ModerationMailKind = ModerationEmail["kind"];
type Reference =
  | { warningId: string }
  | { inspectionId: string }
  | { accountSuspensionId: string }
  | { reviewId: string };

/**
 * Queues one e-mail; a second one for the same decision is never made (moderation_mail_once),
 * except "review-removed": a review removed, restored and removed again is told each time. The
 * recipient is an account, or for a guest's review (migration 0072) the guest's address.
 */
export async function queueModerationMail(
  client: Pick<PoolClient, "query">,
  kind: ModerationMailKind,
  recipient: string | { email: string },
  reference: Reference,
) {
  await client.query(
    `INSERT INTO moderation_mail (id, kind, recipient_user_id, recipient_email, warning_id,
       inspection_id, account_suspension_id, review_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
    [
      randomUUID(),
      kind,
      typeof recipient === "string" ? recipient : null,
      typeof recipient === "string" ? null : recipient.email,
      "warningId" in reference ? reference.warningId : null,
      "inspectionId" in reference ? reference.inspectionId : null,
      "accountSuspensionId" in reference ? reference.accountSuspensionId : null,
      "reviewId" in reference ? reference.reviewId : null,
    ],
  );
}

/** The guest's confirmation link is valid this long after the e-mail is sent. */
export const reviewConfirmationHours = 72;
/** SHA-256 of a token, as the link table stores it. */
export function reviewTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type Claimed = {
  id: string;
  kind: ModerationMailKind;
  warning_id: string | null;
  inspection_id: string | null;
  account_suspension_id: string | null;
  review_id: string | null;
  email: string | null;
  deliverable: boolean;
};

const ruleLabel = (rule: string) =>
  Object.hasOwn(moderationRules, rule) ? moderationRules[rule as ModerationRule] : "Drugo";

async function compose(
  pool: Pool,
  item: Claimed & { email: string },
  baseURL: string,
): Promise<ModerationEmail | null> {
  const common = { to: item.email, mailId: item.id };
  if ((item.kind === "warning" || item.kind === "business-suspension") && item.warning_id) {
    const { rows } = await pool.query<{
      sequence: number;
      rule: string;
      finding: string;
      title: string;
      checked: string | null;
    }>(
      `SELECT w.sequence, w.rule, w.finding, b.title, to_char(i.visited_on, 'YYYY-MM-DD') AS checked
       FROM business_warning w JOIN directory_business b ON b.id = w.business_id
       LEFT JOIN inspection i ON i.id = w.inspection_id WHERE w.id = $1`,
      [item.warning_id],
    );
    const row = rows[0];
    if (!row) return null;
    const url = new URL(accountSectionPath("businesses"), baseURL).href;
    return item.kind === "warning"
      ? {
          kind: "warning",
          ...common,
          url,
          business: row.title,
          sequence: row.sequence,
          rule: ruleLabel(row.rule),
          finding: row.finding,
          checkedOn: row.checked,
        }
      : {
          kind: "business-suspension",
          ...common,
          url,
          business: row.title,
          rule: ruleLabel(row.rule),
          finding: row.finding,
        };
  }
  if (item.kind === "account-suspension" && item.account_suspension_id) {
    const { rows } = await pool.query<{ reason: string }>(
      "SELECT reason FROM account_suspension WHERE id = $1",
      [item.account_suspension_id],
    );
    if (!rows[0]) return null;
    return {
      kind: "account-suspension",
      ...common,
      url: new URL("/", baseURL).href,
      reason: rows[0].reason,
    };
  }
  if (item.kind === "review-confirmation" && item.review_id) {
    const { rows } = await pool.query<{ title: string; confirmed: boolean }>(
      `SELECT b.title, r.guest_confirmed_at IS NOT NULL AS confirmed FROM business_review r
       JOIN directory_business b ON b.id = r.business_id
       WHERE r.id = $1 AND r.author_user_id IS NULL`,
      [item.review_id],
    );
    const row = rows[0];
    // Already published (or deleted): there is nothing left to confirm.
    if (!row || row.confirmed) return null;
    // A fresh token at every sending: only its hash is stored, and only now, so the raw token
    // exists in this message alone. An earlier link stops working.
    const token = randomBytes(32).toString("base64url");
    await pool.query(
      `INSERT INTO business_review_guest_link (review_id, token_hash, token_expires_at)
       VALUES ($1, $2, now() + make_interval(hours => $3))
       ON CONFLICT (review_id) DO UPDATE SET token_hash = EXCLUDED.token_hash,
         token_expires_at = EXCLUDED.token_expires_at`,
      [item.review_id, reviewTokenHash(token), reviewConfirmationHours],
    );
    const url = new URL("/recenzija/potvrda", baseURL);
    url.hash = `k=${token}`;
    return { kind: "review-confirmation", ...common, url: url.href, business: row.title };
  }
  if (item.kind === "review-removed" && item.review_id) {
    const { rows } = await pool.query<{ title: string; hidden: boolean; reason: string | null }>(
      `SELECT b.title, r.hidden,
         (SELECT e.reason FROM business_review_event e WHERE e.review_id = r.id
            AND e.action = 'hide' ORDER BY e.next_version DESC LIMIT 1) AS reason
       FROM business_review r JOIN directory_business b ON b.id = r.business_id WHERE r.id = $1`,
      [item.review_id],
    );
    const row = rows[0];
    // Restored again before the message went out: there is no removal to tell.
    if (!row?.hidden || !row.reason) return null;
    return {
      kind: "review-removed",
      ...common,
      // No button: the text says everything, and the review is no longer shown anywhere.
      url: new URL("/", baseURL).href,
      business: row.title,
      reason: row.reason,
    };
  }
  if (item.kind === "inspection-task" && item.inspection_id) {
    const { rows } = await pool.query<{
      rule: string;
      title: string;
      city: string | null;
      status: string;
    }>(
      `SELECT i.rule, i.status, b.title, b.city FROM inspection i
       JOIN directory_business b ON b.id = i.business_id WHERE i.id = $1`,
      [item.inspection_id],
    );
    const row = rows[0];
    // A task cancelled before its mail went out is not announced any more.
    if (row?.status !== "assigned") return null;
    return {
      kind: "inspection-task",
      ...common,
      url: new URL(`/inspekcija/${item.inspection_id}`, baseURL).href,
      business: row.title,
      city: row.city,
      rule: ruleLabel(row.rule),
    };
  }
  return null;
}

/**
 * Claims one due e-mail and sends it. "skipped": the recipient's account is erased or has no
 * confirmed address, or the decision no longer calls for the message; the row is closed without
 * sending. Nothing about the recipient or the text is ever logged here.
 */
export async function deliverNextModerationMail(
  pool: Pool,
  baseURL: string,
  send: ModerationEmailSender,
  closed = openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
): Promise<"idle" | "accepted" | "skipped" | "failed"> {
  const claimId = randomUUID();
  const { rows } = await pool.query<Claimed>(
    `WITH candidate AS (
       SELECT m.id FROM moderation_mail m
       WHERE m.accepted_at IS NULL AND m.failures < ${mailTries} AND m.next_attempt_at <= now()
         -- Only the administration may receive mail before opening (entersBeforeOpening).
         -- Everyone else's mail, including a guest's, keeps its place until the app opens.
         AND (NOT $2::boolean OR EXISTS (
           SELECT 1 FROM auth_user u WHERE u.id = m.recipient_user_id
             AND u.erased_at IS NULL AND u.approval = 'approved' AND u."emailVerified"
             AND (u.role = 'owner' OR u.founder)
         ))
       ORDER BY m.next_attempt_at, m.id
       LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE moderation_mail m
     SET claim_id = $1, next_attempt_at = now() + interval '5 minutes'
     FROM candidate WHERE candidate.id = m.id
     RETURNING m.id, m.kind, m.warning_id, m.inspection_id, m.account_suspension_id, m.review_id,
       COALESCE(m.recipient_email,
         (SELECT u.email FROM auth_user u WHERE u.id = m.recipient_user_id)) AS email,
       m.recipient_email IS NOT NULL OR COALESCE((SELECT u."emailVerified" AND u.erased_at IS NULL
         FROM auth_user u WHERE u.id = m.recipient_user_id), false) AS deliverable`,
    [claimId, closed],
  );
  const item = rows[0];
  if (!item) return "idle";
  const done = () =>
    pool.query(
      "UPDATE moderation_mail SET accepted_at = now(), claim_id = NULL WHERE id = $1 AND claim_id = $2",
      [item.id, claimId],
    );
  let message: ModerationEmail | null = null;
  try {
    if (item.deliverable && item.email)
      message = await compose(pool, { ...item, email: item.email }, baseURL);
  } catch {
    message = null;
    await pool.query(
      `UPDATE moderation_mail SET failures = failures + 1, claim_id = NULL,
           next_attempt_at = now() + interval '1 minute' * LEAST(360, power(2, failures))
       WHERE id = $1 AND claim_id = $2`,
      [item.id, claimId],
    );
    return "failed";
  }
  if (!message) {
    await done();
    return "skipped";
  }
  try {
    await send(message);
  } catch {
    await pool.query(
      `UPDATE moderation_mail SET failures = failures + 1, claim_id = NULL,
           next_attempt_at = now() + interval '1 minute' * LEAST(360, power(2, failures))
       WHERE id = $1 AND claim_id = $2`,
      [item.id, claimId],
    );
    return "failed";
  }
  await done();
  return "accepted";
}
