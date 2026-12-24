import type { PoolClient } from "pg";
import { type ActivityGroup, type ActivityRow, activityGroups } from "../lib/activity";
import { businessUuid } from "../lib/business-today";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { getAuthDatabasePool, getAuthService } from "./auth/service";
import { reminderVersionSql } from "./booking/reminder-worker";

const fields = `a.id,a.version,a.kind,a.action,a.subject_id AS "subjectId",a.business_id AS "businessId",
  b.title AS "businessTitle",a.owner_side AS "ownerSide",a.created_at::text AS "happenedAt",
  (a.read_at IS NULL AND COALESCE(m.read_sequence<a.version,true)) AS unread,
  CASE WHEN t.kind='person' THEN CASE WHEN t.left_user_id=$1 THEN t.right_user_id ELSE t.left_user_id END END AS "personId",
  COALESCE(service.service_name,rental.vehicle_name,stay.unit_name,reel.title,offer.title,job_ad.title,partner.title,
    CASE WHEN a.kind='review' AND a.action='review' THEN (SELECT given.rating::text FROM business_review given WHERE given.id=a.subject_id) END) AS "subjectName",
  COALESCE(CASE WHEN a.action='propose' THEN service.proposed_starts_at END,service.starts_at,rental.starts_at)::text AS "startsAt",service.timezone,
  offer.ends_on::text AS "endsOn",suggestion.city,suggestion.category_id AS "categoryId",
  suggested.name AS "categoryName",suggestion.amount,suggestion.calls,
  CASE WHEN t.kind='person' THEN (SELECT left(peer.name,128) FROM auth_user peer
    WHERE peer.id=CASE WHEN t.left_user_id=$1 THEN t.right_user_id ELSE t.left_user_id END) END AS "personName",
  (SELECT left(said.body,120) FROM message_message said WHERE said.thread_id=t.id AND said.sequence=a.version) AS preview`;
const visible = `FROM account_activity a
  LEFT JOIN message_thread t ON a.kind='message' AND t.id=a.subject_id
  LEFT JOIN message_thread_member m ON m.thread_id=t.id AND m.user_id=$1
  LEFT JOIN directory_business b ON b.id=COALESCE(a.business_id,t.business_id)
  LEFT JOIN booking_entry service ON a.kind='service' AND service.id=a.subject_id
  LEFT JOIN rental_booking rental ON a.kind='rental' AND rental.id=a.subject_id
  LEFT JOIN stay_booking stay ON a.kind='stay' AND stay.id=a.subject_id
  LEFT JOIN business_reel reel ON (a.kind='reel' OR (a.kind='admin' AND a.action='reel')) AND reel.id=a.subject_id
  LEFT JOIN business_offer offer ON a.kind='offer' AND offer.id=a.subject_id
  LEFT JOIN job_application applied ON a.kind='job' AND a.action<>'hidden' AND applied.id=a.subject_id
  LEFT JOIN job_ad ON a.kind='job' AND job_ad.id=COALESCE(applied.ad_id,a.subject_id)
  LEFT JOIN business_partnership partnership ON a.kind='partnership' AND partnership.id=a.subject_id
  LEFT JOIN directory_business partner ON partner.id=CASE WHEN partnership.buyer_business_id=a.business_id
    THEN partnership.supplier_business_id ELSE partnership.buyer_business_id END
  LEFT JOIN business_badge award ON a.kind='badge' AND award.id=a.subject_id
  LEFT JOIN account_suggestion suggestion ON a.kind='suggestion' AND suggestion.id=a.subject_id
  LEFT JOIN directory_category suggested ON suggested.id=suggestion.category_id
  LEFT JOIN people_connection friend ON a.kind='connection' AND friend.id=a.subject_id
    AND friend.version=a.version
  WHERE a.recipient_id=$1
    AND (a.kind<>'message' OR a.version>COALESCE(m.cleared_sequence,0))
    AND ((NOT a.owner_side AND a.kind<>'reel') OR (b.owner_user_id=$1 AND b.deleted_at IS NULL))
    AND (a.kind<>'connection' OR (
      friend.id IS NOT NULL AND NOT people_contact_blocked(friend.left_user_id,friend.right_user_id)
    ))
    AND (a.kind<>'job' OR (job_ad.id IS NOT NULL AND (a.action='hidden' OR (
      applied.id IS NOT NULL AND (NOT a.owner_side OR applied.status<>'withdrawn')
      AND NOT people_contact_blocked(applied.user_id,b.owner_user_id)
    ))))
    AND (a.kind<>'partnership' OR (partnership.id IS NOT NULL AND (a.action='hidden' OR (
      partnership.status=CASE a.action WHEN 'request' THEN 'pending' ELSE 'confirmed' END
      AND (a.action<>'request' OR partnership.version=a.version)
      AND NOT people_contact_blocked($1,partner.owner_user_id)
    ))))
    AND (a.kind<>'suggestion' OR (suggestion.id IS NOT NULL
      AND (a.business_id IS NULL OR (b.deleted_at IS NULL AND b.status='published'))))
    AND (a.kind<>'badge' OR (award.id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM business_badge_revocation revoked
      WHERE revoked.business_id=award.business_id AND revoked.badge=award.badge
    )))
    AND (a.kind<>'review' OR a.action<>'review' OR EXISTS (
      SELECT 1 FROM business_review given
      WHERE given.id=a.subject_id AND NOT given.hidden AND NOT given.withdrawn
    ))
    AND (a.kind<>'review' OR a.action<>'reply' OR EXISTS (
      SELECT 1 FROM business_review_reply answer JOIN business_review answered ON answered.id=answer.review_id
      WHERE answer.review_id=a.subject_id AND NOT answered.hidden AND NOT answered.withdrawn
    ))
    AND (a.action<>'reminder' OR (service.status='confirmed' AND a.version=${reminderVersionSql("service")}))
    AND (a.kind<>'message' OR (
      m.user_id IS NOT NULL AND NOT m.blocked AND NOT people_contact_blocked(t.left_user_id,t.right_user_id)
      AND (t.kind='person' OR (
        b.deleted_at IS NULL AND b.owner_user_id=t.right_user_id AND b.status='published'
       
        AND NOT EXISTS (SELECT 1 FROM message_thread_member other WHERE other.thread_id=t.id AND other.blocked)
      ))
    ))`;
