import { publicBusinessOf } from "./directory/public-rule";

/**
 * Prijedlozi (migration 0139, the owner's approval of 2026-12-24): what AhiBizz tells a person
 * without being asked, and the rules that keep it from being spam. New offers (offers/notify.ts)
 * count under the same rules:
 *   - at most one a day and three in seven days;
 *   - never between 21 and 9 o'clock in Sarajevo, nor on Friday from 11 to 14 (džuma);
 *   - whoever left the last three unopened gets one in fourteen days;
 *   - every kind has its own switch, and nothing is said when there is nothing to say.
 * Each row of account_suggestion holds what was said; the push follows from account_activity.
 */
type Query = {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[]; rowCount?: number | null }>;
};

const clock = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Sarajevo",
});
function sarajevo(now: Date) {
  const part = (type: string) =>
    clock.formatToParts(now).find((one) => one.type === type)?.value ?? "";
  return { weekday: part("weekday"), hour: Number(part("hour")) };
}

/** Whether a suggestion or an offer may go out now. */
export function suggestingHour(now: Date): boolean {
  const { weekday, hour } = sarajevo(now);
  return hour >= 9 && hour < 21 && !(weekday === "Fri" && hour >= 11 && hour < 14);
}

const today = "(now() AT TIME ZONE 'Europe/Sarajevo')::date";
const dayStart = (back: number) =>
  `((${today} - ${back})::timestamp AT TIME ZONE 'Europe/Sarajevo')`;
const suggested = (person: string) =>
  `account_activity heard WHERE heard.recipient_id=${person} AND heard.kind IN ('offer','suggestion')`;

/** SQL: this person may get one more suggestion or offer today. */
export const mayHear = (person: string) =>
  `(NOT EXISTS (SELECT 1 FROM ${suggested(person)} AND heard.created_at >= ${dayStart(0)})
    AND (SELECT count(*) FROM ${suggested(person)} AND heard.created_at >= ${dayStart(6)}) < 3
    AND NOT (SELECT count(*)=3 AND COALESCE(bool_and(last.read_at IS NULL),false)
               AND COALESCE(max(last.created_at) >= ${dayStart(13)},false)
             FROM (SELECT heard.read_at,heard.created_at FROM ${suggested(person)}
                   ORDER BY heard.created_at DESC LIMIT 3) last))`;

/** Whoever may be told, with the town: her profile's, else that of the business she saved last. */
const people = (choice: string) => `person AS (
  SELECT u.id, COALESCE((SELECT btrim(p.city) FROM personal_profile p WHERE p.user_id=u.id AND p.city IS NOT NULL),
    (SELECT btrim(fb.city) FROM business_favorite f JOIN directory_business fb ON fb.id=f.business_id
     WHERE f.user_id=u.id AND f.saved AND fb.city IS NOT NULL ORDER BY f.updated_at DESC LIMIT 1)) AS town
  FROM auth_user u LEFT JOIN auth_account_preferences ap ON ap.user_id=u.id
  WHERE u.approval='approved' AND u."emailVerified" AND COALESCE(ap.${choice},true) AND ${mayHear("u.id")}
)`;

/**
 * The public businesses within 40 km of a town, the town's middle being the mean of its own
 * businesses' places. A town without a business has none.
 */
const nearby = `open_business AS (
  SELECT b.id,b.owner_user_id,b.category_id,b.city,b.latitude,b.longitude,COALESCE(b.published_at,b.created_at) AS since
  FROM directory_business b JOIN auth_user owner ON owner.id=b.owner_user_id WHERE ${publicBusinessOf("b", "owner")}
), town AS (
  SELECT lower(btrim(city)) AS name, avg(latitude) AS lat, avg(longitude) AS lon FROM open_business
  WHERE city IS NOT NULL GROUP BY 1
), near AS (
  SELECT town.name, o.* FROM town JOIN open_business o ON lower(btrim(o.city))=town.name
    OR 6371*2*asin(sqrt(least(1,power(sin(radians(o.latitude-town.lat)/2),2)
       +cos(radians(town.lat))*cos(radians(o.latitude))*power(sin(radians(o.longitude-town.lon)/2),2)))) <= 40
)`;

