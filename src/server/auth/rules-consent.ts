import type { Pool } from "pg";
import { COMMUNITY_RULES_VERSION } from "../../lib/community-rules";

/**
 * Registration has its own step for the community rules (the owner's decision of 2026-12-12).
 * The request that makes the account carries the version of the rules the person saw and
 * accepted there. Only the version in force counts: a form that stood open while the rules
 * changed is refused and shows the step again.
 */
export function acceptsCurrentRules(version: unknown): boolean {
  return typeof version === "string" && version === COMMUNITY_RULES_VERSION;
}

/**
 * Writes a new account's acceptance with the version and the time (community_rules_acceptance,
 * migration 0026). CommunityRulesPrompt reads the same row, so a person who accepted while
 * registering is not asked again until the version changes.
 */
export async function recordRulesAcceptance(pool: Pool, accountId: string) {
  await pool.query(
    "INSERT INTO community_rules_acceptance(account_id,rules_version) VALUES($1,$2) ON CONFLICT DO NOTHING",
    [accountId, COMMUNITY_RULES_VERSION],
  );
}
