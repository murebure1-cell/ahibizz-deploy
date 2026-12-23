import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { accountSectionPath } from "../lib/account-return";
import { adminActivityPath, ownQuestionsPath } from "../lib/activity";
import { heldReasons } from "../lib/admin-billing";
import { helpTicketLabel } from "../lib/help-center";
import { messageLink } from "../lib/messaging";
import { openingState } from "../lib/opening";
import { shortReviewName } from "../lib/reviews";
import { type SupportSubject, supportSubjects } from "../lib/support-requests";
import { accountTransaction } from "./auth/accounts";
import { describeUserAgent } from "./auth/my-logins";
import type {
  AdminWaitingEmail,
  BusinessByAdministrationEmail,
  NoticeEmail,
  NoticeEmailKind,
  NoticeEmailSender,
} from "./mail/notice";
import { mailTries, watchedNow } from "./system-log";

/**
 * The notice queue (migration 0077, table account_notice_mail). An event queues one row in its
 * own transaction; the moderation mail worker (moderation/mail-worker.ts) claims a due row with a
 * five-minute lease, reads the content from the referenced rows at send time and closes the row,
 * or backs off 2^failures minutes (at most six hours) and gives up after forty failures.
 *
 * Who gets mail: an approved account with a confirmed address that is not erased. A rejected
 * registration goes to the confirmed address of the suspended account; "profile-deleted" goes to
 * the address stored with it, which is cleared when the row closes. A new message and a new
 * review follow the person's e-mail switches; the other notices are always sent, like the
 * existing "Nalog i sigurnost" row.
 *
 * While the app is closed only the administration is written to (entersBeforeOpening in
 * lib/opening.ts), as with the moderation mail: every other row, one to a stored address
 * included, keeps its place and goes once the app is open, if its event still calls for it.
 */
type Query = Pick<PoolClient, "query">;
type References = {
  businessId?: string;
  businessVersion?: number;
  verificationKind?: "person" | "business";
  verificationVersion?: number;
  accountAuditId?: string;
  supportRequestId?: string;
  erasureRequestId?: string;
  threadId?: string;
  messageSequence?: number;
  reviewId?: string;
  deviceLabel?: string | null;
};

/** How long a new message waits for the person to read it in the app before a mail goes. */
export const messageNoticeDelayMinutes = 10;

/**
 * Queues one notice. The once-indexes make a repeat of the same event a no-op; a new message
 * joins the one already waiting for that conversation.
 */
export async function queueNotice(
  client: Query,
  kind: NoticeEmailKind,
  recipient: string | { email: string },
  references: References = {},
  delayMinutes = 0,
): Promise<void> {
  await client.query(
    `INSERT INTO account_notice_mail (id, kind, recipient_user_id, recipient_email, business_id,
       business_version, verification_kind, verification_version, account_audit_id,
       support_request_id, erasure_request_id, thread_id, message_sequence, review_id,
       device_label, next_attempt_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
       clock_timestamp() + make_interval(mins => $16::integer))
     ON CONFLICT DO NOTHING`,
    [
      randomUUID(),
      kind,
      typeof recipient === "string" ? recipient : null,
      typeof recipient === "string" ? null : recipient.email.toLowerCase(),
      references.businessId ?? null,
      references.businessVersion ?? null,
      references.verificationKind ?? null,
      references.verificationVersion ?? null,
      references.accountAuditId ?? null,
      references.supportRequestId ?? null,
      references.erasureRequestId ?? null,
      references.threadId ?? null,
      references.messageSequence ?? null,
      references.reviewId ?? null,
      references.deviceLabel ?? null,
      delayMinutes,
    ],
  );
}

