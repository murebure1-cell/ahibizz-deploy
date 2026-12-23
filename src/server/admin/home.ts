import type { PoolClient } from "pg";
import { heldReasons } from "../../lib/admin-billing";
import {
  type AdminCase,
  type AdminCaseKind,
  type AdminHome,
  type AdminReminder,
  attentionRules,
} from "../../lib/admin-home";
import {
  adminBusinessPath,
  adminReelsPath,
  adminSectionPath,
  investorApplicationsPath,
  memberCardPath,
  moderationQueuePath,
  reportPath,
  reviewReportsPath,
  sponsoredBannersPath,
} from "../../lib/admin-navigation";
import type { AdminQueueId } from "../../lib/admin-today";
import { type FindingKind, findingKinds, moderationRules } from "../../lib/moderation";
import { type ReviewReportReason, reviewReportReasons } from "../../lib/reviews";
import { type SupportSubject, supportCaseTitle } from "../../lib/support-requests";
import { localToday, weekStart } from "../admin-overview";
import { readHeldEvents, readPaidThisMonth } from "../billing/admin";
import { billingMode } from "../billing/config";
import { listPendingBanners } from "../promotions/sponsored";

type Query = Pick<PoolClient, "query">;

/** Danas shows the newest of each queue, up to this many; all of them stand in its own list. */
const perQueue = 50;

type Waiting = Omit<AdminCase, "at" | "kind"> & { at: Date; kind?: AdminCaseKind };
const line = (...parts: (string | null | undefined)[]) =>
  parts
    .map((part) => part?.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" · ")
    .slice(0, 200);

export const requestKind = (subject: SupportSubject): AdminCaseKind =>
  subject === "help"
    ? "question"
    : subject === "verification" || subject === "deletion"
      ? subject
      : "report";

