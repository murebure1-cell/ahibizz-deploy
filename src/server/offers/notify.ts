import { publicBusinessOf } from "../directory/public-rule";
import { mayHear, suggestingHour } from "../suggestions";

/**
 * Obavijesti o novim akcijama (docs/RAST.md, "Obavijesti bez spama"; migration 0103).
 *
 * Once a minute (the reel expiry worker) every offer that has started and was not announced yet
 * is announced: a row in the notification list of each person who follows the business or whose
 * profile city is the business's city. The activity triggers queue the push, unless the person
 * switched them off. When and how many is decided for offers and suggestions together
 * (suggestions.ts, migration 0139): an offer out of hours waits; one over the measure stays on the
 * list "Akcije".
 * Never to the business's owner, to a person blocked either way, or to an account that is not
 * approved; never for a business the public does not see.
 */
type Query = { query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }> };

const today = "(now() AT TIME ZONE 'Europe/Sarajevo')::date";

const dueOffers = `SELECT o2.id FROM business_offer o2
  JOIN directory_business b ON b.id=o2.business_id JOIN auth_user owner ON owner.id=b.owner_user_id
  WHERE o2.notified_at IS NULL AND o2.ended_at IS NULL
    AND o2.starts_on <= ${today} AND o2.ends_on >= ${today}
    AND ${publicBusinessOf("b", "owner")}
    -- Three uses not honoured in 30 days keep the business's offers off the lists (service.ts).
    AND (SELECT count(*) FROM business_offer_redemption dr JOIN business_offer do2 ON do2.id=dr.offer_id
         WHERE do2.business_id=b.id AND dr.disputed_at > now() - interval '30 days') < 3`;

/** Announces offers that have started; returns how many offers were announced. */
export async function announceOffers(database: Query, now = new Date()): Promise<number> {
  if (!suggestingHour(now)) return 0;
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
     WHERE ${mayHear("audience.recipient")}
     ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING
     RETURNING subject_id`,
    [offer],
  );
  return rows.length > 0;
}