/** Close a read message's wait and give any already-arrived unread message its own grace period. */
export async function retireReadMessageNotice(
  client: Query,
  recipient: string,
  thread: string,
  readSequence: number,
): Promise<void> {
  await client.query(
    `WITH retired AS (
       UPDATE account_notice_mail SET skipped_at=now(),claim_id=NULL
       WHERE kind='new-message' AND recipient_user_id=$1 AND thread_id=$2
         AND message_sequence<=$3 AND skipped_at IS NULL AND accepted_at IS NULL
       RETURNING id
     )
     INSERT INTO account_notice_mail (id,kind,recipient_user_id,thread_id,message_sequence,next_attempt_at)
     SELECT $4,'new-message',$1,$2,m.sequence,m.created_at + make_interval(mins => $5)
     FROM message_message m
     WHERE EXISTS (SELECT 1 FROM retired) AND m.thread_id=$2 AND m.sender_user_id<>$1
       AND m.sequence>$3 ORDER BY m.sequence LIMIT 1
     ON CONFLICT DO NOTHING`,
    [recipient, thread, readSequence, randomUUID(), messageNoticeDelayMinutes],
  );
}

/** "Windows · Edge" from a user agent, as "Aktivne prijave" shows it; null when unknown. */
export function deviceLabel(userAgent: unknown): string | null {
  const { device, browser } = describeUserAgent(userAgent);
  const label = [device, browser].filter(Boolean).join(" · ");
  return label || null;
}

/** The known-device key: the account, the device and the browser, never an address. */
export function deviceKey(userId: string, userAgent: unknown): string {
  const { device, browser } = describeUserAgent(userAgent);
  return createHash("sha256")
    .update(JSON.stringify([userId, device, browser]))
    .digest("hex");
}

/**
 * Remembers the device a session was made on and, when the account has signed in before but
 * never from this device, queues "Prijava s novog uređaja". The first device an account is seen
 * on is recorded silently: there is nothing to compare it with.
 */
export async function recordSignInDevice(
  pool: Pool,
  userId: string,
  userAgent: unknown,
): Promise<"known" | "first" | "new"> {
  const key = deviceKey(userId, userAgent);
  return accountTransaction(pool, async (client) => {
    // The next statement sees the previous sign-in's commit, including when both devices are new.
    const account = await client.query(
      "SELECT id FROM auth_user WHERE id=$1 AND erased_at IS NULL FOR NO KEY UPDATE",
      [userId],
    );
    if (!account.rowCount) throw new Error("Sign-in account unavailable.");
    const { rows } = await client.query<{ inserted: boolean; others: boolean }>(
      `WITH others AS (
         SELECT EXISTS (SELECT 1 FROM account_known_device WHERE user_id=$1 AND device_key<>$2) AS others
       ), upsert AS (
         INSERT INTO account_known_device (user_id, device_key) VALUES ($1, $2)
         ON CONFLICT (user_id, device_key) DO UPDATE SET last_seen = now()
         RETURNING (xmax = 0) AS inserted
       )
       SELECT upsert.inserted, others.others FROM upsert, others`,
      [userId, key],
    );
    const row = rows[0];
    if (!row?.inserted) return "known";
    if (!row.others) return "first";
    await queueNotice(client, "new-sign-in", userId, { deviceLabel: deviceLabel(userAgent) });
    return "new";
  });
}

/**
 * Whether a waiting "new message" mail goes: not when the person has read everything the other
 * side wrote, and not a second time in one unread streak (a mail went for an earlier message she
 * has not read yet).
 */
export function messageNoticeDecision(state: {
  readSequence: number;
  /** The other side's latest message in the conversation, 0 when there is none. */
  latestFromPeer: number;
  /** The message of the last mail that went for this conversation, if any. */
  lastMailedSequence: number | null;
}): "send" | "skip" {
  if (state.readSequence >= state.latestFromPeer) return "skip";
  if (state.lastMailedSequence !== null && state.lastMailedSequence > state.readSequence)
    return "skip";
  return "send";
}

/** A review author's name for the owner's mail: the full name only on a public profile. */
export function reviewAuthorName(name: string, publicProfile: boolean): string {
  const plain = name.replace(/\s+/gu, " ").trim();
  if (!plain) return "Član AhiBizza";
  return publicProfile ? plain : shortReviewName(plain);
}