/** Each picks at most one row a person: recipient, city, category_id, business_id, amount, calls. */
const picks = {
  // Without a town: everything new on AhiBizz, from three on.
  new: `WITH ${people("push_news")}, ${nearby}, picked AS (
    SELECT person.id AS recipient, min(person.town) AS city, NULL::uuid AS category_id, NULL::uuid AS business_id,
      count(*)::integer AS amount, NULL::integer AS calls
    FROM person JOIN near ON near.name=lower(person.town) AND near.owner_user_id<>person.id
      AND near.since >= ${dayStart(6)} GROUP BY person.id
    UNION ALL
    SELECT person.id,NULL,NULL,NULL,count(*)::integer,NULL
    FROM person JOIN open_business o ON o.owner_user_id<>person.id AND o.since >= ${dayStart(6)}
    WHERE person.town IS NULL GROUP BY person.id HAVING count(*)>=3
  )`,
  // A main category with three or more nearby: first one of which she saved something, never one
  // of her own business, none twice in ninety days.
  service: `WITH ${people("push_services")}, ${nearby}, picked AS (
    SELECT DISTINCT ON (person.id) person.id AS recipient, person.town AS city, near.category_id,
      NULL::uuid AS business_id, count(*)::integer AS amount, NULL::integer AS calls
    FROM person JOIN near ON near.name=lower(person.town)
    WHERE near.category_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM directory_business own WHERE own.owner_user_id=person.id
        AND own.category_id=near.category_id AND own.deleted_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM account_suggestion s WHERE s.recipient_id=person.id AND s.action='service'
        AND (s.day > ${today} - 14 OR (s.category_id=near.category_id AND s.day > ${today} - 90)))
    GROUP BY person.id, person.town, near.category_id HAVING count(*)>=3
    ORDER BY person.id, EXISTS (SELECT 1 FROM business_favorite f JOIN directory_business fb ON fb.id=f.business_id
      WHERE f.user_id=person.id AND f.saved AND fb.category_id=near.category_id) DESC, count(*) DESC, near.category_id
  )`,
  // A reel lives 24 hours; one business is named once in seven days.
  saved: `WITH ${people("push_saved")}, picked AS (
    SELECT DISTINCT ON (person.id) person.id AS recipient, NULL::text AS city, NULL::uuid AS category_id,
      b.id AS business_id, 1 AS amount, NULL::integer AS calls
    FROM person JOIN business_favorite f ON f.user_id=person.id AND f.saved
    JOIN directory_business b ON b.id=f.business_id AND b.owner_user_id<>person.id
    JOIN auth_user owner ON owner.id=b.owner_user_id AND ${publicBusinessOf("b", "owner")}
    JOIN business_reel r ON r.business_id=b.id AND r.status='published' AND r.published_at > now()-interval '20 hours'
    WHERE NOT people_contact_blocked(person.id,b.owner_user_id)
      AND NOT EXISTS (SELECT 1 FROM account_suggestion s WHERE s.recipient_id=person.id AND s.action='saved'
        AND s.business_id=b.id AND s.day > ${today} - 7)
    ORDER BY person.id, r.published_at DESC
  )`,
  // The owner's most viewed business over the last seven whole days, from five views on.
  week: `WITH ${people("push_week")}, picked AS (
    SELECT DISTINCT ON (person.id) person.id AS recipient, NULL::text AS city, NULL::uuid AS category_id,
      b.id AS business_id, sum(v.views)::integer AS amount,
      COALESCE((SELECT sum(t.touches) FROM business_touch_day t WHERE t.business_id=b.id AND t.kind='call'
        AND t.day >= ${today} - 7 AND t.day < ${today}),0)::integer AS calls
    FROM person JOIN directory_business b ON b.owner_user_id=person.id AND b.deleted_at IS NULL AND b.status='published'
    JOIN business_view_day v ON v.business_id=b.id AND v.day >= ${today} - 7 AND v.day < ${today}
    GROUP BY person.id,b.id HAVING sum(v.views)>=5 ORDER BY person.id, sum(v.views) DESC, b.id
  )`,
} as const;
export type Suggestion = keyof typeof picks;

/** Which suggestions this moment is for: Monday the week, Wednesday evening a service, Friday the new. */
export function suggestionsDue(now: Date): Suggestion[] {
  if (!suggestingHour(now)) return [];
  const { weekday, hour } = sarajevo(now);
  const due: Suggestion[] = ["saved"];
  if (weekday === "Mon") due.unshift("week");
  if (weekday === "Wed" && hour >= 17) due.unshift("service");
  if (weekday === "Fri" && hour >= 10) due.unshift("new");
  return due;
}

/**
 * Writes one kind of suggestion to everyone it is for; returns how many. The key of a person, kind
 * and day lets it be written once, so it is safe every minute and after a restart.
 */
// shortcut: all members in one statement of three seconds (env.ts); write it in parts by recipient
// before there are some thousands of them.
export async function suggest(database: Query, action: Suggestion): Promise<number> {
  const { rows } = await database.query(
    `${picks[action]}, written AS (
       INSERT INTO account_suggestion(recipient_id,action,day,city,category_id,business_id,amount,calls)
       SELECT recipient,$1,${today},city,category_id,business_id,amount,calls FROM picked
       ON CONFLICT (recipient_id,action,day) DO NOTHING RETURNING id,recipient_id,action,business_id
     )
     INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side)
     SELECT recipient_id,'suggestion',id,1,action,business_id,action='week' FROM written RETURNING id`,
    [action],
  );
  return rows.length;
}

/** Kept half a year, which the ninety days above need; then both rows go. */
async function forgetOldSuggestions(database: Query) {
  await database.query(
    `WITH gone AS (DELETE FROM account_suggestion WHERE day < ${today} - 180 RETURNING id)
     DELETE FROM account_activity a USING gone WHERE a.kind='suggestion' AND a.subject_id=gone.id`,
  );
}

// The weekly three look at everybody, so a process asks for each once a day.
const asked = new Map<Suggestion, string>();
export async function runSuggestions(database: Query, now = new Date()): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  for (const action of suggestionsDue(now)) {
    if (action !== "saved" && asked.get(action) === day) continue;
    await suggest(database, action);
    if (action !== "saved") {
      await forgetOldSuggestions(database);
      asked.set(action, day);
    }
  }
}
