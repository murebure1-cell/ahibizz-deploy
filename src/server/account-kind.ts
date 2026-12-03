import type { Pool } from "pg";
import { getAuthDatabasePool } from "./auth/service";

export type AccountMarks = { founder: boolean; administration: boolean };

/**
 * The two marks of migration 0059 for one account: the founder's personal account, and the
 * separate "AhiBizz administracija" account (account_kind 'administration'). They only decide
 * what a page shows (owner, 2026-12-03: the administration account sees only the administration);
 * every page and interface checks the session itself. A failed read gives neither mark, so a
 * page still opens; the founder's personal owner account before the hand-over is 'personal'.
 */
export async function readAccountMarks(
  userId: string,
  pool: Pool | null = getAuthDatabasePool(),
): Promise<AccountMarks> {
  if (!pool) return { founder: false, administration: false };
  try {
    const { rows } = await pool.query<{ founder: boolean; account_kind: string }>(
      "SELECT founder, account_kind FROM auth_user WHERE id=$1",
      [userId],
    );
    return {
      founder: rows[0]?.founder === true,
      administration: rows[0]?.account_kind === "administration",
    };
  } catch {
    return { founder: false, administration: false };
  }
}