/** The bell list of one account ($1), unordered: read by the integration suites against real tables. */
export const activityListSql = `SELECT ${fields} ${visible}`;
const pageSize = 24;

function context() {
  const auth = getAuthService();
  const pool = getAuthDatabasePool();
  if (!auth || !pool) throw new AccountAccessError(503, "ACTIVITY_UNAVAILABLE");
  return { access: createAccountAccess(auth), pool };
}

/**
 * One page of an account's bell list, newest first. `group` narrows the list only; `unread`
 * stays the count over everything.
 */
export async function activityPage(
  client: Pick<PoolClient, "query">,
  accountId: string,
  page: number,
  group?: ActivityGroup,
) {
  const result = await client.query<ActivityRow>(
    `SELECT ${fields} ${visible} AND ($4::text[] IS NULL OR a.kind=ANY($4)) ORDER BY a.created_at DESC,a.id DESC LIMIT $2 OFFSET $3`,
    [accountId, pageSize + 1, (page - 1) * pageSize, group ? [...activityGroups[group]] : null],
  );
  const unread = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM (
       SELECT 1 ${visible} AND a.read_at IS NULL AND COALESCE(m.read_sequence<a.version,true) LIMIT 100
     ) unread`,
    [accountId],
  );
  return {
    items: result.rows.slice(0, pageSize),
    hasMore: result.rows.length > pageSize,
    unread: unread.rows[0]?.count ?? 0,
  };
}

export async function readActivity(
  headers: Headers,
  page: number,
  selectedId?: string,
  group?: ActivityGroup,
) {
  const { access, pool } = context();
  const session = await access.session(headers);
  return accountTransaction(pool, async (client) => {
    const actor = await access.authority(client, session, false, "read");
    const { items, hasMore, unread } = await activityPage(client, actor.id, page, group);
    if (businessUuid(selectedId) && !items.some((row) => row.id === selectedId)) {
      const chosen = await client.query<ActivityRow>(`SELECT ${fields} ${visible} AND a.id=$2`, [
        actor.id,
        selectedId,
      ]);
      if (chosen.rows[0]) items.unshift(chosen.rows[0]);
    }
    return { accountId: actor.id, items, hasMore, unread };
  });
}

export async function markActivityRead(
  headers: Headers,
  expectedAccountId: string,
  selection?: { id: string; version: number },
) {
  const { access, pool } = context();
  const bound = new Headers(headers);
  bound.set("X-AhiBizz-Account-ID", expectedAccountId);
  const session = await access.session(bound);
  return accountTransaction(pool, async (client) => {
    const actor = await access.authority(client, session, false, "read");
    if (!selection) {
      await client.query(
        "UPDATE account_activity SET read_at=clock_timestamp() WHERE recipient_id=$1 AND read_at IS NULL",
        [actor.id],
      );
      return null;
    }
    if (!businessUuid(selection.id) || !Number.isSafeInteger(selection.version)) return null;
    const row = (
      await client.query<ActivityRow>(`SELECT ${fields} ${visible} AND a.id=$2`, [
        actor.id,
        selection.id,
      ])
    ).rows[0];
    if (!row) return null;
    await client.query(
      "UPDATE account_activity SET read_at=clock_timestamp() WHERE recipient_id=$1 AND id=$2 AND version=$3 AND read_at IS NULL",
      [actor.id, selection.id, selection.version],
    );
    return row;
  });
}
