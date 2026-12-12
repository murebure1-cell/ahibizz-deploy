import type { Pool, PoolClient } from "pg";
import { type ExportPart, exportParts } from "../lib/account-export";
import { exportAppNewsSeen } from "./app-news";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import type { AuthService } from "./auth/service";
import { exportSavedLists } from "./saved-lists";

type Query = Pick<PoolClient, "query">;
const limit = 20000;

const readers: Record<ExportPart, (client: Query, user: string) => Promise<unknown>> = {
  async profile(client, user) {
    const profile = (
      await client.query(
        `SELECT u.name,u.email,u."createdAt" AS "accountCreatedAt",u.member_number AS "memberNumber",
          p.city,p.country_code AS "countryCode",p.bio,p.skills,p.work_status AS "workStatus",
          p.birth_date::text AS "birthDate",p.is_public AS "publicProfile",
          ap.locale,ap.appearance,ap.show_city AS "showCity",ap.show_friend_count AS "showFriendCount",
          ap.push_messages AS "pushMessages",ap.push_bookings AS "pushBookings",ap.push_reels AS "pushReels",
          ap.push_connections AS "pushConnections",
          ap.sisters_benefits AS "sistersBenefits",ap.message_policy AS "messagePolicy",
          ap.email_messages AS "emailMessages",ap.email_reviews AS "emailReviews"
         FROM auth_user u LEFT JOIN personal_profile p ON p.user_id=u.id
         LEFT JOIN auth_account_preferences ap ON ap.user_id=u.id WHERE u.id=$1`,
        [user],
      )
    ).rows[0];
    // The people this account let write to it; requests others sent it and it has not answered
    // are not its own data, the requests it sent itself are.
    const allowed = (
      await client.query(
        `SELECT u.name,p.updated_at AS "since"
         FROM message_permission p JOIN auth_user u ON u.id=p.sender_id
         WHERE p.owner_id=$1 AND p.status='allowed' ORDER BY p.updated_at,p.sender_id LIMIT ${limit}`,
        [user],
      )
    ).rows;
    const asked = (
      await client.query(
        `SELECT u.name,p.requested_at AS "since"
         FROM message_permission p JOIN auth_user u ON u.id=p.owner_id
         WHERE p.sender_id=$1 AND p.status='requested' ORDER BY p.requested_at,p.owner_id LIMIT ${limit}`,
        [user],
      )
    ).rows;
    // What the import of pre-registrations noted about this account (migration 0068): that it
    // came from one, when, which businesses came with it and whether the e-mail about it went
    // out. Nothing else of the earlier form was kept. Null for every other account.
    const imported = (
      await client.query(
        `SELECT a.imported_at AS "importedAt",a.account_created AS "accountMadeByImport",
          a.notify AS "noticeAllowed",CASE WHEN a.notice_attempt_at IS NOT NULL THEN a.notice_sent_at END AS "noticeSentAt",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('sourceId',r.source_id,
                      'importedAt',r.imported_at,'business',b.title) ORDER BY r.imported_at,r.source_id)
                    FROM preregistration_record r JOIN directory_business b ON b.id=r.business_id
                    WHERE r.user_id=a.user_id),'[]'::jsonb) AS records
         FROM preregistration_account a WHERE a.user_id=$1`,
        [user],
      )
    ).rows[0];
    // The devices this account signed in from, for "Prijava s novog uređaja" (migration 0077):
    // only when, since the key is a hash that names nothing by itself.
    const devices = (
      await client.query(
        `SELECT first_seen AS "firstSeen",last_seen AS "lastSeen" FROM account_known_device
         WHERE user_id=$1 ORDER BY first_seen LIMIT ${limit}`,
        [user],
      )
    ).rows;
    return {
      ...profile,
      allowedToWrite: allowed,
      requestsToWrite: asked,
      preregistration: imported ?? null,
      knownDevices: devices,
      // The last announcement of "Novosti u aplikaciji" this account closed (migration 0097).
      lastAnnouncementClosed: await exportAppNewsSeen(client, user),
    };
  },
  async businesses(client, user) {
    return (
      await client.query(
        // Her own statements "Vodi sestra" and "Usluga samo za žene" (not verifications) and the
        // people she entered as staff are hers to take along.
        `SELECT b.id,b.title,b.description,b.contact_email AS "contactEmail",b.contact_phone AS "contactPhone",
          b.website_url AS "website",b.address_line AS "address",b.city,b.country_code AS "countryCode",b.status,
          b.created_at AS "createdAt",b.published_at AS "publishedAt",b.sister_led AS "sisterLed",
          b.women_only_service AS "womenOnlyService",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('name',s.name,'title',s.title,'woman',s.woman)
                      ORDER BY s.position,s.created_at,s.id)
                    FROM booking_staff s WHERE s.business_id=b.id),'[]'::jsonb) AS staff,
          -- The house rules and the rule of cancelling she stated for her guests (migration 0095).
          (SELECT jsonb_build_object('cancelDays',r.cancel_days,'cancelNote',r.cancel_note,
                    'checkInFrom',r.check_in_from,'checkOutUntil',r.check_out_until,'smoking',r.smoking,
                    'pets',r.pets,'gatherings',r.gatherings,'quietFrom',r.quiet_from,
                    'quietUntil',r.quiet_until,'extraRules',r.extra_rules)
             FROM stay_rules r WHERE r.business_id=b.id) AS "stayRules"
         FROM directory_business b WHERE b.owner_user_id=$1 ORDER BY b.created_at LIMIT ${limit}`,
        [user],
      )
    ).rows;
  },
  async messages(client, user) {
    return (
      await client.query(
        // A picture in a message (migration 0096) is listed by where the signed-in participant
        // reads it and by its size; the bytes themselves are not copied into the export.
        `SELECT m.thread_id AS "conversation",m.sender_user_id=$1 AS "sentByMe",m.body,m.created_at AS "at",
           CASE WHEN picture.id IS NULL THEN NULL ELSE jsonb_build_object(
             'path','/api/messaging/threads/'||m.thread_id||'/images/'||picture.id,
             'width',picture.width,'height',picture.height) END AS "photo"
         FROM message_message m JOIN message_thread_member member ON member.thread_id=m.thread_id AND member.user_id=$1
         LEFT JOIN message_image picture ON picture.message_id=m.id
         ORDER BY m.thread_id,m.sequence LIMIT ${limit}`,
        [user],
      )
    ).rows;
  },
  async bookings(client, user) {
    const [services, rentals, stays] = await Promise.all([
      client.query(
        `SELECT business_title AS "business",service_name AS "service",starts_at AS "startsAt",ends_at AS "endsAt",
          status,price_minor AS "priceMinor",currency,staff_name AS "staff",women_only AS "womenOnly",
          created_at AS "createdAt"
         FROM booking_entry WHERE customer_user_id=$1 ORDER BY starts_at LIMIT ${limit}`,
        [user],
      ),
      client.query(
        `SELECT business_title AS "business",vehicle_name AS "vehicle",starts_at AS "startsAt",ends_at AS "endsAt",
          status,total_minor AS "totalMinor"
         FROM rental_booking WHERE customer_id=$1 AND kind='customer' ORDER BY starts_at LIMIT ${limit}`,
        [user],
      ),
      client.query(
        `SELECT business_title AS "business",unit_name AS "unit",check_in::text AS "checkIn",check_out::text AS "checkOut",
          status,total_minor AS "totalMinor",adults,children,
          cancel_days AS "cancelRuleDays",cancel_note AS "cancelRuleNote"
         FROM stay_booking WHERE customer_id=$1 AND kind='customer' ORDER BY check_in LIMIT ${limit}`,
        [user],
      ),
    ]);
    return { services: services.rows, rentals: rentals.rows, stays: stays.rows };
  },
  async reviews(client, user) {
    return (
      await client.query(
        `SELECT b.title AS "business",r.rating,r.body,r.withdrawn,r.created_at AS "createdAt",r.updated_at AS "updatedAt"
         FROM business_review r JOIN directory_business b ON b.id=r.business_id
         WHERE r.author_user_id=$1 ORDER BY r.created_at LIMIT ${limit}`,
        [user],
      )
    ).rows;
  },
  // The saved businesses and the account's own lists of them (migration 0092).
  saved: (client, user) => exportSavedLists(client, user, limit),
  async reels(client, user) {
    return (
      await client.query(
        `SELECT title,caption,status,created_at AS "createdAt",published_at AS "publishedAt"
         FROM business_reel WHERE submitted_by=$1 ORDER BY created_at LIMIT ${limit}`,
        [user],
      )
    ).rows;
  },
};

/** "dijelovi=profil,poruke" into known parts, each once, at least one. */
export function readExportParts(value: string | null): ExportPart[] {
  const names = value?.split(",") ?? [];
  const parts = names.map((name) => exportParts.find((part) => part.query === name)?.id);
  if (names.length === 0 || parts.some((part) => !part) || new Set(parts).size !== parts.length)
    throw new AccountAccessError(400, "INVALID_EXPORT_PARTS");
  return parts as ExportPart[];
}

export function createAccountExportService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  return {
    async export(headers: Headers, parts: ExportPart[]) {
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, current, false, "read");
        const result: Record<string, unknown> = {
          about: "AhiBizz — podaci tvog naloga",
          exportedAt: new Date().toISOString(),
        };
        for (const part of parts) result[part] = await readers[part](client, actor.id);
        return result;
      });
    },
  };
}
