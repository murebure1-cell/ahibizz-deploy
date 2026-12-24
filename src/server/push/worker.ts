import type { Pool } from "pg";
import { sendNotification } from "web-push";
import { type ActivityRow, activityLabel, activityText } from "../../lib/activity";
import { accountDate } from "../../lib/display-date";
import { translator } from "../../lib/i18n/translate-catalog";
import { activityListSql } from "../account-activity";
import { getAuthDatabasePool, readAuthConfiguration } from "../auth/service";
import { failed, runJob, unavailableCause, worked } from "../system-log";
import { type FcmOutcome, type FcmPayload, getFcmSender } from "./fcm";
import { readPushSubscription, signingKeys } from "./service";

type Job = {
  id: string;
  kind: "test" | "message" | "activity";
  device_id: string | null;
  attempts: number;
};
/**
 * The words on the phone, as drawn ("Zaključan ekran"): the bell's title and its sentence. A
 * message says who writes and never what: it passes through Google and shows on a locked screen.
 */
export function pushNotice(row: ActivityRow): { title: string; text: string } {
  const t = translator("bs");
  const title = t(activityLabel(row));
  const who = row.personName ?? row.businessTitle;
  if (row.kind === "message") return { title, text: who ? `Piše ti ${who}.` : `${title}.` };
  // "Akcija kod …" would need the name declined; the name itself leads instead.
  if (row.kind === "offer" && row.businessTitle && row.subjectName)
    return {
      title: `Akcija: ${row.businessTitle}`,
      text: row.endsOn
        ? `${row.subjectName}. Do ${accountDate(row.endsOn)}`
        : `${row.subjectName}.`,
    };
  if (row.kind === "admin" && row.businessTitle) return { title, text: row.businessTitle };
  return { title, text: activityText(row, t) };
}
async function noticeOf(pool: Pool, accountId: unknown, activityId: unknown) {
  if (typeof accountId !== "string" || typeof activityId !== "string") return {};
  const row = (
    await pool.query<ActivityRow>(
      `SELECT * FROM (${activityListSql}) bell WHERE bell.id=$2::uuid LIMIT 1`,
      [accountId, activityId],
    )
  ).rows[0];
  return row ? { notice: pushNotice(row) } : {};
}
const pushBatch = 8;
type NativeSend = (token: string, payload: FcmPayload) => Promise<FcmOutcome>;
export async function dispatchDuePush(
  pool: Pool,
  contact: string,
  send = sendNotification,
  // Null while the Firebase service account is not configured: native deliveries are dropped.
  native: NativeSend | null = getFcmSender(),
) {
  // A short claim survives process death. Concurrent app replicas cannot claim the same work.
  await pool.query(`WITH expired AS (
    DELETE FROM push_delivery WHERE expires_at<=clock_timestamp() RETURNING id
  ) UPDATE push_device SET test_state='failed' FROM expired
    WHERE test_id=expired.id AND test_state='scheduled'`);
  const jobs = (
    await pool.query<Job>(`WITH batch AS (
    SELECT id FROM push_delivery WHERE due_at<=clock_timestamp() ORDER BY due_at,id LIMIT ${pushBatch} FOR UPDATE SKIP LOCKED
  ) UPDATE push_delivery q SET due_at=clock_timestamp()+interval '1 minute', attempts=attempts+1
    FROM batch WHERE q.id=batch.id RETURNING q.id,q.device_id,q.kind,q.attempts`)
  ).rows;

  await Promise.all(
    jobs.map(async (job) => {
      const drop = () =>
        pool.query("DELETE FROM push_delivery WHERE id=$1 AND attempts=$2", [job.id, job.attempts]);
      const device = (
        await pool.query(
          `SELECT d.endpoint,d.auth_key,d.p256dh,d.token,d.id AS native_id,d.user_id AS account_id,queued_message.thread_id,
        COALESCE(activity.id,thread_activity.id) AS activity_id,
        CASE WHEN activity.kind='connection' THEN activity.action END AS connection_action,
        activity.kind='offer' AS offer_activity,
        activity.kind='suggestion' AS suggestion_activity,
        activity.kind='job' AS job_activity,
        activity.kind='partnership' AS partnership_activity,
        activity.kind='badge' AS badge_activity,
        CASE WHEN activity.kind='admin' THEN activity.action END AS admin_activity,
        CASE WHEN owned_thread.kind='business' AND owned_thread.right_user_id=d.user_id
          THEN owned_thread.id END AS business_thread_id
      FROM push_delivery q
      JOIN (
        SELECT id,user_id,session_id,test_id,endpoint,auth_key,p256dh,NULL::text AS token FROM push_device
        UNION ALL
        SELECT id,user_id,session_id,NULL::uuid,NULL::text,NULL::text,NULL::text,token
          FROM native_push_device WHERE enabled
      ) d ON (d.token IS NULL AND d.id=q.device_id) OR (d.token IS NOT NULL AND d.id=q.native_device_id)
      JOIN auth_user u ON u.id=d.user_id
      JOIN auth_session s ON s.id=d.session_id AND s."userId"=u.id
      LEFT JOIN account_activity activity ON activity.id=q.activity_id
      LEFT JOIN message_message queued_message ON queued_message.id=q.message_id
      LEFT JOIN account_activity thread_activity ON thread_activity.kind='message'
        AND thread_activity.subject_id=queued_message.thread_id AND thread_activity.recipient_id=d.user_id
      LEFT JOIN message_thread owned_thread ON owned_thread.id=COALESCE(queued_message.thread_id,
        CASE WHEN activity.kind='message' THEN activity.subject_id END)
      WHERE q.id=$1 AND q.attempts=$2 AND s."expiresAt">clock_timestamp()
        AND u.approval='approved' AND u."emailVerified" AND
        ((q.kind='test' AND q.id=d.test_id) OR (q.kind='activity' AND
          activity.recipient_id=d.user_id AND activity.read_at IS NULL AND
          ((NOT activity.owner_side AND activity.kind<>'reel') OR EXISTS (
            SELECT 1 FROM directory_business b WHERE b.id=activity.business_id
              AND b.owner_user_id=d.user_id AND b.deleted_at IS NULL
          )) AND (activity.kind<>'connection' OR EXISTS (
            SELECT 1 FROM people_connection c WHERE c.id=activity.subject_id
              AND c.version=activity.version
              AND NOT people_contact_blocked(c.left_user_id,c.right_user_id)
          )) AND (activity.kind<>'job' OR activity.action='hidden' OR EXISTS (
            SELECT 1 FROM job_application ja JOIN job_ad ad ON ad.id=ja.ad_id
              JOIN directory_business jb ON jb.id=ad.business_id
            WHERE ja.id=activity.subject_id AND ja.status<>'withdrawn'
              AND NOT people_contact_blocked(ja.user_id,jb.owner_user_id)
          )) AND (activity.kind<>'partnership' OR activity.action='hidden' OR EXISTS (
            SELECT 1 FROM business_partnership bp JOIN directory_business pb
              ON pb.id=CASE WHEN bp.buyer_business_id=activity.business_id
                THEN bp.supplier_business_id ELSE bp.buyer_business_id END
            WHERE bp.id=activity.subject_id
              AND bp.status=CASE activity.action WHEN 'request' THEN 'pending' ELSE 'confirmed' END
              AND NOT people_contact_blocked(d.user_id,pb.owner_user_id)
          ))
        ) OR (q.kind='message' AND EXISTS (
          SELECT 1 FROM message_message m JOIN message_thread t ON t.id=m.thread_id
          JOIN message_thread_member member ON member.thread_id=t.id AND member.user_id=d.user_id
          WHERE m.id=q.message_id AND member.read_sequence<m.sequence AND
            NOT people_contact_blocked(t.left_user_id,t.right_user_id)
          AND (t.kind='person' OR NOT EXISTS (SELECT 1 FROM message_thread_member any_member WHERE any_member.thread_id=t.id AND any_member.blocked))
          AND (t.kind='person' OR EXISTS (SELECT 1 FROM directory_business b WHERE b.id=t.business_id AND b.owner_user_id=t.right_user_id AND b.status='published'))
        )))`,
          [job.id, job.attempts],
        )
      ).rows[0];
      if (!device) {
        await drop();
        return;
      }
      // A friend request and its acceptance have their own sentence and open "Prijatelji".
      const about =
        device.connection_action === "request"
          ? ({ about: "friend-request" } as const)
          : device.connection_action === "accept"
            ? ({ about: "friend-accepted" } as const)
            : device.offer_activity === true
              ? ({ about: "offer" } as const)
              : device.suggestion_activity === true
                ? ({ about: "suggestion" } as const)
                : device.job_activity === true
                  ? ({ about: "job" } as const)
                  : device.partnership_activity === true
                    ? ({ about: "partnership" } as const)
                    : device.badge_activity === true
                      ? ({ about: "badge" } as const)
                      : {};
      let outcome: "accepted" | "failed" = "failed";
      if (typeof device.token === "string") {
        // The app opens the conversation itself, so it is told which one for every message.
        const sent = native
          ? await native(device.token, {
              kind: job.kind,
              id: job.id,
              ...(typeof device.activity_id === "string" ? { activityId: device.activity_id } : {}),
              ...(typeof device.thread_id === "string" ? { threadId: device.thread_id } : {}),
              ...about,
              ...(await noticeOf(pool, device.account_id, device.activity_id)),
              // Two accounts may share the phone: the tap opens the one this is for.
              ...(typeof device.account_id === "string" ? { accountId: device.account_id } : {}),
              ...(typeof device.admin_activity === "string"
                ? { admin: device.admin_activity }
                : {}),
            })
          : "failed";
        if (sent === "unregistered")
          await pool.query("DELETE FROM native_push_device WHERE id=$1", [device.native_id]);
        else if (sent !== "retry" || job.attempts >= 3) await drop();
        return;
      }
      try {
        const subscription = readPushSubscription({
          endpoint: device.endpoint,
          keys: { auth: device.auth_key, p256dh: device.p256dh },
        });
        const signer = await signingKeys(pool);
        const payload = {
          kind: job.kind,
          id: job.id,
          ...(typeof device.activity_id === "string" ? { activityId: device.activity_id } : {}),
          ...about,
          // A customer's message to her business opens that conversation in "Moje djelatnosti".
          ...(typeof device.business_thread_id === "string"
            ? { threadId: device.business_thread_id }
            : {}),
        };
        await send(subscription, JSON.stringify(payload), {
          TTL: 300,
          urgency: "normal",
          timeout: 8000,
          contentEncoding: "aes128gcm",
          vapidDetails: { subject: `mailto:${contact}`, ...signer },
        });
        outcome = "accepted";
        worked("browser");
      } catch (error) {
        const status =
          typeof error === "object" && error !== null && "statusCode" in error
            ? Number(error.statusCode)
            : 0;
        if (status === 404 || status === 410) {
          await pool.query("DELETE FROM push_device WHERE id=$1", [job.device_id]);
          return;
        }
        failed("browser", status ? `HTTP ${status}` : unavailableCause(error));
        if ((status === 429 || status === 0 || status >= 500) && job.attempts < 3) return;
      }
      if (job.kind === "test")
        await pool.query(
          "UPDATE push_device SET test_state=$2 WHERE test_id=$1 AND test_state IN ('scheduled','accepted')",
          [job.id, outcome],
        );
      await drop();
    }),
  );
  return jobs.length;
}

const runtime = globalThis as typeof globalThis & {
  __ahiPushWorker?: ReturnType<typeof setInterval>;
};
export function startPushWorker() {
  if (
    runtime.__ahiPushWorker ||
    process.env.NEXT_PHASE === "phase-production-build" ||
    !readAuthConfiguration()
  )
    return;
  let running = false;
  runtime.__ahiPushWorker = setInterval(async () => {
    if (running) return;
    running = true;
    await runJob("push", async () => {
      const pool = getAuthDatabasePool(),
        config = readAuthConfiguration();
      if (!pool || !config) return;
      // A full batch means more is waiting (an offer to many people), and what waits ten minutes
      // is dropped.
      for (let batch = 0; batch < 25; batch++)
        if ((await dispatchDuePush(pool, config.smtp.from)) < pushBatch) break;
    });
    running = false;
  }, 5000);
  runtime.__ahiPushWorker.unref();
}
