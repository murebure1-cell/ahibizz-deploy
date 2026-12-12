import type { Pool } from "pg";
import { verificationTicket } from "../lib/help-center";
import { type VerificationState, verificationState } from "../lib/profile-verification";

/**
 * Reads where a member's own verification stands: the mark, her newest request among the
 * support tickets and the administration's newest decision about her profile. It only reads;
 * the decision is the administration's (server/verification.ts). When the read fails the state
 * is unknown, and the screen falls back to writing to support.
 */
export async function readVerificationState(
  pool: Pool,
  userId: string,
): Promise<VerificationState | null> {
  try {
    const row = (
      await pool.query<{
        verified: boolean;
        sentAt: Date | null;
        closedAt: Date | null;
        decided: boolean | null;
        decidedAt: Date | null;
        reason: string | null;
      }>(
        `SELECT u.profile_verified AS "verified", r.created_at AS "sentAt",
           r.resolved_at AS "closedAt", d.verified AS "decided", d.decided_at AS "decidedAt",
           d.reason
         FROM auth_user u
         LEFT JOIN LATERAL (
           SELECT created_at, resolved_at FROM support_request
           WHERE actor_id=u.id AND subject='help' AND reference LIKE $2
           ORDER BY created_at DESC LIMIT 1
         ) r ON true
         LEFT JOIN LATERAL (
           SELECT verified, decided_at, reason FROM profile_verification_decision
           WHERE kind='person' AND target_id=u.id
           ORDER BY result_version DESC LIMIT 1
         ) d ON true
         WHERE u.id=$1`,
        [userId, `${verificationTicket}--%`],
      )
    ).rows[0];
    if (!row) return null;
    return verificationState({
      verified: row.verified === true,
      request: row.sentAt
        ? {
            sentAt: row.sentAt.toISOString(),
            closedAt: row.closedAt ? row.closedAt.toISOString() : null,
          }
        : null,
      decision:
        row.decided !== null && row.decidedAt
          ? { verified: row.decided, at: row.decidedAt.toISOString(), reason: row.reason ?? "" }
          : null,
    });
  } catch {
    return null;
  }
}