/** The same rows readAdminTodayQueues counts, one reader for each of its queues. */
const queues: Record<AdminQueueId, (client: Query) => Promise<Waiting[]>> = {
  async accounts(client) {
    const { rows } = await client.query<{ id: string; name: string; at: Date }>(
      `SELECT id, name, "createdAt" AS at FROM auth_user
       WHERE approval='pending' AND role='member' AND "emailVerified"
       ORDER BY "createdAt" DESC LIMIT ${perQueue}`,
    );
    return rows.map(({ id, name, at }) => ({
      id,
      title: name,
      detail: "Novi nalog čeka odobrenje",
      at,
      href: memberCardPath(id),
    }));
  },
  async businesses(client) {
    const { rows } = await client.query<{
      id: string;
      title: string;
      city: string;
      owner: string;
      isNew: boolean;
      revision: boolean;
      images: boolean;
      at: Date;
    }>(
      `SELECT b.id, b.title, b.city, u.name AS owner, b.status='pending' AS "isNew",
              b.editorial_revision IS NOT NULL AS revision, images.business_id IS NOT NULL AS images,
              -- A new listing waits since it was sent: the latest move into "pending" in the audit.
              -- updated_at moves with any later change (hours, location, a mark).
              least(CASE WHEN b.status='pending'
                           THEN COALESCE((SELECT max(a.created_at) FROM directory_moderation_audit a
                                           WHERE a.business_id=b.id AND a.next_status='pending'
                                             AND a.previous_status IS DISTINCT FROM 'pending'),
                                         b.created_at)
                         WHEN b.editorial_revision IS NOT NULL THEN b.updated_at END,
                    images.oldest) AS at
       FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id
       LEFT JOIN (SELECT business_id, min(updated_at) AS oldest FROM directory_business_image_proposal
                  GROUP BY business_id) images ON images.business_id=b.id
       WHERE b.deleted_at IS NULL
         AND (b.status='pending' OR b.editorial_revision IS NOT NULL OR images.business_id IS NOT NULL)
       ORDER BY at DESC LIMIT ${perQueue}`,
    );
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      detail: row.isNew
        ? line("Nova djelatnost", row.city)
        : line(
            row.revision && row.images
              ? "Izmjene i nove slike"
              : row.revision
                ? "Izmjene objavljene djelatnosti"
                : "Nove slike",
            row.owner,
          ),
      at: row.at,
      href: adminBusinessPath(row.id),
    }));
  },
  async reports(client) {
    const { rows } = await client.query<{
      id: string;
      subject: SupportSubject;
      details: string;
      name: string;
      at: Date;
    }>(
      `SELECT r.id, r.subject, r.details, u.name, r.created_at AS at
       FROM support_request r JOIN auth_user u ON u.id=r.actor_id
       WHERE r.resolved_at IS NULL ORDER BY r.created_at DESC LIMIT ${perQueue}`,
    );
    return rows.map((row) => ({
      id: row.id,
      kind: requestKind(row.subject),
      title: supportCaseTitle(row.subject, row.name),
      detail:
        line(row.details) || (row.subject === "deletion" ? "Nalog i sve objavljeno" : "Profil"),
      at: row.at,
      href: reportPath(row.id),
    }));
  },
  async investors(client) {
    const { rows } = await client.query<{ id: string; name: string; town: string; at: Date }>(
      `SELECT id, name, town, created_at AS at FROM investor_application
       WHERE status='new' ORDER BY created_at DESC LIMIT ${perQueue}`,
    );
    return rows.map(({ id, name, town, at }) => ({
      id,
      title: name,
      detail: line("Prijava investitora", town),
      at,
      href: `${investorApplicationsPath}/${id}`,
    }));
  },
  async reels(client) {
    const { rows } = await client.query<{ id: string; title: string; business: string; at: Date }>(
      `SELECT r.id, r.title, b.title AS business, r.created_at AS at
       FROM business_reel r JOIN directory_business b ON b.id=r.business_id
       WHERE r.status='pending' AND b.deleted_at IS NULL ORDER BY r.created_at DESC LIMIT ${perQueue}`,
    );
    return rows.map(({ id, title, business, at }) => ({
      id,
      title: "Reel čeka pregled",
      detail: line(business, title),
      at,
      href: adminReelsPath,
    }));
  },
  async reviews(client) {
    const { rows } = await client.query<{
      id: string;
      business: string;
      reason: ReviewReportReason;
      at: Date;
    }>(
      `SELECT r.id, b.title AS business, r.reason, r.created_at AS at
       FROM business_review_report r JOIN directory_business b ON b.id=r.business_id
       WHERE r.status='open' ORDER BY r.created_at DESC LIMIT ${perQueue}`,
    );
    return rows.map(({ id, business, reason, at }) => ({
      id,
      title: "Prijavljena recenzija",
      detail: line(business, reviewReportReasons[reason]),
      at,
      href: reviewReportsPath,
    }));
  },
  async moderation(client) {
    const { rows } = await client.query<{
      id: string;
      business: string;
      rule: keyof typeof moderationRules | null;
      finding: FindingKind | null;
      at: Date;
    }>(
      `SELECT r.id, b.title AS business, r.rule, NULL::text AS finding, r.created_at AS at
         FROM business_report r JOIN directory_business b ON b.id=r.business_id WHERE r.status='open'
       UNION ALL
       SELECT i.id, b.title, NULL, i.finding, i.reported_at
         FROM inspection i JOIN directory_business b ON b.id=i.business_id WHERE i.status='reported'
       ORDER BY at DESC LIMIT ${perQueue}`,
    );
    return rows.map(({ id, business, rule, finding, at }) => ({
      id,
      title: rule ? "Prijavljen prekršaj pravila" : "Inspektor je poslao nalaz",
      detail: line(business, rule ? moderationRules[rule] : finding && findingKinds[finding]),
      at,
      href: moderationQueuePath,
    }));
  },
  async payments(client) {
    const mode = billingMode();
    if (!mode) return [];
    return (await readHeldEvents(client, mode)).map((event) => ({
      id: event.inboxId,
      title: "Uplata čeka provjeru",
      detail: line(event.userName, heldReasons[event.outcome ?? ""] ?? event.eventType),
      at: new Date(event.receivedAt),
      href: adminSectionPath("payments"),
    }));
  },
  async banners(client) {
    return (await listPendingBanners(client)).map((banner) => ({
      id: banner.id,
      title: "Baner za početnu",
      detail: line(
        banner.businessTitle,
        `${banner.days} dana`,
        banner.reach === "city"
          ? banner.city
          : banner.reach === "country"
            ? "cijela država"
            : "cijeli svijet",
      ),
      at: new Date(banner.createdAt),
      href: sponsoredBannersPath,
    }));
  },
};

