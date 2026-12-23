import type { Pool } from "pg";
import {
  type BusinessBadgeId,
  badgeLevels,
  builtBusinessBadges,
  businessBadgeLevel,
  businessBadgeValue,
} from "../../lib/badges";
import { readBusinessFigures } from "./figures";

/**
 * The daily count of business badges (docs/PROIZVOD.md 9b, migrations 0114 and 0115): once a Sarajevo
 * day, after 03:00, called from the minute sweep. For every business and badge it writes the
 * levels newly reached (the trigger of 0114 tells the owner), starts or clears the month of
 * grace of a level the figures fell under, and takes a level away a month after that. A badge
 * the administration revoked is not awarded. "Najposjećenija" is gold only and has no month of
 * grace: the first of last month holds it, and it goes on the day somebody else is first. The
 * run also deletes the visits of months it no longer reads. One transaction: a run that fails leaves nothing
 * and is tried again the next minute; a second run on the same day does nothing.
 */
const sarajevo = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Sarajevo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

export async function runBadgesDaily(
  pool: Pick<Pool, "connect">,
  now = new Date(),
  badges: readonly BusinessBadgeId[] = builtBusinessBadges,
): Promise<boolean> {
  const parts = Object.fromEntries(
    sarajevo.formatToParts(now).map((part) => [part.type, part.value]),
  );
  if (Number(parts.hour) < 3) return false;
  const client = await pool.connect();
  // All businesses are read at once: longer than the three seconds a request gets, both on the
  // server (statement_timeout below) and in the driver, which stops waiting by its own clock.
  const patient = {
    query: (text: string, values?: unknown[]) => {
      const query = { text, values, query_timeout: 125_000 };
      return client.query(query);
    },
  };
  let discard = false;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '120s'");
    // The day's mark is also the lock: a second process waits here and then finds the day taken.
    const first = await patient.query(
      "INSERT INTO business_badge_run(day,finished_at) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [`${parts.year}-${parts.month}-${parts.day}`, now],
    );
    if (!first.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    const figures = await readBusinessFigures(patient, now, badges);
    for (const badge of badges) {
      const reached = [...figures].flatMap(([business, counts]) => {
        const level = businessBadgeLevel(badge, counts);
        return level
          ? [
              {
                b: business,
                r: badgeLevels.indexOf(level) + 1,
                v: businessBadgeValue(badge, counts),
              },
            ]
          : [];
      });
      const values = [badge, JSON.stringify(reached), now];
      const from = `FROM jsonb_to_recordset($2::jsonb) AS reached(b uuid, r integer, v jsonb)`;
      const rank = (level: string) => `array_position(ARRAY['bronze','silver','gold'], ${level})`;
      await patient.query(
        `INSERT INTO business_badge(id,business_id,badge,level,value,earned_at,seen_at)
         SELECT gen_random_uuid(),reached.b,$1,l.level,reached.v,$3,
           CASE WHEN ${rank("l.level")}<reached.r THEN $3::timestamptz END
         ${from} JOIN unnest(ARRAY['bronze','silver','gold']) AS l(level)
           ON ${rank("l.level")}<=reached.r AND ($1<>'most_visited' OR l.level='gold')
         WHERE NOT EXISTS (SELECT 1 FROM business_badge_revocation v
           WHERE v.business_id=reached.b AND v.badge=$1)
         -- Held again the month after: the same award, with the new month's figures.
         ON CONFLICT (business_id,badge,level) WHERE lost_at IS NULL
           DO UPDATE SET value=EXCLUDED.value WHERE business_badge.badge='most_visited'`,
        values,
      );
      await patient.query(
        `UPDATE business_badge a SET below_since=n.below
         FROM (SELECT h.id, CASE WHEN COALESCE((SELECT r ${from} WHERE reached.b=h.business_id),0)
                   >= ${rank("h.level")} THEN NULL ELSE COALESCE(h.below_since,$3::timestamptz) END AS below
               FROM business_badge h WHERE h.badge=$1 AND h.lost_at IS NULL) n
         WHERE a.id=n.id AND a.below_since IS DISTINCT FROM n.below`,
        values,
      );
      await patient.query(
        `UPDATE business_badge SET lost_at=$2 WHERE badge=$1 AND lost_at IS NULL
           AND below_since <= $2::timestamptz
             - CASE WHEN $1='most_visited' THEN interval '0' ELSE interval '1 month' END`,
        [badge, now],
      );
    }
    // Visits are read for the running month and the one before; older rows are not kept.
    await patient.query(
      `DELETE FROM business_visitor_month WHERE month <
         (date_trunc('month', $1::timestamptz AT TIME ZONE 'Europe/Sarajevo') - interval '1 month')::date`,
      [now],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    // A connection that does not answer is closed, not given back to the pool while it is busy.
    await client.query("ROLLBACK").catch(() => {
      discard = true;
    });
    throw error;
  } finally {
    client.release(discard);
  }
}
