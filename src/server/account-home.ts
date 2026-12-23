import type { PoolClient } from "pg";
import type { AccountHome, AccountHomeBusiness, AccountWaiting } from "../lib/account-home";
import { overviewBusinessLimit } from "../lib/account-overview";
import { businessInquiryPath, ownerCalendarPath } from "../lib/business-today";
import { messageLink } from "../lib/messaging";
import type { NextAppointment } from "../lib/next-appointment";
import { reviewVisibility } from "./reviews/projection";

/** The newest of each kind; the rest are on the pages the rows lead to. */
const requestLimit = 5;
const reviewLimit = 3;
/** After this many days a review without an answer is no longer new. */
const newReviewDays = 30;

const mine = "b.owner_user_id=$1 AND b.deleted_at IS NULL AND b.status<>'archived'";
const monday = "date_trunc('week', now() AT TIME ZONE 'Europe/Sarajevo')";
const utc = (moment: string) =>
  `to_char(${moment} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** The newest conversation with something unread, by the rules of the overview's `unreadThreads`. */
async function newestUnread(client: PoolClient, accountId: string): Promise<AccountWaiting[]> {
  const { rows } = await client.query<{
    threadId: string;
    kind: "person" | "business";
    owned: boolean;
    targetId: string;
    name: string;
    text: string;
    content: "text" | "image" | "booking";
    at: string;
  }>(
    // The name is the inbox's (messaging/service.ts): a customer never reads who owns a business.
    `SELECT t.id AS "threadId", t.kind, (t.kind='business' AND t.right_user_id=$1) AS owned,
       CASE WHEN t.kind='business' THEN t.business_id::text ELSE peer.id END AS "targetId",
       CASE WHEN t.kind='person' THEN peer.name WHEN t.left_user_id=$1 THEN b.title
            ELSE b.title||' · '||left(peer.name,128) END AS name,
       left(last.body,200) AS text, ${utc("last.created_at")} AS at,
       CASE WHEN last.kind='image' AND last.body='' THEN 'image'
            WHEN last.kind='booking' AND last.body<>'[Poruka obrisana]' THEN 'booking'
            ELSE 'text' END AS content
     FROM message_thread t
     JOIN message_thread_member own ON own.thread_id=t.id AND own.user_id=$1
     JOIN auth_user peer
       ON peer.id=CASE WHEN t.left_user_id=$1 THEN t.right_user_id ELSE t.left_user_id END
     LEFT JOIN directory_business b ON b.id=t.business_id
     CROSS JOIN LATERAL (SELECT m.body, m.kind, m.created_at FROM message_message m
        WHERE m.thread_id=t.id AND m.sequence>own.read_sequence AND m.sender_user_id<>$1
        ORDER BY m.sequence DESC LIMIT 1) last
     WHERE $1 IN (t.left_user_id,t.right_user_id) AND t.latest_sequence>own.read_sequence
       AND (t.kind='person' OR b.owner_user_id=t.right_user_id)
     ORDER BY t.updated_at DESC, t.id LIMIT 1`,
    [accountId],
  );
  return rows.map(({ threadId, kind, owned, targetId, ...message }) => ({
    kind: "message",
    ...message,
    href: owned ? businessInquiryPath(threadId) : messageLink({ kind, targetId }),
  }));
}

/** Requests whose time is still ahead and that wait for the owner, not for the customer. */
async function requests(client: PoolClient, accountId: string) {
  const { rows } = await client.query<
    NextAppointment & {
      businessId: string;
      day: string | null;
      people: number | null;
      at: string;
      total: number;
    }
  >(
    `SELECT id, kind, 'requested' AS status, name, "businessId", "businessTitle", "startsAt", "endsAt",
       timezone, day, people, ${utc("made")} AS at, (count(*) OVER ())::integer AS total
     FROM (
       SELECT e.id, 'service' AS kind, e.service_name AS name, b.id AS "businessId",
         b.title AS "businessTitle", ${utc("e.starts_at")} AS "startsAt", ${utc("e.ends_at")} AS "endsAt",
         e.timezone, to_char(e.starts_at AT TIME ZONE e.timezone,'YYYY-MM-DD') AS day,
         NULL::integer AS people, e.created_at AS made
       FROM booking_entry e JOIN directory_business b ON b.id=e.business_id
       WHERE ${mine} AND e.kind='customer' AND e.status='requested' AND e.starts_at>now()
         AND e.proposed_starts_at IS NULL
       UNION ALL
       SELECT r.id, 'rental', r.vehicle_name, b.id, b.title, ${utc("r.starts_at")}, ${utc("r.ends_at")},
         r.timezone, NULL, NULL, made.created_at
       FROM rental_booking r JOIN directory_business b ON b.id=r.business_id
       JOIN rental_booking_event made ON made.booking_id=r.id AND made.version=1
       WHERE ${mine} AND r.kind='customer' AND r.status='requested' AND r.starts_at>now()
       UNION ALL
       SELECT s.id, 'stay', s.unit_name, b.id, b.title, to_char(s.check_in,'YYYY-MM-DD'),
         to_char(s.check_out,'YYYY-MM-DD'), s.timezone, NULL, s.adults+s.children, made.created_at
       FROM stay_booking s JOIN directory_business b ON b.id=s.business_id
       JOIN stay_booking_event made ON made.booking_id=s.id AND made.version=1
       WHERE ${mine} AND s.kind='customer' AND s.status='requested'
         AND s.check_in>=(now() AT TIME ZONE s.timezone)::date
     ) waiting ORDER BY made DESC, id LIMIT ${requestLimit}`,
    [accountId],
  );
  return {
    total: rows[0]?.total ?? 0,
    waiting: rows.map(
      ({ businessId, day, people, at, total: _total, ...request }): AccountWaiting => ({
        kind: "request",
        at,
        href: ownerCalendarPath({ businessId, kind: request.kind, ...(day ? { day } : {}) }),
        people,
        request,
      }),
    ),
  };
}

async function newReviews(client: PoolClient, accountId: string): Promise<AccountWaiting[]> {
  const { rows } = await client.query<{
    businessId: string;
    business: string;
    rating: number;
    at: string;
  }>(
    `SELECT b.id AS "businessId", b.title AS business, r.rating, ${utc("r.created_at")} AS at
     FROM directory_business b JOIN business_review r ON r.business_id=b.id
     LEFT JOIN auth_user a ON a.id=r.author_user_id
     WHERE ${mine} AND b.status='published' AND ${reviewVisibility}
       AND r.created_at>now()-interval '${newReviewDays} days'
       AND NOT EXISTS (SELECT 1 FROM business_review_reply answer WHERE answer.review_id=r.id)
     ORDER BY r.created_at DESC, r.id LIMIT ${reviewLimit}`,
    [accountId],
  );
  return rows.map(({ businessId, ...review }) => ({
    kind: "review",
    ...review,
    href: `/djelatnosti/${businessId}#recenzije`,
  }));
}

