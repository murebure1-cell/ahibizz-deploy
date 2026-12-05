import type { Pool, PoolClient } from "pg";
import type { PackageId } from "../../lib/packages";
import { AccountAccessError } from "../auth/accounts";
import type { BillingConfig } from "./config";
import type { DodoClient, DodoPayment, DodoSubscription } from "./dodo";
import {
  applySubscriptionSnapshot,
  lockAccount,
  type OrderRow,
  orderColumns,
  readOrder,
  readSubscriptionRow,
} from "./subscriptions";
import { recordPayment } from "./webhook";

/**
 * The verification of an order (the sweeper uses it; the payment page and the return page will).
 * Nothing a browser sends marks an order paid: the checkout session and its payment are read
 * from Dodo with the API key and recorded by the same `recordPayment` the webhook uses.
 */
export type OrderState = {
  orderId: string;
  package: PackageId;
  state: "pending" | "paid" | "failed" | "held";
  paidThrough: string | null;
};

export async function billingTransaction<T>(
  pool: Pool,
  body: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    try {
      await client.query("SET LOCAL lock_timeout = '2s'");
      const result = await body(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    client.release();
  }
}

async function orderState(client: Pick<PoolClient, "query">, order: OrderRow): Promise<OrderState> {
  let state: OrderState["state"] = "pending";
  if (order.status === "paid") state = "paid";
  else if (order.status === "held") state = "held";
  else if (order.status === "failed") state = "failed";
  else {
    const latest = (
      await client.query<{ status: string }>(
        "SELECT status FROM billing_payment WHERE order_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1",
        [order.id],
      )
    ).rows[0];
    if (latest?.status === "failed" || latest?.status === "cancelled") state = "failed";
  }
  const paid = (
    await client.query<{ paid_through: Date | null }>(
      "SELECT paid_through FROM billing_subscription WHERE order_id=$1",
      [order.id],
    )
  ).rows[0];
  return {
    orderId: order.id,
    package: order.package,
    state,
    paidThrough: paid?.paid_through ? paid.paid_through.toISOString() : null,
  };
}

/** One check with Dodo at most every ten seconds per order. */
export const verifyThrottleSeconds = 10;

export async function verifyOrder(
  deps: { pool: Pool; config: BillingConfig; dodo: DodoClient },
  orderId: string,
  userId: string,
  now: Date = new Date(),
): Promise<OrderState> {
  const { pool, config, dodo } = deps;
  const first = await billingTransaction(pool, async (client) => {
    const order = (
      await client.query<OrderRow>(
        `SELECT ${orderColumns} FROM billing_order WHERE id=$1 AND user_id=$2`,
        [orderId, userId],
      )
    ).rows[0];
    if (!order) throw new AccountAccessError(404, "NOT_FOUND");
    if (
      order.mode !== config.mode ||
      order.dodo_session_id === null ||
      !["open", "failed", "abandoned"].includes(order.status)
    )
      return { order, check: false };
    // The claim is one statement, so two readers at once ask Dodo once.
    const claimed = await client.query(
      `UPDATE billing_order SET last_verified_at=$2::timestamptz WHERE id=$1
          AND (last_verified_at IS NULL
               OR last_verified_at <= $2::timestamptz - make_interval(secs => $3::integer))`,
      [order.id, now, verifyThrottleSeconds],
    );
    return { order, check: (claimed.rowCount ?? 0) > 0 };
  });
  let payment: DodoPayment | null = null;
  let snapshot: DodoSubscription | null = null;
  if (first.check && first.order.dodo_session_id) {
    const checkout = await dodo.readCheckout(first.order.dodo_session_id);
    if (checkout.paymentId) {
      payment = await dodo.readPayment(checkout.paymentId);
      if (payment.subscriptionId) {
        const stored = await pool.query(
          "SELECT 1 FROM billing_subscription WHERE mode=$1 AND dodo_subscription_id=$2",
          [config.mode, payment.subscriptionId],
        );
        if (!stored.rowCount) snapshot = await dodo.readSubscription(payment.subscriptionId);
      }
    }
  }
  return billingTransaction(pool, async (client) => {
    await lockAccount(client, userId);
    const order = await readOrder(client, orderId, true);
    if (!order || order.user_id !== userId) throw new AccountAccessError(404, "NOT_FOUND");
    if (payment) {
      const subscriptionOf = async () => {
        if (!payment?.subscriptionId) return null;
        const row = (
          await client.query<{ id: string }>(
            "SELECT id FROM billing_subscription WHERE mode=$1 AND dodo_subscription_id=$2 AND order_id=$3",
            [config.mode, payment.subscriptionId, order.id],
          )
        ).rows[0];
        return row ? readSubscriptionRow(client, row.id, true) : null;
      };
      await recordPayment(
        client,
        config,
        { order, subscription: await subscriptionOf() },
        payment,
        now,
        now,
      );
      if (snapshot)
        await applySubscriptionSnapshot(
          client,
          config,
          { order, subscription: await subscriptionOf() },
          snapshot,
          now,
          now,
        );
    }
    const current = await readOrder(client, orderId);
    return orderState(client, current ?? order);
  });
}