type Claimed = {
  id: string;
  kind: NoticeEmailKind;
  recipient_user_id: string | null;
  business_id: string | null;
  business_version: number | null;
  verification_kind: "person" | "business" | null;
  verification_version: number | null;
  account_audit_id: string | null;
  support_request_id: string | null;
  thread_id: string | null;
  message_sequence: number | null;
  review_id: string | null;
  activity_id: string | null;
  device_label: string | null;
  created_at: Date;
  email: string | null;
  approval: string | null;
  verified: boolean;
  email_messages: boolean;
  email_reviews: boolean;
};

const href = (path: string, baseURL: string) => new URL(path, baseURL).href;

async function compose(
  pool: Pool,
  item: Claimed & { email: string },
  baseURL: string,
): Promise<NoticeEmail | null> {
  const common = { to: item.email, mailId: item.id };
  const at = item.created_at.toISOString();
  switch (item.kind) {
    case "admin-waiting":
    case "reel-decided": {
      // The bell row (0110) says what it is about; it is gone if the account was erased.
      const { rows } = await pool.query<{
        action: string;
        title: string | null;
        reel_title: string | null;
        review_body: string | null;
        business_id: string | null;
        held_reason: string | null;
        still_waiting: boolean;
      }>(
        // A thing decided before the mail goes out is not told any more.
        `SELECT a.action, b.title, r.title AS reel_title, rv.body AS review_body, a.business_id,
           held.outcome AS held_reason,
           CASE a.action WHEN 'business' THEN b.status='pending'
             WHEN 'changes' THEN b.editorial_revision IS NOT NULL
             WHEN 'reel' THEN r.status='pending'
             WHEN 'review' THEN rv.id IS NOT NULL AND NOT rv.hidden AND NOT rv.withdrawn
             WHEN 'payment' THEN held.id IS NOT NULL
             ELSE true END AS still_waiting
         FROM account_activity a
         LEFT JOIN directory_business b ON b.id=a.business_id
         LEFT JOIN business_reel r ON a.action IN ('reel','published','rejected') AND r.id=a.subject_id
         LEFT JOIN business_review rv ON a.action='review' AND rv.id=a.subject_id
         LEFT JOIN billing_webhook_inbox held ON a.action='payment' AND held.status='held'
           AND held.resolved_at IS NULL AND md5('billing-event:' || held.id)::uuid=a.subject_id
         WHERE a.id=$1 AND a.recipient_id=$2`,
        [item.activity_id, item.recipient_user_id],
      );
      const row = rows[0];
      if (!row || (item.kind === "admin-waiting" && !row.still_waiting)) return null;
      const what = row.action as AdminWaitingEmail["what"];
      if (item.kind === "admin-waiting" && (what === "problem" || what === "payment"))
        return {
          kind: item.kind,
          ...common,
          url: href(adminActivityPath(what), baseURL),
          what,
          business: null,
          subject:
            what === "payment"
              ? (heldReasons[row.held_reason ?? ""] ?? row.held_reason)
              : watchedNow()
                  .problems.map(({ title }) => title)
                  .join(", ") || null,
        };
      const business = row.title?.replace(/\s+/gu, " ").trim() || "Djelatnost";
      if (item.kind === "reel-decided")
        return {
          kind: item.kind,
          ...common,
          url: href(`/nalog/reels?djelatnost=${row.business_id}`, baseURL),
          published: row.action === "published",
          title: row.reel_title?.trim() || "Reel",
          business,
        };
      return {
        kind: item.kind,
        ...common,
        url: href(adminActivityPath(what), baseURL),
        what,
        business,
        subject: row.reel_title ?? row.review_body ?? null,
      };
    }
    case "business-submitted":
    case "business-published":
    case "business-returned":
    case "business-changes-rejected": {
      const { rows } = await pool.query<{
        title: string;
        status: string;
        reason: string | null;
        at: Date | null;
      }>(
        `SELECT b.title, b.status,
           (SELECT a.reason FROM directory_moderation_audit a WHERE a.business_id=b.id
              AND a.next_version=$3 AND a.previous_version<$3 ORDER BY a.created_at DESC LIMIT 1) AS reason,
           (SELECT a.created_at FROM directory_moderation_audit a WHERE a.business_id=b.id
              AND a.next_version=$3 AND a.previous_version<$3 ORDER BY a.created_at DESC LIMIT 1) AS at
         FROM directory_business b
         WHERE b.id=$1 AND b.owner_user_id=$2 AND b.deleted_at IS NULL
           AND ($4 <> 'business-submitted' OR (b.status='pending' AND NOT EXISTS (
             SELECT 1 FROM account_notice_mail newer WHERE newer.kind='business-submitted'
               AND newer.business_id=b.id AND newer.business_version>$3)))`,
        [item.business_id, item.recipient_user_id, item.business_version, item.kind],
      );
      const row = rows[0];
      if (!row) return null;
      const businesses = href(accountSectionPath("businesses"), baseURL);
      if (item.kind === "business-changes-rejected")
        // Taken down since, or no reason recorded: Moje djelatnosti tells the newer state.
        return row.status === "published" && row.reason
          ? { kind: item.kind, ...common, url: businesses, business: row.title, reason: row.reason }
          : null;
      if (item.kind === "business-submitted")
        return { kind: item.kind, ...common, url: businesses, business: row.title, at };
      if (item.kind === "business-published")
        // Taken down again before the mail went: there is no published page to open.
        return row.status === "published"
          ? {
              kind: item.kind,
              ...common,
              url: href(`/djelatnosti/${item.business_id}`, baseURL),
              business: row.title,
              at: (row.at ?? item.created_at).toISOString(),
            }
          : null;
      // Published since: the return is no longer the news.
      if (row.status === "published") return null;
      return {
        kind: item.kind,
        ...common,
        url: businesses,
        business: row.title,
        reason: row.reason,
      };
    }
    case "business-by-administration": {
      const { rows } = await pool.query<{
        title: string;
        action: BusinessByAdministrationEmail["what"];
        at: Date;
      }>(
        // Changed again since: that change is the news, and has its own mail.
        `SELECT CASE WHEN a.action='remove' THEN a.reason ELSE b.title END AS title, a.action,
                a.created_at AS at
           FROM directory_moderation_audit a JOIN directory_business b ON b.id=a.business_id
          WHERE b.id=$1 AND b.owner_user_id=$2 AND a.next_version=$3
            AND a.action IN ('archive','recover','remove')
            AND (a.action='remove' OR (b.deleted_at IS NULL
                 AND (b.status='archived') = (a.action='archive')))`,
        [item.business_id, item.recipient_user_id, item.business_version],
      );
      const row = rows[0];
      return row?.title
        ? {
            kind: item.kind,
            ...common,
            url: href(accountSectionPath("businesses"), baseURL),
            business: row.title,
            what: row.action,
            at: row.at.toISOString(),
          }
        : null;
    }
    case "verification-result": {
      const person = item.verification_kind === "person";
      const target = person ? item.recipient_user_id : item.business_id;
      const { rows } = await pool.query<{
        verified: boolean;
        reason: string;
        at: Date;
        label: string | null;
        latest: boolean;
      }>(
        `SELECT d.verified, d.reason, d.decided_at AS at,
           CASE WHEN d.kind='person' THEN (SELECT u.name FROM auth_user u WHERE u.id=d.target_id)
             ELSE (SELECT b.title FROM directory_business b WHERE b.id::text=d.target_id
                     AND b.owner_user_id=$4 AND b.deleted_at IS NULL) END AS label,
           NOT EXISTS (SELECT 1 FROM profile_verification_decision n WHERE n.kind=d.kind
             AND n.target_id=d.target_id AND n.result_version>d.result_version) AS latest
         FROM profile_verification_decision d
         WHERE d.kind=$1 AND d.target_id=$2 AND d.result_version=$3`,
        [item.verification_kind, target, item.verification_version, item.recipient_user_id],
      );
      const row = rows[0];
      // A later decision replaced this one before the mail went: only the latest is told.
      if (!row?.label || !row.latest) return null;
      const url = row.verified
        ? href(accountSectionPath(person ? "profile" : "businesses"), baseURL)
        : href("/nalog/verifikacija", baseURL);
      return {
        kind: item.kind,
        ...common,
        url,
        subject: person ? "person" : "business",
        label: row.label,
        verified: row.verified,
        reason: row.verified ? null : row.reason,
        at: row.at.toISOString(),
      };
    }
    case "account-rejected": {
      // Approved after all before the mail went: there is no rejection to tell.
      if (item.approval !== "suspended") return null;
      return { kind: item.kind, ...common, url: href("/", baseURL) };
    }
    case "support-received": {
      const { rows } = await pool.query<{
        subject: SupportSubject;
        reference: string;
        details: string;
      }>("SELECT subject, reference, details FROM support_request WHERE id=$1 AND actor_id=$2", [
        item.support_request_id,
        item.recipient_user_id,
      ]);
      const row = rows[0];
      if (!row || !Object.hasOwn(supportSubjects, row.subject)) return null;
      const help = row.subject === "help";
      return {
        kind: item.kind,
        ...common,
        url: href("/pomoc", baseURL),
        topic: help ? helpTicketLabel(row.reference) : supportSubjects[row.subject],
        question: help && row.details ? row.details : null,
      };
    }
    case "support-answered": {
      const { rows } = await pool.query<{ question: string; answer: string }>(
        "SELECT details AS question, answer FROM support_request WHERE id=$1 AND actor_id=$2 AND answer IS NOT NULL",
        [item.support_request_id, item.recipient_user_id],
      );
      const row = rows[0];
      if (!row) return null;
      const url = href(`${ownQuestionsPath}#${item.support_request_id}`, baseURL);
      return { kind: item.kind, ...common, url, ...row };
    }
    case "profile-deleted":
      return { kind: item.kind, ...common, url: href("/", baseURL), at };
    case "password-changed":
      return {
        kind: item.kind,
        ...common,
        url: href("/zaboravljena-lozinka", baseURL),
        at,
        device: item.device_label,
      };
    case "new-sign-in":
      return {
        kind: item.kind,
        ...common,
        url: href("/nalog/prijave", baseURL),
        at,
        device: item.device_label,
      };
    case "new-message": {
      if (
        !item.email_messages ||
        !item.thread_id ||
        !item.recipient_user_id ||
        item.message_sequence === null
      )
        return null;
      const { rows } = await pool.query<{
        kind: "person" | "business";
        peer: string;
        business_id: string | null;
        owner_side: boolean;
        title: string;
        read_sequence: number;
        last_mailed: number | null;
        latest_from_peer: number | null;
        sent_at: Date | null;
        open: boolean;
      }>(
        `SELECT t.kind, peer.id AS peer, t.business_id, t.right_user_id=$1 AS owner_side,
           CASE WHEN t.kind='business' THEN CASE WHEN t.left_user_id=$1 THEN b.title
             ELSE b.title||' · '||left(peer.name,128) END ELSE peer.name END AS title,
           own.read_sequence,
           (SELECT max(m.message_sequence) FROM account_notice_mail m WHERE m.kind='new-message'
              AND m.recipient_user_id=$1 AND m.thread_id=t.id AND m.accepted_at IS NOT NULL) AS last_mailed,
           (SELECT max(msg.sequence) FROM message_message msg WHERE msg.thread_id=t.id
              AND msg.sender_user_id=peer.id) AS latest_from_peer,
           (SELECT msg.created_at FROM message_message msg WHERE msg.thread_id=t.id
              AND msg.sequence=$3) AS sent_at,
           (NOT own.blocked AND NOT theirs.blocked
             AND NOT people_contact_blocked($1,peer.id)
             AND (t.kind='person' OR (b.status='published' AND b.owner_user_id=t.right_user_id))
             AND (t.kind<>'person' OR message_contact_allowed(peer.id,$1))) AS open
         FROM message_thread t
         JOIN auth_user peer ON peer.id=CASE WHEN t.left_user_id=$1 THEN t.right_user_id ELSE t.left_user_id END
         JOIN message_thread_member own ON own.thread_id=t.id AND own.user_id=$1
         JOIN message_thread_member theirs ON theirs.thread_id=t.id AND theirs.user_id=peer.id
         LEFT JOIN directory_business b ON b.id=t.business_id
         WHERE t.id=$2 AND $1 IN (t.left_user_id,t.right_user_id)`,
        [item.recipient_user_id, item.thread_id, item.message_sequence],
      );
      const row = rows[0];
      if (!row?.open || !row.sent_at) return null;
      if (row.read_sequence >= item.message_sequence) {
        // A claim can overlap a read. Older queue rows may also predate retirement on read.
        await retireReadMessageNotice(
          pool,
          item.recipient_user_id,
          item.thread_id,
          row.read_sequence,
        );
        return null;
      }
      if (
        messageNoticeDecision({
          readSequence: row.read_sequence,
          latestFromPeer: row.latest_from_peer ?? 0,
          lastMailedSequence: row.last_mailed,
        }) === "skip"
      )
        return null;
      // The owner's business inbox has no link to one customer; she lands on her messages.
      const path =
        row.kind === "person"
          ? messageLink({ kind: "person", targetId: row.peer })
          : row.business_id && !row.owner_side
            ? messageLink({ kind: "business", targetId: row.business_id })
            : accountSectionPath("messages");
      return {
        kind: item.kind,
        ...common,
        url: href(path, baseURL),
        from: row.title.replace(/\s+/gu, " ").trim() || "Član AhiBizza",
        at: row.sent_at.toISOString(),
      };
    }
    case "new-review": {
      if (!item.email_reviews) return null;
      const { rows } = await pool.query<{
        business_id: string;
        title: string;
        rating: number;
        body: string;
        guest_name: string | null;
        name: string | null;
        public_profile: boolean;
      }>(
        `SELECT b.id AS business_id, b.title, r.rating, r.body, r.guest_name, a.name,
           COALESCE(p.is_public, false) AS public_profile
         FROM business_review r JOIN directory_business b ON b.id=r.business_id
         LEFT JOIN auth_user a ON a.id=r.author_user_id
         LEFT JOIN personal_profile p ON p.user_id=a.id
         WHERE r.id=$1 AND b.owner_user_id=$2 AND b.deleted_at IS NULL AND b.status='published'
           AND NOT r.withdrawn AND NOT r.hidden AND r.author_user_id IS DISTINCT FROM b.owner_user_id
           AND ((r.author_user_id IS NULL AND r.guest_confirmed_at IS NOT NULL)
             OR (a.approval='approved' AND a."emailVerified" AND a.erased_at IS NULL))`,
        [item.review_id, item.recipient_user_id],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        kind: item.kind,
        ...common,
        url: href(`/djelatnosti/${row.business_id}`, baseURL),
        business: row.title,
        author: row.guest_name ?? reviewAuthorName(row.name ?? "", row.public_profile),
        rating: row.rating,
        text: row.body,
      };
    }
  }
}

