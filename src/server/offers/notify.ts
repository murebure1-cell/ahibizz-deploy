/**
 * Obavijesti o novim akcijama (docs/RAST.md, "Obavijesti bez spama"; migration 0103).
 *
 * Once a minute (the reel expiry worker) every offer that has started and was not announced yet
 * is announced: a row in the notification list of each person who follows the business or whose
 * profile city is the business's city. The activity triggers queue the push, unless the person
 * switched offers off. Nobody gets one between 22 and 7 o'clock in Sarajevo: the offer waits for
 * the morning. Nobody gets more than two offers a day; the rest stay on the list "Akcije".
 * Never to the business's owner, to a person blocked either way, or to an account that is not
 * approved; never for a business the public does not see.
 */
type Query = { query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }> };

/** Most offer notifications one person gets in a Sarajevo day. */
export const offersPerDay = 2;

/** Whether announcements may go out now: 7:00 to 21:59 on Sarajevo's clock. */
export function announcingHour(now: Date): boolean {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: "Europe/Sarajevo",
    }).format(now),
  );
  return hour >= 7 && hour < 22;
}

const today = "(now() AT TIME ZONE 'Europe/Sarajevo')::date";
const dayStart = `(${today}::timestamp AT TIME ZONE 'Europe/Sarajevo')`;

const dueOffers = `SELECT o2.id FROM business_offer o2
  JOIN directory_business b ON b.id=o2.business_id JOIN auth_user owner ON owner.id=b.owner_user_id
  WHERE o2.notified_at IS NULL AND o2.ended_at IS NULL
    AND o2.starts_on <= ${today} AND o2.ends_on >= ${today}
    AND b.deleted_at IS NULL AND b.status='published'
    AND owner.approval='approved' AND owner."emailVerified"
    -- Three uses not honoured in 30 days keep the business's offers off the lists (service.ts).
    AND (SELECT count(*) FROM business_offer_redemption dr JOIN business_offer do2 ON do2.id=dr.offer_id
         WHERE do2.business_id=b.id AND dr.disputed_at > now() - interval '30 days') < 3`;

/** Announces offers that have started; returns how many offers were announced. */
export async function announceOffers(database: Query, now = new Date()): Promise<number> {
  if (!announcingHour(now)) return 0;
  const due = await database.query(`${dueOffers} ORDER BY o2.created_at LIMIT 20`);
  let announced = 0;
  const failures: unknown[] = [];
  // One at a time: an offer that fails is tried again the next minute and does not hold back
  // the ones after it.
  // shortcut: one offer's audience must fit in the three seconds of a query (env.ts), about 5,000
  // people; write it in parts by recipient before a city has that many members.
  for (const { id } of due.rows as { id: string }[])
    try {
      if (await announce(database, id)) announced++;
    } catch (error) {
      failures.push(error);
    }
  if (failures.length) throw failures[0];
  return announced;
}

/** Tells the audience of one offer; false when nobody was told. */
async function announce(database: Query, offer: string): Promise<boolean> {
  // One statement: claim the offer, write the rows, so a second process cannot announce it twice.
  const { rows } = await database.query(
    `WITH due AS (
       UPDATE business_offer o SET notified_at=now()
       WHERE o.id IN (${dueOffers} AND o2.id=$1 FOR UPDATE OF o2 SKIP LOCKED)
       RETURNING o.id, o.business_id
     ),
     audience AS (
       SELECT DISTINCT ON (u.id) u.id AS recipient, due.id AS offer, due.business_id
       FROM due JOIN directory_business b ON b.id=due.business_id
       JOIN auth_user u ON u.approval='approved' AND u."emailVerified" AND u.id<>b.owner_user_id
       LEFT JOIN business_favorite f ON f.user_id=u.id AND f.business_id=b.id AND f.saved
       LEFT JOIN personal_profile p ON p.user_id=u.id
       WHERE (f.user_id IS NOT NULL
              OR (b.city IS NOT NULL AND p.city IS NOT NULL AND lower(btrim(p.city))=lower(btrim(b.city))))
         AND NOT people_contact_blocked(u.id, b.owner_user_id)
     )
     INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side)
     SELECT recipient,'offer',offer,1,'published',business_id,false FROM audience
     WHERE (SELECT count(*) FROM account_activity x WHERE x.recipient_id=audience.recipient
              AND x.kind='offer' AND x.created_at >= ${dayStart}) < ${offersPerDay}
     ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING
     RETURNING subject_id`,
    [offer],
  );
  return rows.length > 0;
}
