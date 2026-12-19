import { type BusinessBadgeId, type BusinessFigures, noBusinessFigures } from "../../lib/badges";
import { publicBusinessWhere } from "../directory/read-service";
import { notOwnRating } from "../partnerships/service";
import { reviewWithProof } from "../reviews/projection";

/**
 * What the badges of a business are counted from (docs/PROIZVOD.md 9b; the rules of the
 * contract, part 4). One statement a badge: `$1` is the moment of counting, `$2` one business
 * or null for every business the public sees. Only what people did is read: no membership, no
 * sponsored place, no verification and no Halal mark is looked at anywhere in this file.
 */
type Query = { query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }> };

// The business (`b`) the public sees and its owner (`u`), narrowed to one when asked.
const business = `directory_business b JOIN auth_user u ON u.id=b.owner_user_id`;
const counted = `${publicBusinessWhere} AND ($2::uuid IS NULL OR b.id=$2)`;
const member = (alias: string) =>
  `${alias}.approval='approved' AND ${alias}."emailVerified" AND ${alias}.role IN ('member','owner')`;

// A request and its first approve or decline; `gone`: the customer took it back unanswered.
const requests = (booking: string, event: string, key: string, asked: string) =>
  `SELECT k.business_id, c.created_at AS asked,
     (SELECT min(d.created_at) FROM ${event} d WHERE d.${key}=k.id AND d.action IN ('approve','decline')) AS answered,
     k.status='cancelled' AS gone
   FROM ${booking} k JOIN ${event} c ON c.${key}=k.id AND ${asked}
   WHERE k.kind='customer' AND ($2::uuid IS NULL OR k.business_id=$2)`;

// The first day of the month of the count on Sarajevo's clock, or of a month before it.
const monthBefore = (months: number) =>
  `(date_trunc('month', $1::timestamptz AT TIME ZONE 'Europe/Sarajevo') - interval '${months} month')::date`;
const monthVisitors = (months: number) =>
  `(jsonb_agg(jsonb_build_object('month',to_char(p.month,'YYYY-MM'),'visitors',p.visitors,
     'place',p.place,'top',p.top)) FILTER (WHERE p.month=${monthBefore(months)}))->0`;

