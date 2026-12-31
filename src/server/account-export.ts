import type { Pool, PoolClient } from "pg";
import { type ExportPart, exportParts } from "../lib/account-export";
import { readMemberAids } from "./admin/aid";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { countAttempt } from "./auth/attempt-limit";
import type { AuthService } from "./auth/service";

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
          ap.push_connections AS "pushConnections",ap.push_offers AS "pushOffers",
          ap.sisters_benefits AS "sistersBenefits",ap.message_policy AS "messagePolicy",
          ap.email_messages AS "emailMessages",ap.email_reviews AS "emailReviews",
          ap.push_news AS "pushNews",ap.push_account AS "pushAccount",ap.push_services AS "pushServices",
          ap.push_saved AS "pushSaved",ap.push_week AS "pushWeek",ap.show_reviews AS "showReviews",
          ap.show_reels AS "showReels",ap.show_badges AS "showBadges",
          (SELECT COALESCE(jsonb_agg(jsonb_build_object('requestedAt',r.created_at,'closedAt',r.resolved_at)
                     ORDER BY r.created_at),'[]'::jsonb)
             FROM support_request r WHERE r.actor_id=u.id AND r.subject='verification') AS "verificationRequests",
          ap.address_as AS "addressAs",ap.seeking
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
    // Poslovi (migration 0112): her job profile, the ads she applied to and the ones she saved.
    const jobProfile = (
      await client.query(
        `SELECT p.visible,p.headline,p.city,p.experience,p.availability,p.about,p.updated_at AS "updatedAt"
         FROM job_profile p WHERE p.user_id=$1`,
        [user],
      )
    ).rows[0];
    const jobApplications = (
      await client.query(
        `SELECT b.title AS "business",a.title AS "ad",ja.status,ja.created_at AS "appliedAt"
         FROM job_application ja JOIN job_ad a ON a.id=ja.ad_id
         JOIN directory_business b ON b.id=a.business_id
         WHERE ja.user_id=$1 ORDER BY ja.created_at LIMIT ${limit}`,
        [user],
      )
    ).rows;
    const savedJobAds = (
      await client.query(
        `SELECT b.title AS "business",a.title AS "ad",s.created_at AS "savedAt"
         FROM job_ad_saved s JOIN job_ad a ON a.id=s.ad_id
         JOIN directory_business b ON b.id=a.business_id
         WHERE s.user_id=$1 ORDER BY s.created_at LIMIT ${limit}`,
        [user],
      )
    ).rows;
    // "Najposjećenija" (migration 0115): the businesses she opened, by month; kept two months.
    const visitedBusinesses = (
      await client.query(
        `SELECT b.title AS "business",to_char(v.month,'YYYY-MM') AS "month"
         FROM business_visitor_month v JOIN directory_business b ON b.id=v.business_id
         WHERE v.user_id=$1 ORDER BY v.month,b.title LIMIT ${limit}`,
        [user],
      )
    ).rows;
    // Reels (migration 0122): the Reels she saved and the comments she wrote. Both go when the
    // Reel stops being published, so only those of live Reels are here.
    const savedReels = (
      await client.query(
        `SELECT b.title AS "business",r.title AS "reel",s.created_at AS "savedAt"
         FROM business_reel_saved s JOIN business_reel r ON r.id=s.reel_id
         JOIN directory_business b ON b.id=r.business_id
         WHERE s.user_id=$1 ORDER BY s.created_at LIMIT ${limit}`,
        [user],
      )
    ).rows;
    const reelComments = (
      await client.query(
        `SELECT b.title AS "business",r.title AS "reel",c.body AS "text",c.created_at AS "createdAt"
         FROM business_reel_comment c JOIN business_reel r ON r.id=c.reel_id
         JOIN directory_business b ON b.id=r.business_id
         WHERE c.author_user_id=$1 ORDER BY c.created_at LIMIT ${limit}`,
        [user],
      )
    ).rows;
    return {
      ...profile,
      associationAid: (await readMemberAids(client, user)).map(({ payments, ...aid }) => ({
        ...aid,
        payments: payments.map(({ amountMinor, paidOn }) => ({ amountMinor, paidOn })),
      })),
      jobProfile: jobProfile ?? null,
      jobApplications,
      savedJobAds,
      savedReels,
      reelComments,
      visitedBusinesses,
      allowedToWrite: allowed,
      requestsToWrite: asked,
      preregistration: imported ?? null,
      knownDevices: devices,
    };
  },
  async businesses(client, user) {
    return (
      await client.query(
        // Her own statements "Vlasnica je sestra" and "Usluga samo za žene" (not verifications) and the
        // people she entered as staff are hers to take along.
        `SELECT b.id,b.title,b.description,b.contact_email AS "contactEmail",b.contact_phone AS "contactPhone",
          b.website_url AS "website",b.address_line AS "address",b.city,b.country_code AS "countryCode",b.status,
          b.created_at AS "createdAt",b.published_at AS "publishedAt",b.sister_led AS "sisterLed",
          b.women_only_service AS "womenOnlyService",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('name',s.name,'title',s.title,'woman',s.woman)
                      ORDER BY s.position,s.created_at,s.id)
                    FROM booking_staff s WHERE s.business_id=b.id),'[]'::jsonb) AS staff,
          COALESCE((SELECT jsonb_agg(jsonb_build_object('title',j.title,'description',j.description,
                      'salary',j.salary,'publishedAt',j.published_at,'closedAt',j.closed_at)
                      ORDER BY j.published_at,j.id)
                    FROM job_ad j WHERE j.business_id=b.id),'[]'::jsonb) AS "jobAds",
          -- Saradnje (migration 0113): her businesses' partnerships and the ratings they gave.
          COALESCE((SELECT jsonb_agg(jsonb_build_object('partner',o.title,
                      'role',CASE WHEN p.supplier_business_id=b.id THEN 'supplier' ELSE 'buyer' END,
                      'items',p.items,'status',p.status,'requestedAt',p.requested_at,
                      'confirmedAt',p.confirmed_at,'closedAt',p.closed_at,
                      'myRating',(SELECT jsonb_build_object('quality',r.quality,'reliability',r.reliability,
                          'delivery',r.delivery,'communication',r.communication,'recommends',r.recommends,
                          'comment',r.comment,'at',r.updated_at)
                        FROM business_partner_rating r
                        WHERE r.partnership_id=p.id AND r.rater_business_id=b.id))
                      ORDER BY p.requested_at,p.id)
                    FROM business_partnership p JOIN directory_business o
                      ON o.id IN (p.buyer_business_id,p.supplier_business_id) AND o.id<>b.id
                    WHERE b.id IN (p.buyer_business_id,p.supplier_business_id)),'[]'::jsonb) AS partnerships,
          -- Bedževi djelatnosti (migration 0114): every level reached, the lost ones included.
          COALESCE((SELECT jsonb_agg(jsonb_build_object('badge',g.badge,'level',g.level,'value',g.value,
                      'earnedAt',g.earned_at,'lostAt',g.lost_at) ORDER BY g.earned_at,g.id)
                    FROM business_badge g WHERE g.business_id=b.id),'[]'::jsonb) AS "badgeAwards",
          -- Jelovnik kao datoteka (migration 0121): what she uploaded, by page; the bytes stay
          -- at their address while the business stands.
          COALESCE((SELECT jsonb_agg(jsonb_build_object('page',f.page,
                      'kind',CASE WHEN f.mime='application/pdf' THEN 'pdf' ELSE 'image' END,
                      'uploadedAt',f.updated_at) ORDER BY f.page)
                    FROM business_menu_file f WHERE f.business_id=b.id),'[]'::jsonb) AS "menuFile"
         FROM directory_business b WHERE b.owner_user_id=$1 ORDER BY b.created_at LIMIT ${limit}`,
        [user],
      )
    ).rows;
  },
  async messages(client, user) {
    return (
      await client.query(
        `SELECT m.thread_id AS "conversation",m.sender_user_id=$1 AS "sentByMe",m.body,m.created_at AS "at",m.kind,
          (SELECT count(*)::integer FROM message_picture p WHERE p.message_id=m.id) AS "pictures",
          (SELECT v.duration_ms FROM message_voice v WHERE v.message_id=m.id) AS "voiceMs"
         FROM message_message m JOIN message_thread_member member ON member.thread_id=m.thread_id AND member.user_id=$1
         ORDER BY m.thread_id,m.sequence LIMIT ${limit}`,
        [user],
      )
    ).rows;
  },
  async bookings(client, user) {
    const [services, rentals, stays, offers, counter, passes, savedOffers] = await Promise.all([
      client.query(
        `SELECT business_title AS "business",service_name AS "service",starts_at AS "startsAt",ends_at AS "endsAt",
          status,price_minor AS "priceMinor",currency,staff_name AS "staff",women_only AS "womenOnly",
          note,created_at AS "createdAt"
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
          status,total_minor AS "totalMinor"
         FROM stay_booking WHERE customer_id=$1 AND kind='customer' ORDER BY check_in LIMIT ${limit}`,
        [user],
      ),
      client.query(
        `SELECT b.title AS "business",o.title AS "offer",r.check_code AS "checkCode",
          r.disputed_at AS "disputedAt",r.created_at AS "createdAt"
         FROM business_offer_redemption r JOIN business_offer o ON o.id=r.offer_id
         JOIN directory_business b ON b.id=o.business_id
         WHERE r.user_id=$1 ORDER BY r.created_at LIMIT ${limit}`,
        [user],
      ),
      client.query(
        `SELECT b.title AS "business",d.percent,d.check_code AS "checkCode",
          d.disputed_at AS "disputedAt",d.redeemed_at AS "usedAt"
         FROM business_counter_discount d JOIN directory_business b ON b.id=d.business_id
         WHERE d.redeemed_by=$1 ORDER BY d.redeemed_at LIMIT ${limit}`,
        [user],
      ),
      // The codes she showed at a till (0116); the code itself is stored only as a hash.
      client.query(
        `SELECT b.title AS "business",o.title AS "offer",p.created_at AS "createdAt",
          p.expires_at AS "expiresAt",p.used_at AS "usedAt",p.check_code AS "checkCode"
         FROM business_offer_pass p JOIN business_offer o ON o.id=p.offer_id
         JOIN directory_business b ON b.id=p.business_id
         WHERE p.user_id=$1 ORDER BY p.created_at LIMIT ${limit}`,
        [user],
      ),
      client.query(
        `SELECT b.title AS "business",o.title AS "offer",s.created_at AS "savedAt"
         FROM business_offer_saved s JOIN business_offer o ON o.id=s.offer_id
         JOIN directory_business b ON b.id=o.business_id
         WHERE s.user_id=$1 ORDER BY s.created_at LIMIT ${limit}`,
        [user],
      ),
    ]);
    return {
      services: services.rows,
      rentals: rentals.rows,
      stays: stays.rows,
      offers: offers.rows,
      counterDiscounts: counter.rows,
      offerPasses: passes.rows,
      savedOffers: savedOffers.rows,
    };
  },
  async reviews(client, user) {
    return (
      await client.query(
        `SELECT b.title AS "business",r.rating,r.body,r.tags,r.withdrawn,r.created_at AS "createdAt",r.updated_at AS "updatedAt",
           (SELECT count(*)::integer FROM business_review_photo ph WHERE ph.review_id=r.id) AS "photos"
         FROM business_review r JOIN directory_business b ON b.id=r.business_id
         WHERE r.author_user_id=$1 ORDER BY r.created_at LIMIT ${limit}`,
        [user],
      )
    ).rows;
  },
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

/** Archives an hour for one account: each reads everything the account has. */
const exportRule = { windowSeconds: 3600, max: 5 };
export class ExportLimitError extends AccountAccessError {
  constructor(readonly retryAfter: number) {
    super(429, "TOO_MANY_REQUESTS");
  }
}

export function createAccountExportService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  return {
    async export(headers: Headers, parts: ExportPart[]) {
      const current = await access.session(headers);
      // Counted outside the transaction, so an archive that fails half way counts too.
      const attempt = await countAttempt(pool, `account-export:${current.userId}`, exportRule);
      if (!attempt.allowed) throw new ExportLimitError(attempt.retryAfter);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, current, false, "read");
        const result: Record<string, unknown> = {
          about: "AhiBizz: podaci tvog naloga",
          exportedAt: new Date().toISOString(),
        };
        for (const part of parts) result[part] = await readers[part](client, actor.id);
        return result;
      });
    },
  };
}