/**
 * Claims one due notice and sends it. "skipped": the recipient may not get it any more, or the
 * event no longer calls for it; the row is closed without sending. Nothing about the recipient or
 * the text is ever logged here.
 */
export async function deliverNextNoticeMail(
  pool: Pool,
  baseURL: string,
  send: NoticeEmailSender,
  closed = openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
): Promise<"idle" | "accepted" | "skipped" | "failed"> {
  const claimId = randomUUID();
  const { rows } = await pool.query<Claimed>(
    `WITH candidate AS (
       SELECT m.id FROM account_notice_mail m
       WHERE m.accepted_at IS NULL AND m.skipped_at IS NULL AND m.failures < ${mailTries}
         AND m.next_attempt_at <= now()
         -- Only the administration may receive mail before opening (entersBeforeOpening).
         -- Everyone else's notice keeps its place until the app opens. The two security
         -- notices never wait: a changed password or a new device is told at once.
         AND (NOT $2::boolean OR m.kind IN ('password-changed','new-sign-in') OR EXISTS (
           SELECT 1 FROM auth_user u WHERE u.id = m.recipient_user_id
             AND u.erased_at IS NULL AND u.approval = 'approved' AND u."emailVerified"
             AND (u.role = 'owner' OR u.founder)
         ))
       ORDER BY m.next_attempt_at, m.id
       LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE account_notice_mail m
     SET claim_id = $1, next_attempt_at = now() + interval '5 minutes'
     FROM candidate WHERE candidate.id = m.id
     RETURNING m.id, m.kind, m.recipient_user_id, m.business_id, m.business_version,
       m.verification_kind, m.verification_version, m.account_audit_id, m.support_request_id,
       m.thread_id, m.message_sequence, m.review_id, m.activity_id, m.device_label, m.created_at,
       COALESCE(m.recipient_email, (SELECT u.email FROM auth_user u WHERE u.id = m.recipient_user_id
         AND u.erased_at IS NULL)) AS email,
       (SELECT u.approval FROM auth_user u WHERE u.id = m.recipient_user_id) AS approval,
       m.recipient_email IS NOT NULL OR COALESCE((SELECT u."emailVerified" AND u.erased_at IS NULL
         FROM auth_user u WHERE u.id = m.recipient_user_id), false) AS verified,
       COALESCE((SELECT p.email_messages FROM auth_account_preferences p
         WHERE p.user_id = m.recipient_user_id), true) AS email_messages,
       COALESCE((SELECT p.email_reviews FROM auth_account_preferences p
         WHERE p.user_id = m.recipient_user_id), true) AS email_reviews`,
    [claimId, closed],
  );
  const item = rows[0];
  if (!item) return "idle";
  // Closing a row forgets the stored address and device name: they were kept only to send it.
  const close = (column: "accepted_at" | "skipped_at") =>
    pool.query(
      `UPDATE account_notice_mail SET ${column} = now(), claim_id = NULL, recipient_email = NULL,
         device_label = NULL WHERE id = $1 AND claim_id = $2`,
      [item.id, claimId],
    );
  const failed = async () => {
    await pool.query(
      `UPDATE account_notice_mail SET failures = failures + 1, claim_id = NULL,
           skipped_at = CASE WHEN failures + 1 >= ${mailTries} THEN now() ELSE skipped_at END,
           next_attempt_at = now() + interval '1 minute' * LEAST(360, power(2, failures)),
           recipient_email = CASE WHEN failures + 1 >= ${mailTries} THEN NULL ELSE recipient_email END,
           device_label = CASE WHEN failures + 1 >= ${mailTries} THEN NULL ELSE device_label END
       WHERE id = $1 AND claim_id = $2`,
      [item.id, claimId],
    );
    return "failed" as const;
  };
  const allowed =
    item.kind === "profile-deleted"
      ? true
      : item.kind === "account-rejected"
        ? item.verified
        : item.verified && item.approval === "approved";
  let message: NoticeEmail | null = null;
  try {
    if (allowed && item.email)
      message = await compose(pool, { ...item, email: item.email }, baseURL);
  } catch {
    return failed();
  }
  if (!message) {
    await close("skipped_at");
    return "skipped";
  }
  try {
    await send(message);
  } catch {
    return failed();
  }
  await close("accepted_at");
  return "accepted";
}

/**
 * "Nova recenzija" to the owner of the reviewed business, by e-mail and in the bell (and so on
 * her phone), once per review: a member's first
 * save, or a guest's review when its link is confirmed. Whether it is still shown is decided at
 * sending.
 */
export async function queueReviewNotice(client: Query, reviewId: string): Promise<void> {
  const owner = (
    await client.query<{ owner: string }>(
      `SELECT b.owner_user_id AS owner FROM business_review r
       JOIN directory_business b ON b.id=r.business_id
       WHERE r.id=$1 AND r.author_user_id IS DISTINCT FROM b.owner_user_id`,
      [reviewId],
    )
  ).rows[0]?.owner;
  if (!owner) return;
  await queueNotice(client, "new-review", owner, { reviewId });
  await client.query(
    `INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side)
     SELECT $2,'review',r.id,1,'review',r.business_id,true FROM business_review r WHERE r.id=$1
     ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING`,
    [reviewId, owner],
  );
}
