import type { Pool } from "pg";
import { billingFrameLanguage } from "../../lib/billing-theme";
import type { Locale } from "../../lib/i18n/locales";
import { isPackageId, type PackageId } from "../../lib/packages";
import { AccountAccessError } from "../auth/accounts";
import type { BillingConfig } from "./config";
import { type DodoClient, DodoError, type DodoSubscription } from "./dodo";
import { billingTransaction, checkoutAccepted } from "./orders";
import { type MembershipState, readMemberSubscription, readMembershipStanding } from "./standing";
import { applySubscriptionSnapshot, lockAccount, readSubscriptionRow } from "./subscriptions";

/**
 * What a member does with a running membership (specification 5.7): cancel at the end of the
 * paid month, change the package from the next payment, take that change back, and enter a new
 * card after a failed charge. Each asks Dodo first, then reads the subscription back from Dodo
 * and stores that; when Dodo refuses or cannot be reached nothing changes here.
 */
export type MemberDeps = {
  pool: Pool;
  config: BillingConfig;
  dodo: Pick<
    DodoClient,
    | "readSubscription"
    | "patchSubscription"
    | "changePlan"
    | "cancelScheduledChange"
    | "updatePaymentMethod"
  >;
  /** The app's public origin. */
  origin: string;
};
function refuse(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}

/** Stores what Dodo now says about the subscription and answers with the member's new state. */
async function store(
  deps: MemberDeps,
  userId: string,
  subscriptionId: string,
  data: DodoSubscription,
  now: Date,
): Promise<MembershipState> {
  return billingTransaction(deps.pool, async (client) => {
    await lockAccount(client, userId);
    const subscription = await readSubscriptionRow(client, subscriptionId, true);
    if (subscription && subscription.user_id === userId)
      await applySubscriptionSnapshot(
        client,
        deps.config,
        { order: null, subscription },
        data,
        now,
        now,
      );
    return readMembershipStanding(client, userId, deps.config, now);
  });
}

export function membershipState(
  deps: Pick<MemberDeps, "pool" | "config">,
  userId: string,
  now: Date = new Date(),
): Promise<MembershipState> {
  return readMembershipStanding(deps.pool, userId, deps.config, now);
}

/** "Otkaži članarinu": no further charge; the package stays until the paid month ends. */
export async function cancelMembership(
  deps: MemberDeps,
  userId: string,
  now: Date = new Date(),
): Promise<MembershipState> {
  const sub = await readMemberSubscription(deps.pool, userId, deps.config);
  if (!sub || (sub.status !== "active" && sub.status !== "past_due") || sub.cancel_at_period_end)
    refuse(409, "NOTHING_TO_CANCEL");
  if (sub.scheduled_package) await deps.dodo.cancelScheduledChange(sub.dodo_subscription_id);
  await deps.dodo.patchSubscription(sub.dodo_subscription_id, {
    cancel_at_next_billing_date: true,
  });
  const data = await deps.dodo.readSubscription(sub.dodo_subscription_id);
  return store(deps, userId, sub.id, data, now);
}

/** The body of `POST /subscriptions/{id}/change-plan`, exactly as specified. */
export function changePlanBody(productId: string): Record<string, unknown> {
  return {
    product_id: productId,
    quantity: 1,
    proration_billing_mode: "full_immediately",
    effective_at: "next_billing_date",
    on_payment_failure: "prevent_change",
    cancel_scheduled_change_plan: true,
  };
}

/** "Pređi na {Name}": the new package from the next payment; nothing is charged now. */
export async function changeMembership(
  deps: MemberDeps,
  userId: string,
  input: unknown,
  now: Date = new Date(),
): Promise<MembershipState> {
  if (!input || typeof input !== "object" || Array.isArray(input)) refuse(400, "INVALID_INPUT");
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some((key) => key !== "package") || !isPackageId(value.package))
    refuse(400, "INVALID_INPUT");
  const next: PackageId = value.package;
  const sub = await readMemberSubscription(deps.pool, userId, deps.config);
  if (sub?.status !== "active" || sub.cancel_at_period_end) refuse(409, "CANNOT_CHANGE");
  if (sub.package === next) refuse(409, "SAME_PACKAGE");
  try {
    await deps.dodo.changePlan(
      sub.dodo_subscription_id,
      changePlanBody(deps.config.products[next]),
    );
  } catch (error) {
    if (error instanceof DodoError && error.status === 409) refuse(409, "CHANGE_IN_PROGRESS");
    if (error instanceof DodoError && error.status === 422) refuse(409, "CANNOT_CHANGE");
    throw error;
  }
  const data = await deps.dodo.readSubscription(sub.dodo_subscription_id);
  return store(deps, userId, sub.id, data, now);
}

/** "Odustani": the scheduled change is taken back; 404 from Dodo means there was none left. */
export async function cancelScheduledMembershipChange(
  deps: MemberDeps,
  userId: string,
  now: Date = new Date(),
): Promise<MembershipState> {
  const sub = await readMemberSubscription(deps.pool, userId, deps.config);
  if (!sub?.scheduled_package) refuse(409, "NOTHING_SCHEDULED");
  await deps.dodo.cancelScheduledChange(sub.dodo_subscription_id);
  const data = await deps.dodo.readSubscription(sub.dodo_subscription_id);
  return store(deps, userId, sub.id, data, now);
}

/** A new card after a failed charge: Dodo's own page for it, shown in the frame. */
export async function membershipCardLink(
  deps: MemberDeps,
  userId: string,
  locale: Locale = "bs",
): Promise<{ checkoutUrl: string; mode: BillingConfig["mode"] }> {
  const sub = await readMemberSubscription(deps.pool, userId, deps.config);
  if (!sub || (sub.status !== "on_hold" && sub.status !== "past_due"))
    refuse(409, "NO_PAYMENT_PROBLEM");
  const answer = await deps.dodo.updatePaymentMethod(
    sub.dodo_subscription_id,
    `${deps.origin}/naplata`,
  );
  // The same rule as for a checkout page: https, on Dodo's own host for this mode.
  if (
    !answer.paymentLink ||
    !checkoutAccepted(deps.config, { sessionId: "cks_link", checkoutUrl: answer.paymentLink })
  )
    refuse(502, "CHECKOUT_UNAVAILABLE");
  // This link takes no session settings, and opens in English unless told otherwise: the
  // language goes in its address (seen against Dodo's test mode). Its theme cannot be set.
  const link = new URL(answer.paymentLink);
  link.searchParams.set("forceLanguage", billingFrameLanguage(locale));
  return { checkoutUrl: link.href, mode: deps.config.mode };
}
