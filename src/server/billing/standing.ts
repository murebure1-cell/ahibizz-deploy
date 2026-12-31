import type { PoolClient } from "pg";
import { isPackageId, type PackageId, packageReels } from "../../lib/packages";
import { readBusinessAllowance } from "../account-package";
import type { BillingConfig } from "./config";
import type { SubscriptionStatus } from "./dodo";
import { liveSubscriptionStatuses } from "./free-term";
import { purchasable, purchaseExempt } from "./orders";

/**
 * What "Moj paket" shows and what a member may do with the membership now (specification 5.6).
 * Read from our own rows only; Dodo is not asked.
 */
export type MembershipState = {
  /** Null for accounts that are not charged: the administration and the founder. */
  package: PackageId | null;
  standing: "exempt" | "free" | "paid" | "manual" | "lapsed";
  freeUntil: string | null;
  paidThrough: string | null;
  /** `paidThrough` when the subscription is active and not being cancelled. */
  nextChargeAt: string | null;
  nextPackage: PackageId | null;
  nextPackageAt: string | null;
  cancelAtPeriodEnd: boolean;
  /** The live subscription is on hold or past due. */
  paymentProblem: boolean;
  canCancel: boolean;
  canChange: boolean;
  /** The card of the latest payment; Dodo does not always name the brand. */
  card: { network: string | null; last4: string } | null;
  usage: {
    businesses: { used: number; limit: number };
    reels: { used: number; limit: number; per: "week" | "day" };
  };
  /** The packages an order would be accepted for now. */
  canBuy: PackageId[];
};

/** The member's subscription of this mode that is alive or still gives its package. */
export type MemberSubscription = {
  id: string;
  dodo_subscription_id: string;
  package: PackageId;
  status: SubscriptionStatus;
  cancel_at_period_end: boolean;
  paid_through: Date | null;
  scheduled_package: PackageId | null;
  scheduled_effective_at: Date | null;
  card_network: string | null;
  card_last4: string | null;
};
export async function readMemberSubscription(
  client: Pick<PoolClient, "query">,
  userId: string,
  config: Pick<BillingConfig, "mode">,
  lock = false,
): Promise<MemberSubscription | null> {
  const result = await client.query<MemberSubscription>(
    `SELECT id, dodo_subscription_id, package, status, cancel_at_period_end, paid_through,
            scheduled_package, scheduled_effective_at, card_network, card_last4
       FROM billing_subscription
      WHERE user_id=$1 AND mode=$2 AND (granted OR status=ANY($3::text[]))
      ORDER BY (status=ANY($3::text[])) DESC, created_at DESC LIMIT 1${lock ? " FOR UPDATE" : ""}`,
    [userId, config.mode, liveSubscriptionStatuses],
  );
  return result.rows[0] ?? null;
}

const iso = (value: Date | null) => (value ? value.toISOString() : null);

export async function readMembershipStanding(
  client: Pick<PoolClient, "query">,
  userId: string,
  config: BillingConfig,
  now: Date = new Date(),
): Promise<MembershipState> {
  const account = (
    await client.query<{
      role: string;
      founder: boolean;
      name: string;
      email: string;
      held: string;
      free_until: Date | null;
      lapses_at: Date | null;
      customer: string | null;
    }>(
      `SELECT u.role, COALESCE(u.founder,false) AS founder, u.name, u.email,
         COALESCE((SELECT package FROM account_package WHERE user_id=u.id),'basic') AS held,
         (SELECT free_until FROM account_free_period WHERE user_id=u.id) AS free_until,
         (SELECT lapses_at FROM billing_free_term WHERE user_id=u.id) AS lapses_at,
         (SELECT dodo_customer_id FROM billing_customer WHERE user_id=u.id AND mode=$2) AS customer
       FROM auth_user u WHERE u.id=$1 AND u.erased_at IS NULL`,
      [userId, config.mode],
    )
  ).rows[0];
  if (!account || !isPackageId(account.held)) throw new Error("Membership unavailable");
  const none = {
    freeUntil: null,
    paidThrough: null,
    nextChargeAt: null,
    nextPackage: null,
    nextPackageAt: null,
    cancelAtPeriodEnd: false,
    paymentProblem: false,
    canCancel: false,
    canChange: false,
    card: null,
  };
  if (purchaseExempt(account))
    return {
      package: null,
      standing: "exempt",
      ...none,
      usage: {
        businesses: { used: 0, limit: 0 },
        reels: { used: 0, limit: 0, per: "week" },
      },
      canBuy: [],
    };
  const held = account.held;
  const sub = await readMemberSubscription(client, userId, config);
  const lapsed =
    !sub &&
    held === "basic" &&
    account.lapses_at !== null &&
    account.lapses_at.getTime() <= now.getTime();
  const standing = sub ? "paid" : held !== "basic" ? "manual" : lapsed ? "lapsed" : "free";
  const allowance = await readBusinessAllowance(client, userId, config);
  const reels = packageReels(held);
  const used = (
    await client.query<{ used: number }>(
      `SELECT count(*)::integer AS used FROM business_reel r
         JOIN directory_business b ON b.id=r.business_id
        WHERE b.owner_user_id=$1
          AND r.created_at >= (date_trunc($2, now() AT TIME ZONE 'Europe/Sarajevo')
                               AT TIME ZONE 'Europe/Sarajevo')`,
      [userId, reels.per],
    )
  ).rows[0];
  // Ended at Dodo with paid time left (status "cancelled", still granted) reads as cancelled too.
  const cancelling = (sub?.cancel_at_period_end ?? false) || sub?.status === "cancelled";
  return {
    // With a subscription the card shows what is paid for, also while a failed charge has the
    // account back on Basic; without one, the package the account holds.
    package: sub ? sub.package : held,
    standing,
    freeUntil: iso(account.free_until),
    paidThrough: iso(sub?.paid_through ?? null),
    nextChargeAt: sub && sub.status === "active" && !cancelling ? iso(sub.paid_through) : null,
    nextPackage: sub?.scheduled_package ?? null,
    nextPackageAt: iso(sub?.scheduled_effective_at ?? null),
    cancelAtPeriodEnd: cancelling,
    paymentProblem: sub?.status === "on_hold" || sub?.status === "past_due",
    canCancel: !!sub && (sub.status === "active" || sub.status === "past_due") && !cancelling,
    canChange: !!sub && sub.status === "active" && !cancelling,
    card: sub?.card_last4 ? { network: sub.card_network, last4: sub.card_last4 } : null,
    usage: {
      businesses: { used: allowance.used, limit: allowance.limit },
      reels: { used: used?.used ?? 0, limit: reels.count, per: reels.per },
    },
    canBuy: purchasable(
      {
        role: account.role,
        founder: account.founder,
        name: account.name,
        email: account.email,
        held,
        subscribed: sub !== null,
        freeUntil: account.free_until,
        customerId: account.customer,
      },
      now,
    ),
  };
}
