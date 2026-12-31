import type { PoolClient } from "pg";
import { type MembershipRecord, membershipRecord } from "../lib/membership-record";
import { isPackageId } from "../lib/packages";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { getAuthDatabasePool, getAuthService } from "./auth/service";
import {
  membershipStanding,
  refundedKm,
  type StandingRow,
  standingColumns,
  standingJoins,
} from "./billing/admin";
import { billingMode } from "./billing/config";
import { liveSubscriptionStatuses } from "./billing/free-term";
import { chargedKm } from "./billing/invoices";
import { readMemberSubscription } from "./billing/standing";

/**
 * How one member's membership stands and what was paid for it, from our own rows. It sells
 * nothing, so it answers in the Play edition too, where the addresses of billing are absent.
 */
export async function readMembershipRecord(
  client: Pick<PoolClient, "query">,
  userId: string,
  now: Date = new Date(),
): Promise<MembershipRecord> {
  const mode = billingMode();
  const row = (
    await client.query<StandingRow & { founder: boolean; free_from: Date | null }>(
      `SELECT ${standingColumns}, COALESCE(u.founder,false) AS founder, f.started_at AS free_from
         FROM auth_user u ${standingJoins} WHERE u.id=$3 AND u.erased_at IS NULL`,
      [mode, liveSubscriptionStatuses, userId],
    )
  ).rows[0];
  if (!row) throw new AccountAccessError(404, "NOT_FOUND");
  const standing = membershipStanding(row, now);
  const subscription = mode && (await readMemberSubscription(client, userId, { mode }));
  const { rows: payments } = await client.query<{
    at: Date;
    package: string;
    gross: number;
    refunded: number;
  }>(
    `SELECT paid_at AS at, package, gross_minor AS gross, refunded_minor AS refunded
       FROM billing_payment
      WHERE user_id=$1 AND mode=$2 AND status='succeeded' AND gross_minor>refunded_minor
        AND paid_at IS NOT NULL AND package IS NOT NULL
      ORDER BY paid_at, id`,
    [userId, mode],
  );
  const exempt = standing.standing === "exempt";
  return membershipRecord(
    {
      // While a charge fails the account is back on Basic; what is owed is the subscription's.
      package: exempt ? null : (subscription?.package ?? (isPackageId(row.held) ? row.held : null)),
      founder: row.founder,
      standing: standing.standing,
      cancelled: standing.cancelAtPeriodEnd || row.status === "cancelled",
      problem: standing.paymentProblem,
      nextPackage: standing.nextPackage,
      paidThrough: row.paid_through,
      freeFrom: row.free_from,
      freeUntil: row.free_until,
      payments: payments.flatMap(({ at, package: item, gross, refunded }) => {
        if (!isPackageId(item)) return [];
        const km = chargedKm(item, gross);
        return [{ at, package: item, km: km - refundedKm(km, gross, refunded) }];
      }),
    },
    now,
  );
}

/** The signed-in member's own. */
export async function readOwnMembership(headers: Headers): Promise<MembershipRecord> {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!auth || !pool) throw new AccountAccessError(503, "ACCOUNT_UNAVAILABLE");
  const access = createAccountAccess(auth);
  const scope = await access.session(headers);
  return accountTransaction(pool, async (client) =>
    readMembershipRecord(client, (await access.authority(client, scope, false, "read")).id),
  );
}
