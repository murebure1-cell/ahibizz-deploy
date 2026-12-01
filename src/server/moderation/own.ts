import type { Pool } from "pg";
import type { OwnBusinessWarnings } from "../../lib/moderation";
import { createAccountAccess } from "../auth/accounts";
import type { AuthService } from "../auth/service";
import { moderationTransaction } from "./transaction";

/**
 * The owner's own warnings, for "Moje djelatnosti" (spec section 5.3): each of his businesses
 * that is not removed, whether it is suspended, and its warnings with the rule, what was found
 * and the day of an unannounced visit. Never a photo, the inspector, the reporter or the report.
 */
export function createOwnWarnings(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  return {
    async own(headers: Headers): Promise<OwnBusinessWarnings[]> {
      const current = await access.session(headers);
      return moderationTransaction(pool, async (client) => {
        const actor = await access.authority(client, current, false, "read");
        const { rows } = await client.query<OwnBusinessWarnings>(
          `SELECT b.id AS "businessId", b.title, b.suspended_at IS NOT NULL AS suspended,
             (SELECT count(*)::int FROM business_warning w WHERE w.business_id = b.id) AS count,
             COALESCE((SELECT jsonb_agg(jsonb_build_object('id', w.id, 'sequence', w.sequence,
                 'rule', w.rule, 'finding', w.finding, 'issuedAt', w.issued_at,
                 'checkedOn', to_char(i.visited_on, 'YYYY-MM-DD')) ORDER BY w.sequence)
               FROM business_warning w LEFT JOIN inspection i ON i.id = w.inspection_id
               WHERE w.business_id = b.id), '[]'::jsonb) AS warnings
           FROM directory_business b WHERE b.owner_user_id = $1 AND b.deleted_at IS NULL
           ORDER BY b.created_at, b.id LIMIT 500`,
          [actor.id],
        );
        return rows.map((row) => ({
          ...row,
          warnings: row.warnings.map((warning) => ({
            ...warning,
            issuedAt: new Date(warning.issuedAt).toISOString(),
          })),
        }));
      });
    },
  };
}

export type OwnWarnings = ReturnType<typeof createOwnWarnings>;