/** What the businesses got this week; new bookings are those that wait, stand or are done. */
async function thisWeek(client: PoolClient, accountId: string, contacts: boolean) {
  // Who books cannot book the past, so `starts_at` since Monday only narrows the read.
  const { rows } = await client.query<NonNullable<AccountHome["week"]>>(
    `SELECT
       (SELECT COALESCE(sum(v.views),0)::integer FROM business_view_day v
          JOIN directory_business b ON b.id=v.business_id
         WHERE ${mine} AND v.day>=${monday}::date) AS views,
       CASE WHEN $2 THEN (SELECT COALESCE(sum(t.touches),0)::integer FROM business_touch_day t
          JOIN directory_business b ON b.id=t.business_id
         WHERE ${mine} AND t.day>=${monday}::date AND t.kind IN ('call','message')) END AS contacts,
       (SELECT count(*)::integer FROM booking_entry e JOIN directory_business b ON b.id=e.business_id
         WHERE ${mine} AND e.kind='customer' AND e.status IN ('requested','confirmed','completed')
           AND e.starts_at>=${monday} AT TIME ZONE 'Europe/Sarajevo'
           AND e.created_at>=${monday} AT TIME ZONE 'Europe/Sarajevo')
       + (SELECT count(*)::integer FROM rental_booking r JOIN directory_business b ON b.id=r.business_id
            JOIN rental_booking_event made ON made.booking_id=r.id AND made.version=1
           WHERE ${mine} AND r.kind='customer' AND r.status IN ('requested','confirmed')
             AND made.created_at>=${monday} AT TIME ZONE 'Europe/Sarajevo')
       + (SELECT count(*)::integer FROM stay_booking s JOIN directory_business b ON b.id=s.business_id
            JOIN stay_booking_event made ON made.booking_id=s.id AND made.version=1
           WHERE ${mine} AND s.kind='customer' AND s.status IN ('requested','confirmed')
             AND made.created_at>=${monday} AT TIME ZONE 'Europe/Sarajevo') AS bookings`,
    [accountId, contacts],
  );
  return rows[0] ?? null;
}

/**
 * The part of the overview only "Pregled" on a computer reads. The caller has verified this
 * signed-in actor in the same transaction and says whether she has a business and whether her
 * membership counts calls and messages.
 */
export async function readAccountHome(
  client: PoolClient,
  accountId: string,
  { hasBusiness, contacts }: { hasBusiness: boolean; contacts: boolean },
): Promise<AccountHome> {
  const messages = await newestUnread(client, accountId);
  if (!hasBusiness) return { week: null, waiting: messages, requests: 0, businesses: [] };
  const asked = await requests(client, accountId);
  const reviews = await newReviews(client, accountId);
  const businesses = await client.query<AccountHomeBusiness>(
    `SELECT b.id, b.title, b.status, c.name AS category, b.suspended_at IS NOT NULL AS suspended,
       (b.status='published' AND (b.editorial_revision IS NOT NULL OR EXISTS (SELECT 1
          FROM directory_business_image_proposal p WHERE p.business_id=b.id))) AS changes
     FROM directory_business b JOIN directory_category c ON c.id=b.category_id
     WHERE ${mine}
     ORDER BY (b.status='published') DESC, b.updated_at DESC, b.id LIMIT ${overviewBusinessLimit}`,
    [accountId],
  );
  return {
    week: await thisWeek(client, accountId, contacts),
    waiting: [...messages, ...asked.waiting, ...reviews].sort(
      (a, b) => Date.parse(b.at) - Date.parse(a.at),
    ),
    requests: asked.total,
    businesses: businesses.rows,
  };
}
