import type { PoolClient } from "pg";
import {
  type AccountOverviewFacts,
  type OverviewBusiness,
  overviewBusinessLimit,
} from "../lib/account-overview";
import { type CompletenessFacts, missingBusinessParts } from "../lib/business-completeness";
import { isPackageId, packageBusinessLimit } from "../lib/packages";
import { readAccountHome } from "./account-home";
import { billingConfiguration, billingOffered, creditsOffered } from "./billing/config";
import { accountLapsed } from "./billing/free-term";
import { readNextAppointment } from "./customer-next-appointment";
import { activePromotionSql } from "./promotions/read";
import { reviewVisibility } from "./reviews/projection";
import { businessViews30, profileViews30 } from "./views";

/**
 * The caller has verified and locked this signed-in actor in the same transaction. `home` adds
 * what "Pregled" on a computer shows (account-home.ts).
 */
export async function readOwnerOverview(
  client: PoolClient,
  accountId: string,
  home = false,
): Promise<AccountOverviewFacts> {
  // With billing off the overview is as it always was: neither the lapse nor the way to "Moj
  // paket" is read or sent, and a free term is shown only for a pre-registered person (migration
  // 0078), never for one that billing started.
  const billing = billingConfiguration();
  const result = await client.query<
    Omit<
      AccountOverviewFacts,
      | "package"
      | "businessLimit"
      | "businessList"
      | "nextAppointment"
      | "freeUntil"
      | "memberNumber"
      | "founder"
      | "administration"
    > & {
      role: string;
      founder: boolean;
      held: string;
      freeUntil: string | null;
      memberNumber: number | null;
    }
  >(
    `SELECT u.id AS "accountId", to_char(u."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "joinedAt",
       u.member_number AS "memberNumber", u.role, u.founder, COALESCE((SELECT package FROM account_package p WHERE p.user_id=u.id),'basic') AS held,
       (SELECT to_char(f.free_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          FROM account_free_period f WHERE f.user_id=u.id AND f.free_until>now()
            ${billing ? "" : "AND f.source='preregistration'"}) AS "freeUntil",
       stats.businesses, stats."promotedBusinesses",
       ${profileViews30("u.id")} AS "profileViews",
       ${businessViews30("u.id")} AS "businessViews",
       (SELECT count(*)::integer FROM people_connection c
          WHERE c.status='accepted' AND u.id IN (c.left_user_id,c.right_user_id)) AS friends,
       (SELECT count(*)::integer FROM business_review r
          WHERE r.author_user_id=u.id AND NOT r.withdrawn) AS "reviewsWritten",
       (SELECT count(*)::integer FROM booking_entry e JOIN directory_business b ON b.id=e.business_id
          WHERE b.owner_user_id=u.id AND b.deleted_at IS NULL AND e.kind='customer' AND e.status='requested')
       + (SELECT count(*)::integer FROM rental_booking e JOIN directory_business b ON b.id=e.business_id
          WHERE b.owner_user_id=u.id AND b.deleted_at IS NULL AND e.kind='customer' AND e.status='requested')
       + (SELECT count(*)::integer FROM stay_booking e JOIN directory_business b ON b.id=e.business_id
          WHERE b.owner_user_id=u.id AND b.deleted_at IS NULL AND e.kind='customer' AND e.status='requested')
         AS "pendingRequests",
       (SELECT json_build_object('count',count(*)::integer,'sum',COALESCE(sum(r.rating),0)::integer)
          FROM business_review r JOIN directory_business b ON b.id=r.business_id
          LEFT JOIN auth_user a ON a.id=r.author_user_id
         WHERE b.owner_user_id=u.id AND b.deleted_at IS NULL AND b.status='published'
           AND ${reviewVisibility}) AS "businessRating",
       (SELECT count(*)::integer FROM message_thread t
          JOIN message_thread_member own ON own.thread_id=t.id AND own.user_id=u.id
          LEFT JOIN directory_business mb ON mb.id=t.business_id
         WHERE u.id IN (t.left_user_id,t.right_user_id)
           AND (t.kind='person' OR mb.owner_user_id=t.right_user_id)
           AND t.latest_sequence>own.read_sequence
           AND EXISTS (SELECT 1 FROM message_message m WHERE m.thread_id=t.id
             AND m.sequence>own.read_sequence AND m.sender_user_id<>u.id)) AS "unreadThreads"
       FROM auth_user u
       CROSS JOIN LATERAL (
         SELECT count(*)::integer AS businesses,
           (count(*) FILTER (WHERE b.status='published' AND (${activePromotionSql("b", "home")} OR ${activePromotionSql("b", "nearby")} OR ${activePromotionSql("b", "category")} OR ${activePromotionSql("b", "banner")})))::integer AS "promotedBusinesses"
         FROM directory_business b WHERE b.owner_user_id=u.id AND b.deleted_at IS NULL AND b.status<>'archived'
       ) stats WHERE u.id=$1`,
    [accountId],
  );
  if (!result.rows[0]) throw new Error("Account overview unavailable");
  const { role, founder, held, freeUntil, memberNumber, ...facts } = result.rows[0];
  const list = await client.query<
    Pick<OverviewBusiness, "id" | "title" | "status"> &
      Omit<CompletenessFacts, "latitude" | "longitude"> & {
        latitude: number | null;
        longitude: number | null;
      }
  >(
    `SELECT b.id, b.title, b.status, b.address_line AS "addressLine", b.city, b.latitude,
            b.longitude, b.contact_phone AS "contactPhone", b.description,
            b.subcategory_id AS "subcategoryId",
            EXISTS (SELECT 1 FROM directory_category k WHERE k.parent_id=b.category_id)
              AS "categoryHasSubcategories",
            EXISTS (SELECT 1 FROM directory_business_image i
                     WHERE i.business_id=b.id AND i.kind='logo') AS "hasLogo",
            EXISTS (SELECT 1 FROM directory_business_image i
                     WHERE i.business_id=b.id AND i.kind='cover') AS "hasCover",
            EXISTS (SELECT 1 FROM directory_business_details d
                     WHERE d.business_id=b.id AND jsonb_typeof(d.hours)='array') AS "hasHours"
       FROM directory_business b
      WHERE b.owner_user_id=$1 AND b.deleted_at IS NULL AND b.status<>'archived'
      ORDER BY (b.status='published') DESC, b.updated_at DESC, b.id LIMIT $2`,
    [accountId, overviewBusinessLimit],
  );
  const limited = role === "member" && !founder && isPackageId(held) ? held : null;
  const sponsored = role === "member" && creditsOffered() && billing !== null;
  const credits = !sponsored
    ? undefined
    : founder
      ? ("unlimited" as const)
      : (
          await client.query<{ balance: number }>(
            "SELECT COALESCE(sum(delta),0)::integer AS balance FROM credit_ledger WHERE user_id=$1 AND mode=$2",
            [accountId, billing.mode],
          )
        ).rows[0]?.balance;
  const lapsed =
    billing !== null && limited === "basic" && (await accountLapsed(client, accountId, billing));
  return {
    ...facts,
    // Which profile the app draws. The administration holds no package; nobody is Enterprise.
    founder,
    administration: role === "owner" && !founder,
    ...(memberNumber ? { memberNumber } : {}),
    // The free term belongs to Basic; an account moved to a larger package shows none.
    ...(limited === "basic" && freeUntil ? { freeUntil } : {}),
    ...(limited && billingOffered() ? { billing: true as const } : {}),
    ...(sponsored ? { sponsored: true as const } : {}),
    ...(credits !== undefined ? { credits } : {}),
    ...(lapsed ? { membershipLapsed: true as const } : {}),
    businessList: list.rows.map(({ id, title, status, ...parts }) => {
      // The reminder is for a business people already see; a draft has its own steps.
      const gaps = status === "published" ? missingBusinessParts(parts).length : 0;
      return gaps > 0 ? { id, title, status, gaps } : { id, title, status };
    }),
    // The founder shows Business (his wish, 2026-11-26) and keeps no business limit.
    package: founder ? "business" : limited,
    businessLimit: limited ? packageBusinessLimit(limited) : null,
    nextAppointment: await readNextAppointment(client, accountId),
    ...(home
      ? {
          home: await readAccountHome(client, accountId, {
            hasBusiness: facts.businesses > 0,
            // "Statistika" gives Basic the views alone.
            contacts: limited !== "basic",
          }),
        }
      : {}),
  };
}