/** Open reminders until a week from now, the overdue ones first. */
async function readReminders(client: Query): Promise<AdminReminder[]> {
  const { rows } = await client.query<AdminReminder>(
    `SELECT n.id, n.body, n.remind_on::text AS "on", u.id AS "memberId", u.name AS member
     FROM admin_member_note n JOIN auth_user u ON u.id=n.user_id
     WHERE n.remind_on < ${localToday} + 7 AND n.done_at IS NULL
     ORDER BY n.remind_on, n.created_at LIMIT 100`,
  );
  return rows;
}

/** Danas in one answer: every number is a count of rows that stand in the database now. */
export async function readAdminHome(client: Query): Promise<AdminHome> {
  const cases: AdminCase[] = [];
  for (const [queue, read] of Object.entries(queues) as [
    AdminQueueId,
    (client: Query) => Promise<Waiting[]>,
  ][])
    for (const row of await read(client))
      cases.push({ kind: queue as AdminCaseKind, ...row, at: row.at.toISOString() });
  cases.sort((a, b) => b.at.localeCompare(a.at));

  const { rows } = await client.query<
    Omit<AdminHome["figures"], "paidMonth"> & AdminHome["attention"]
  >(
    `WITH week AS (SELECT ${weekStart} AS start, ${weekStart} + interval '7 days' AS finish)
     SELECT
      (SELECT count(*)::int FROM auth_user WHERE erased_at IS NULL) AS members,
      (SELECT count(*)::int FROM auth_user, week WHERE erased_at IS NULL AND "createdAt" >= week.start) AS "membersWeek",
      (SELECT count(*)::int FROM directory_business WHERE status='published' AND deleted_at IS NULL) AS businesses,
      (SELECT count(*)::int FROM directory_business, week WHERE status='published' AND deleted_at IS NULL
         AND published_at >= week.start) AS "businessesWeek",
      (SELECT COALESCE(sum(views),0)::int FROM business_view_day WHERE day=${localToday})
        + (SELECT COALESCE(sum(views),0)::int FROM profile_view_day WHERE day=${localToday}) AS "viewsToday",
      (SELECT COALESCE(sum(views),0)::int FROM business_view_day WHERE day=${localToday} - 1)
        + (SELECT COALESCE(sum(views),0)::int FROM profile_view_day WHERE day=${localToday} - 1) AS "viewsYesterday",
      -- What starts this week; cancelled and declined ones are left out, and time the owner blocked.
      (SELECT count(*)::int FROM booking_entry, week WHERE kind<>'block'
         AND status NOT IN ('cancelled','declined') AND starts_at >= week.start AND starts_at < week.finish)
        + (SELECT count(*)::int FROM rental_booking, week WHERE kind='customer'
         AND status NOT IN ('cancelled','declined') AND starts_at >= week.start AND starts_at < week.finish)
        + (SELECT count(*)::int FROM stay_booking, week WHERE kind='customer'
         AND status NOT IN ('cancelled','declined')
         AND check_in >= (week.start AT TIME ZONE 'Europe/Sarajevo')::date
         AND check_in < (week.finish AT TIME ZONE 'Europe/Sarajevo')::date) AS "bookingsWeek",
      (SELECT count(*)::int FROM directory_business b WHERE b.status='published' AND b.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM directory_business_image i WHERE i.business_id=b.id AND i.kind<>'logo')) AS "noPhoto",
      (SELECT count(*)::int FROM directory_business WHERE status='published' AND deleted_at IS NULL
         AND (latitude IS NULL OR longitude IS NULL)) AS "noPin",
      (SELECT count(*)::int FROM auth_user WHERE NOT "emailVerified" AND role='member' AND erased_at IS NULL
         AND approval<>'suspended' AND "createdAt" < now() - make_interval(days => $1)) AS unconfirmed,
      (SELECT count(*)::int FROM promotion_order WHERE status='active' AND ends_at > now()
         AND ends_at <= now() + make_interval(days => $2)) AS ending`,
    [attentionRules.emailDays, attentionRules.promotionDays],
  );
  const row = rows[0];
  if (!row) throw new Error("admin_home_unavailable");
  const { noPhoto, noPin, unconfirmed, ending, ...figures } = row;
  const mode = billingMode();
  return {
    figures: { ...figures, paidMonth: mode && (await readPaidThisMonth(client, mode)) },
    cases,
    reminders: await readReminders(client),
    attention: { noPhoto, noPin, unconfirmed, ending },
  };
}
