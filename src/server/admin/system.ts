import type { PoolClient } from "pg";
import { type Administrator, type AdminSystem, systemJobs } from "../../lib/admin-system";
import { openingMoment, openingState } from "../../lib/opening";
import { faultTitle } from "../../lib/system-watch";
import { readFaults, watchedNow } from "../system-log";
import { switchedOff } from "../system-watch";

type Query = Pick<PoolClient, "query">;

/** Who leads the administration, its own account first, and the founder. */
export async function readAdministrators(client: Query): Promise<Administrator[]> {
  const { rows } = await client.query<Administrator>(
    `SELECT id, name, email, role='owner' AS owner, founder FROM auth_user
     WHERE (role='owner' OR founder) AND erased_at IS NULL
     ORDER BY role='owner' DESC, "createdAt", id`,
  );
  return rows;
}

export async function readAdminSystem(client: Query): Promise<AdminSystem> {
  const { watched, problems } = watchedNow();
  const { rows } = await client.query<{ faults: number; sent: number; last: Date | null }>(
    `SELECT (SELECT count(*)::int FROM system_error) AS faults,
            count(sent_at)::int AS sent, max(sent_at) AS last FROM opening_mail`,
  );
  const row = rows[0];
  if (!row) throw new Error("admin_system_unavailable");
  const newest = (await readFaults(client))[0];
  const setting = process.env.AHIBIZZ_OPENING_AT;
  const opening = openingState(setting, Date.now());
  const day = opening.closed ? opening.opensAt : openingMoment(setting);
  return {
    problems,
    jobs: systemJobs(watched, problems, switchedOff()),
    faults: row.faults,
    fault: newest ? { title: faultTitle(newest), seen: newest.seen, lastAt: newest.lastAt } : null,
    openingMails: row.sent,
    openingMailAt: row.last?.toISOString() ?? null,
    opening: { closed: opening.closed, at: day === null ? null : new Date(day).toISOString() },
    administrators: (await readAdministrators(client)).length,
  };
}
