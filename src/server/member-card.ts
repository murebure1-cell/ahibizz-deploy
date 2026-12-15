import type { Pool, PoolClient } from "pg";
import { memberCardTier, type OwnMemberCard } from "../lib/member-card";

type Query = Pick<Pool | PoolClient, "query">;

/**
 * The signed-in member's own card: name, member number (migration 0073), year of joining in
 * Sarajevo time as on the public profile, and the package by the rule of "Moj profil". Null for
 * an account that carries no card (the administration account) or no longer exists.
 */
export async function readOwnMemberCard(
  query: Query,
  accountId: string,
): Promise<OwnMemberCard | null> {
  const row = (
    await query.query<{
      id: string;
      name: string;
      memberNumber: number;
      sinceYear: number;
      role: string;
      founder: boolean;
      held: string | null;
      profilePublic: boolean;
    }>(
      `SELECT u.id, u.name, u.member_number AS "memberNumber",
         extract(year FROM u."createdAt" AT TIME ZONE 'Europe/Sarajevo')::int AS "sinceYear",
         u.role, u.founder,
         (SELECT p.package FROM account_package p WHERE p.user_id=u.id) AS held,
         COALESCE((SELECT pp.is_public FROM personal_profile pp WHERE pp.user_id=u.id), false) AS "profilePublic"
       FROM auth_user u WHERE u.id=$1`,
      [accountId],
    )
  ).rows[0];
  if (!row) return null;
  const tier = memberCardTier({ package: row.held, role: row.role, founder: row.founder });
  if (!tier) return null;
  return {
    accountId: row.id,
    name: row.name,
    memberNumber: row.memberNumber,
    sinceYear: row.sinceYear,
    tier,
    profilePublic: row.profilePublic,
  };
}
