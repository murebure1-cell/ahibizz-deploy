import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { type PackageId, packageName, packageRank } from "../../lib/packages";
import { type BillingConfig, type BillingMode, packageOfProduct } from "./config";
import type { DodoSubscription, SubscriptionStatus } from "./dodo";

/**
 * Subscriptions and the one place a paid package is given or taken (migration 0079).
 *
 * `account_package` stays the only thing limits read. The administration keeps writing it by
 * hand; billing writes it only through `applyPackage` and `revokePackage` here, and never lowers
 * or takes a package whose latest decision an administrator wrote. A lower package deletes,
 * hides and unpublishes nothing, and no package grants an identity or Halal badge.
 *
 * Every caller locks the account's row first (`lockAccount`), then billing rows, then
 * `account_package`: the same order the manual assignment uses.
 */
export type Db = Pick<PoolClient, "query">;
/** How an event or a read ended: what the inbox row records. */
export type Outcome = { status: "processed" | "ignored" | "held"; outcome: string | null };
export const processed: Outcome = { status: "processed", outcome: null };
export function held(outcome: string): Outcome {
  return { status: "held", outcome };
}

export const liveStatuses: readonly SubscriptionStatus[] = [
  "pending",
  "active",
  "past_due",
  "on_hold",
  "paused",
];

export type OrderRow = {
  id: string;
  user_id: string;
  mode: BillingMode;
  package: PackageId;
  product_id: string;
  amount_minor: number;
  trial_days: number;
  status: "created" | "open" | "paid" | "failed" | "abandoned" | "held";
  dodo_session_id: string | null;
  dodo_payment_id: string | null;
  dodo_subscription_id: string | null;
  last_verified_at: Date | null;
  created_at: Date;
};
export const orderColumns =
  "id, user_id, mode, package, product_id, amount_minor, trial_days, status, dodo_session_id, dodo_payment_id, dodo_subscription_id, last_verified_at, created_at";

export type SubscriptionRow = {
  id: string;
  user_id: string;
  mode: BillingMode;
  dodo_subscription_id: string;
  order_id: string;
  package: PackageId;
  product_id: string;
  status: SubscriptionStatus;
  trial: boolean;
  cancel_at_period_end: boolean;
  paid_through: Date | null;
  granted: boolean;
  refund_revoked_at: Date | null;
  scheduled_package: PackageId | null;
  scheduled_effective_at: Date | null;
  last_event_at: Date;
};
export const subscriptionColumns =
  "id, user_id, mode, dodo_subscription_id, order_id, package, product_id, status, trial, cancel_at_period_end, paid_through, granted, refund_revoked_at, scheduled_package, scheduled_effective_at, last_event_at";

/** The account's row lock: it fences every billing change and the manual package assignment. */
export async function lockAccount(client: Db, userId: string) {
  await client.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [userId]);
}

export async function readOrder(client: Db, id: string, lock = false): Promise<OrderRow | null> {
  const result = await client.query<OrderRow>(
    `SELECT ${orderColumns} FROM billing_order WHERE id=$1${lock ? " FOR UPDATE" : ""}`,
    [id],
  );
  return result.rows[0] ?? null;
}
export async function readSubscriptionRow(
  client: Db,
  id: string,
  lock = false,
): Promise<SubscriptionRow | null> {
  const result = await client.query<SubscriptionRow>(
    `SELECT ${subscriptionColumns} FROM billing_subscription WHERE id=$1${lock ? " FOR UPDATE" : ""}`,
    [id],
  );
  return result.rows[0] ?? null;
}

/**
 * Whether the account already has a subscription that stands in the way of this one: another
 * live one in the same mode, or another one made from the same order.
 */