const sql: Record<BusinessBadgeId, string> = {
  // Reviews of the last 12 months by a member who was the business's customer through AhiBizz
  // (a held appointment, a confirmed rental or stay, a used offer or till discount) or whose
  // proof the administration accepted. A guest's review has no author and never counts.
  // shortcut: used offers and till discounts are deleted 90 days after (privacy), so a review
  // resting only on one stops counting then; keep a "confirmed" mark on the review if that hurts.
  top_reviews: `SELECT b.id, sum(r.rating)::integer AS "reviewSum", count(*)::integer AS "reviewCount"
    FROM business_review r JOIN auth_user a ON a.id=r.author_user_id
    JOIN ${business} ON b.id=r.business_id
    WHERE ${counted} AND NOT r.withdrawn AND NOT r.hidden AND r.author_user_id<>b.owner_user_id
      AND ${member("a")} AND r.created_at > $1::timestamptz - interval '12 months'
      AND (EXISTS (SELECT 1 FROM booking_entry e WHERE e.business_id=b.id
             AND e.customer_user_id=r.author_user_id AND e.kind='customer' AND e.status='completed')
        OR EXISTS (SELECT 1 FROM rental_booking k WHERE k.business_id=b.id
             AND k.customer_id=r.author_user_id AND k.kind='customer' AND k.status='confirmed')
        OR EXISTS (SELECT 1 FROM stay_booking k WHERE k.business_id=b.id
             AND k.customer_id=r.author_user_id AND k.kind='customer' AND k.status='confirmed')
        OR EXISTS (SELECT 1 FROM business_offer_redemption d JOIN business_offer o ON o.id=d.offer_id
             WHERE o.business_id=b.id AND d.user_id=r.author_user_id)
        OR EXISTS (SELECT 1 FROM business_counter_discount d WHERE d.business_id=b.id
             AND d.redeemed_by=r.author_user_id)
        OR ${reviewWithProof})
    GROUP BY b.id`,
  // The median from the customer's first message in a business conversation to the first
  // message back, and from a booking, rental or stay request to its first approve or decline,
  // over the last 30 days. Unanswered after 24 hours counts as 24 h and a minute; a younger
  // unanswered one, and a request the customer took back, is not counted yet.
  fast_reply: `WITH inquiry AS (
      SELECT t.business_id, first.at AS asked,
        (SELECT min(m.created_at) FROM message_message m WHERE m.thread_id=t.id
           AND m.sender_user_id<>t.left_user_id AND m.kind<>'booking' AND m.created_at>=first.at) AS answered,
        false AS gone
      FROM message_thread t JOIN LATERAL (SELECT min(m.created_at) AS at FROM message_message m
        WHERE m.thread_id=t.id AND m.sender_user_id=t.left_user_id) first ON first.at IS NOT NULL
      WHERE t.kind='business' AND ($2::uuid IS NULL OR t.business_id=$2)
      UNION ALL ${requests(
        "booking_entry",
        "booking_entry_event",
        "entry_id", // A request the settings confirmed by themselves (0117) is no answer of the owner's.
        "c.action='create' AND c.next_status='requested' AND NOT EXISTS (SELECT 1 FROM booking_entry_event auto WHERE auto.entry_id=k.id AND auto.action='approve' AND auto.created_at=c.created_at)",
      )}
      UNION ALL ${requests("rental_booking", "rental_booking_event", "booking_id", "c.action='request'")}
      UNION ALL ${requests("stay_booking", "stay_booking_event", "booking_id", "c.action='request'")}
    )
    SELECT b.id, count(*)::integer AS inquiries,
      ceil(percentile_cont(0.5) WITHIN GROUP (ORDER BY CASE WHEN i.answered IS NULL THEN 1441
        ELSE extract(epoch FROM i.answered - i.asked) / 60 END))::integer AS "medianMinutes"
    FROM inquiry i JOIN ${business} ON b.id=i.business_id
    WHERE ${counted} AND i.asked > $1::timestamptz - interval '30 days' AND i.asked <= $1
      AND (i.answered IS NOT NULL OR (NOT i.gone AND i.asked < $1::timestamptz - interval '24 hours'))
    GROUP BY b.id`,
  // Partners that recommend it: a confirmed partnership, a rating not hidden, given by a
  // business the public sees. One partner counts once.
  top_partnerships: `SELECT b.id, count(DISTINCT r.rater_business_id)::integer AS partners
    FROM business_partner_rating r JOIN business_partnership p ON p.id=r.partnership_id
    JOIN ${business} ON b.id=r.rated_business_id
    JOIN directory_business rb ON rb.id=r.rater_business_id JOIN auth_user ru ON ru.id=rb.owner_user_id
    WHERE ${counted} AND p.status='confirmed' AND r.recommends AND NOT r.hidden
      AND ${publicBusinessWhere.replace(/\bb\./g, "rb.").replace(/\bu\./g, "ru.")}
      AND ${notOwnRating("rb")} AND $1::timestamptz IS NOT NULL
    GROUP BY b.id`,
  // Customer appointments held since the business (or the administration) last cancelled a
  // confirmed one. A customer's own cancellation and a declined request reset nothing.
  on_time: `SELECT b.id, count(*)::integer AS held
    FROM booking_entry e JOIN ${business} ON b.id=e.business_id
    WHERE ${counted} AND e.kind='customer' AND e.status='completed' AND e.starts_at <= $1
      AND e.starts_at > COALESCE((SELECT max(c.created_at) FROM booking_entry_event c
        JOIN booking_entry x ON x.id=c.entry_id
        WHERE x.business_id=b.id AND x.kind='customer' AND c.action='cancel'
          AND c.previous_status='confirmed' AND c.actor_user_id IS DISTINCT FROM x.customer_user_id),
        '-infinity')
    GROUP BY b.id`,
  // Members who have it saved; its own owner is not one of them.
  loved: `SELECT b.id, count(*)::integer AS saves
    FROM business_favorite f JOIN auth_user s ON s.id=f.user_id
    JOIN ${business} ON b.id=f.business_id
    WHERE ${counted} AND f.saved AND f.user_id<>b.owner_user_id AND ${member("s")} AND $1::timestamptz IS NOT NULL
    GROUP BY b.id`,
  // Members who opened it in the last whole month and in the running one (migration 0115), each
  // once, and its place among the businesses of the same town and main category. Every business
  // is placed before one is picked; a business with no town is in no town's list.
  // shortcut: a town is matched as written (case and outer spaces aside), so "Tuzla" and
  // "Tuzla, BiH" are two towns; match on a list of towns once businesses pick from one.
  most_visited: `WITH tally AS (
      SELECT b.id, lower(btrim(b.city)) AS town, b.category_id, v.month, count(*)::integer AS visitors
      FROM business_visitor_month v JOIN auth_user m ON m.id=v.user_id
      JOIN ${business} ON b.id=v.business_id
      WHERE ${publicBusinessWhere} AND btrim(b.city)<>'' AND v.user_id<>b.owner_user_id
        AND ${member("m")} AND v.month IN (${monthBefore(0)},${monthBefore(1)})
      GROUP BY b.id, v.month
    ), placed AS (
      SELECT t.id, t.month, t.visitors,
        rank() OVER (PARTITION BY t.town,t.category_id,t.month ORDER BY t.visitors DESC)::integer AS place,
        max(t.visitors) OVER (PARTITION BY t.town,t.category_id,t.month) AS top
      FROM tally t
    )
    SELECT p.id, ${monthVisitors(1)} AS visited, ${monthVisitors(0)} AS visiting
    FROM placed p WHERE ($2::uuid IS NULL OR p.id=$2) GROUP BY p.id`,
};

/** The figures by business id; a business with nothing counted is absent (all zero). */
export async function readBusinessFigures(
  database: Query,
  now: Date,
  badges: readonly BusinessBadgeId[],
  businessId: string | null = null,
): Promise<Map<string, BusinessFigures>> {
  const figures = new Map<string, BusinessFigures>();
  for (const badge of badges) {
    const { rows } = await database.query(sql[badge], [now, businessId]);
    for (const { id, ...counts } of rows as ({ id: string } & Partial<BusinessFigures>)[])
      figures.set(id, { ...(figures.get(id) ?? noBusinessFigures), ...counts });
  }
  return figures;
}
