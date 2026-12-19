import type { Pool, PoolClient } from "pg";
import {
  type BadgeLevel,
  type BusinessBadgeId,
  badgeLevels,
  builtBusinessBadges,
  businessBadgeIds,
  businessBadgePercent,
  businessBadgeValue,
  noBusinessFigures,
} from "../../lib/badges";
import { boundedText, JobInputError, jobObject, jobUuid } from "../../lib/jobs";
import { accountTransaction, createAccountAccess } from "../auth/accounts";
import type { AuthService } from "../auth/service";
// A refusal that may name the one bad field: the class the jobs routes already answer with.
import { JobsError as BadgesError } from "../jobs/service";
import { readBusinessFigures } from "./figures";
import { notRevoked, rank } from "./projection";

/**
 * Bedževi djelatnosti for its owner and the administration (docs/PROIZVOD.md 9b, migration
 * 0114; routes B2–B4 of the contract). Awards are written only by the daily count
 * (`daily.ts`); nothing here gives a badge. No money, no membership rule, no mark.
 */
export { BadgesError };

const fail = (status: number, code: string, field?: string): never => {
  throw new BadgesError(status, code, field);
};
const notFound = () => fail(404, "NOT_FOUND");
const id = (value: unknown) =>
  typeof value === "string" && jobUuid.test(value) ? value.toLowerCase() : notFound();
function read<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    if (error instanceof JobInputError) fail(400, error.code, error.field);
    throw error;
  }
}

type Award = {
  award: string;
  id: BusinessBadgeId;
  level: BadgeLevel;
  value: unknown;
  earnedAt: Date;
  atRiskSince: Date | null;
  lostAt: Date | null;
  seen: boolean;
};

export function createBadgesService(auth: AuthService, pool: Pool, now = () => new Date()) {
  const access = createAccountAccess(auth);
  async function signedIn<T>(
    headers: Headers,
    lock: "read" | "write",
    body: (client: PoolClient, user: { id: string }) => Promise<T>,
    administration = false,
  ) {
    const session = await access.session(headers);
    return accountTransaction(pool, async (client) =>
      body(client, await access.authority(client, session, administration, lock)),
    );
  }
  /** The caller's own business; anyone else's is not found. */
  async function ownBusiness(client: PoolClient, userId: string, businessId: string) {
    const row = (
      await client.query<{ id: string; title: string }>(
        `SELECT id,title FROM directory_business
         WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL AND status<>'archived'`,
        [id(businessId), userId],
      )
    ).rows[0];
    return row ?? notFound();
  }

  return {
    /** B2: what the business holds, how far the next levels are, what it lost, what is new. */
    own(headers: Headers, businessId: string) {
      return signedIn(headers, "read", async (client, user) => {
        const business = await ownBusiness(client, user.id, businessId);
        const { rows } = await client.query<Award>(
          `SELECT a.id AS award,a.badge AS id,a.level,a.value,a.earned_at AS "earnedAt",
             a.below_since AS "atRiskSince",a.lost_at AS "lostAt",(a.seen_at IS NOT NULL) AS seen
           FROM business_badge a WHERE a.business_id=$1 AND ${notRevoked("a")}
           ORDER BY ${rank("a.level")} DESC`,
          [business.id],
        );
        // The highest held level of each badge; the lower rows only wait behind it.
        const held = new Map<string, Award>();
        for (const row of rows) if (!row.lostAt && !held.has(row.id)) held.set(row.id, row);
        const earned = [...held.values()].sort((a, b) => +b.earnedAt - +a.earnedAt);
        const figures =
          (await readBusinessFigures(client, now(), builtBusinessBadges, business.id)).get(
            business.id,
          ) ?? noBusinessFigures;
        return {
          business,
          earned: earned.map(({ id, level, earnedAt, value, atRiskSince }) => ({
            id,
            level,
            earnedAt,
            value,
            atRiskSince,
          })),
          next: builtBusinessBadges.flatMap((badge) => {
            const level =
              badgeLevels[badgeLevels.indexOf(held.get(badge)?.level as BadgeLevel) + 1];
            return level
              ? [
                  {
                    id: badge,
                    level,
                    percent: businessBadgePercent(badge, figures, level),
                    value: businessBadgeValue(badge, figures),
                  },
                ]
              : [];
          }),
          history: rows
            .filter((row) => row.lostAt)
            .sort((a, b) => +(b.lostAt as Date) - +(a.lostAt as Date))
            .map(({ id, level, earnedAt, lostAt }) => ({ id, level, earnedAt, lostAt })),
          unseen: earned
            .filter((row) => !row.seen)
            .map(({ id, level, value }) => ({ id, level, value })),
        };
      });
    },

    /** B3: "Novi bedž" was shown: every unseen award of the business is seen. */
    seen(headers: Headers, businessId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        read(() => jobObject(input, []));
        const business = await ownBusiness(client, user.id, businessId);
        await client.query(
          "UPDATE business_badge SET seen_at=now() WHERE business_id=$1 AND seen_at IS NULL",
          [business.id],
        );
        return { seen: true };
      });
    },

    /**
     * B4: the administration takes a badge away (a set-up) or gives it back. While revoked it is
     * not shown and the daily count does not award it; the rows stay, nothing is deleted.
     */
    adminRevoke(headers: Headers, input: unknown) {
      return signedIn(
        headers,
        "write",
        async (client, user) => {
          const body = read(() => jobObject(input, ["action", "businessId", "badge", "reason"]));
          if (body.action !== "revoke" && body.action !== "restore")
            fail(400, "INVALID_REQUEST", "action");
          if (typeof body.businessId !== "string" || !jobUuid.test(body.businessId))
            fail(400, "INVALID_REQUEST", "businessId");
          if (!businessBadgeIds.includes(body.badge as BusinessBadgeId))
            fail(400, "INVALID_REQUEST", "badge");
          const key = [id(body.businessId), body.badge];
          if (body.action === "restore") {
            const restored = await client.query(
              "DELETE FROM business_badge_revocation WHERE business_id=$1 AND badge=$2",
              key,
            );
            return restored.rowCount ? {} : notFound();
          }
          const reason = read(() => boundedText(body.reason, "reason", 3, 300));
          const holds = await client.query(
            "SELECT 1 FROM business_badge WHERE business_id=$1 AND badge=$2 AND lost_at IS NULL",
            key,
          );
          if (!holds.rowCount) return notFound();
          await client.query(
            `INSERT INTO business_badge_revocation(business_id,badge,reason,revoked_by)
             VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
            [...key, reason, user.id],
          );
          return {};
        },
        true,
      );
    },
  };
}
export type BadgesService = ReturnType<typeof createBadgesService>;