export async function subscriptionConflict(
  client: Db,
  input: { userId: string; mode: BillingMode; orderId: string; exceptId: string | null },
  live: boolean,
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM billing_subscription
      WHERE ($4::uuid IS NULL OR id<>$4::uuid)
        AND (order_id=$3::uuid OR ($5::boolean AND user_id=$1 AND mode=$2 AND status=ANY($6::text[]))) LIMIT 1`,
    [input.userId, input.mode, input.orderId, input.exceptId, live, liveStatuses],
  );
  return (result.rowCount ?? 0) > 0;
}

/** The row of a subscription first heard of through a payment: nothing is known but its order. */
export async function insertSubscription(
  client: Db,
  order: OrderRow,
  dodoSubscriptionId: string,
  eventAt: Date,
): Promise<SubscriptionRow> {
  const result = await client.query<SubscriptionRow>(
    `INSERT INTO billing_subscription
       (id, user_id, mode, dodo_subscription_id, order_id, package, product_id, status, last_event_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',$8) RETURNING ${subscriptionColumns}`,
    [
      randomUUID(),
      order.user_id,
      order.mode,
      dodoSubscriptionId,
      order.id,
      order.package,
      order.product_id,
      eventAt,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new Error("Subscription row was not written.");
  return row;
}

type Held = { package: PackageId; version: number };
async function heldPackage(client: Db, userId: string): Promise<Held & { own: string | null }> {
  await lockAccount(client, userId);
  const held = (
    await client.query<Held>(
      "SELECT package, version FROM account_package WHERE user_id=$1 FOR UPDATE",
      [userId],
    )
  ).rows[0] ?? { package: "basic" as const, version: 0 };
  const latest = (
    await client.query<{ billing_subscription_id: string | null }>(
      `SELECT billing_subscription_id FROM account_package_decision
        WHERE user_id=$1 ORDER BY result_version DESC LIMIT 1`,
      [userId],
    )
  ).rows[0];
  return { ...held, own: latest?.billing_subscription_id ?? null };
}
async function writePackage(
  client: Db,
  sub: SubscriptionRow,
  held: Held,
  next: PackageId,
  reason: string,
) {
  const version = held.version + 1;
  await client.query(
    `INSERT INTO account_package(user_id,package,version) VALUES($1,$2,$3)
     ON CONFLICT(user_id) DO UPDATE SET package=EXCLUDED.package,version=EXCLUDED.version,updated_at=now()`,
    [sub.user_id, next, version],
  );
  await client.query(
    `INSERT INTO account_package_decision
       (user_id,result_version,previous_package,package,actor_user_id,reason,billing_subscription_id)
     VALUES($1,$2,$3,$4,NULL,$5,$6)`,
    [sub.user_id, version, held.package, next, reason, sub.id],
  );
}

/**
 * Gives the subscription's package. It raises whatever the account holds; it lowers only a
 * package this same subscription gave (a change of package that Dodo has reported).
 */
export async function applyPackage(client: Db, sub: SubscriptionRow) {
  const held = await heldPackage(client, sub.user_id);
  await client.query(
    "UPDATE billing_subscription SET granted=true, updated_at=now() WHERE id=$1 AND NOT granted",
    [sub.id],
  );
  const name = packageName(sub.package);
  if (packageRank(sub.package) > packageRank(held.package))
    await writePackage(client, sub, held, sub.package, `Dodo: plaćena članarina ${name}.`);
  else if (packageRank(sub.package) < packageRank(held.package) && held.own === sub.id)
    await writePackage(client, sub, held, sub.package, `Dodo: članarina promijenjena na ${name}.`);
}

/** Takes the package back to Basic, only when this subscription's decision is the latest one. */
export async function revokePackage(client: Db, sub: SubscriptionRow, reason: string) {
  const held = await heldPackage(client, sub.user_id);
  await client.query(
    "UPDATE billing_subscription SET granted=false, updated_at=now() WHERE id=$1",
    [sub.id],
  );
  if (held.package !== "basic" && held.own === sub.id)
    await writePackage(client, sub, held, "basic", reason);
}

/** The only place entitlement is decided. */
export async function settleSubscription(
  client: Db,
  config: BillingConfig,
  subscriptionId: string,
  now: Date,
) {
  const owner = (
    await client.query<{ user_id: string }>(
      "SELECT user_id FROM billing_subscription WHERE id=$1",
      [subscriptionId],
    )
  ).rows[0];
  if (!owner) return;
  await lockAccount(client, owner.user_id);
  const sub = await readSubscriptionRow(client, subscriptionId, true);
  if (!sub) return;
  // A live subscription is never judged by a test configuration: switching the flag to test,
  // even for one sweep, must not take a paying member's package.
  if (sub.mode === "live" && config.mode === "test") return;
  const proven =
    sub.trial ||
    ((
      await client.query(
        "SELECT 1 FROM billing_payment WHERE subscription_id=$1 AND status='succeeded' LIMIT 1",
        [sub.id],
      )
    ).rowCount ?? 0) > 0;
  const entitled =
    proven &&
    sub.refund_revoked_at === null &&
    sub.mode === config.mode &&
    sub.status !== "failed" &&
    (sub.status === "active" ||
      sub.status === "past_due" ||
      (sub.paid_through !== null && sub.paid_through.getTime() > now.getTime()));
  if (entitled) return applyPackage(client, sub);
  if (!sub.granted) return;
  const name = packageName(sub.package);
  const reason =
    sub.mode !== config.mode && sub.mode === "test"
      ? "Dodo: testna članarina je isključena."
      : sub.refund_revoked_at !== null
        ? `Dodo: uplata za članarinu ${name} je vraćena.`
        : `Dodo: članarina ${name} je istekla.`;
  await revokePackage(client, sub, reason);
}

/**
 * Stores what Dodo says about a subscription: from a subscription event, from the verification
 * of an order, and after every call that changes a subscription. `subscription` is null when the
 * event is the first the app hears of it; the order it was bought with is then required.
 */
export async function applySubscriptionSnapshot(
  client: Db,
  config: BillingConfig,
  refs: { order: OrderRow | null; subscription: SubscriptionRow | null },
  data: DodoSubscription,
  eventAt: Date,
  now: Date,
): Promise<Outcome> {
  let sub = refs.subscription;
  // A row first written by a payment is still `pending` and has heard nothing of the
  // subscription itself, so any snapshot is news to it, even one dated before that payment.
  if (sub && sub.status !== "pending" && eventAt.getTime() < sub.last_event_at.getTime())
    return { status: "ignored", outcome: "stale" };
  const order = sub ? await readOrder(client, sub.order_id) : refs.order;
  if (!order) throw new Error("Subscription without its order.");
  const pkg = packageOfProduct(config, data.productId);
  if (!pkg) return held("product_mismatch");
  // A subscription first heard of must be for the package its order was made for.
  if (!sub && pkg !== order.package) return held("product_mismatch");
  if (
    await subscriptionConflict(
      client,
      { userId: order.user_id, mode: order.mode, orderId: order.id, exceptId: sub?.id ?? null },
      liveStatuses.includes(data.status),
    )
  )
    return held("second_subscription");
  if (!sub) sub = await insertSubscription(client, order, data.subscriptionId, eventAt);

  const scheduledPackage = data.scheduledChange
    ? packageOfProduct(config, data.scheduledChange.productId)
    : null;
  const scheduled =
    data.scheduledChange && scheduledPackage && scheduledPackage !== pkg
      ? { package: scheduledPackage, at: data.scheduledChange.effectiveAt }
      : null;
  const trial = order.trial_days > 0;
  await client.query(
    `UPDATE billing_subscription SET status=$2, cancel_at_period_end=$3, cancelled_at=$4,
       last_event_at=$5, trial=$6, product_id=$7, package=$8, scheduled_package=$9,
       scheduled_effective_at=$10, updated_at=now() WHERE id=$1`,
    [
      sub.id,
      data.status,
      data.cancelAtNextBillingDate,
      data.cancelledAt,
      eventAt,
      trial,
      data.productId,
      pkg,
      scheduled?.package ?? null,
      scheduled?.at ?? null,
    ],
  );
  // Only an active subscription's next billing date is paid time ahead. On hold, past due,
  // cancelled, failed or expired, the date says when Dodo would try or would have charged.
  if (data.status === "active" && data.nextBillingDate.getTime() > now.getTime()) {
    await client.query("UPDATE billing_subscription SET paid_through=$2 WHERE id=$1", [
      sub.id,
      data.nextBillingDate,
    ]);
    const moved = await client.query(
      `UPDATE billing_period SET ends_at=$2::timestamptz WHERE subscription_id=$1 AND starts_at<$2::timestamptz
         AND sequence=(SELECT max(sequence) FROM billing_period WHERE subscription_id=$1)`,
      [sub.id, data.nextBillingDate],
    );
    if (trial && !moved.rowCount && eventAt.getTime() < data.nextBillingDate.getTime())
      await client.query(
        `INSERT INTO billing_period(subscription_id, sequence, kind, starts_at, ends_at)
         SELECT $1::uuid, 1, 'trial', $2::timestamptz, $3::timestamptz
          WHERE NOT EXISTS (SELECT 1 FROM billing_period WHERE subscription_id=$1::uuid)`,
        [sub.id, eventAt, data.nextBillingDate],
      );
  }
  if (data.status === "failed")
    await client.query(
      "UPDATE billing_order SET status='failed', updated_at=now() WHERE id=$1 AND status='open'",
      [order.id],
    );
  await settleSubscription(client, config, sub.id, now);
  return processed;
}
