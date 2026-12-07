import type { CreditPackId } from "../../lib/credits";
import type { BillingConfig, BillingMode } from "./config";
import type { DodoPayment, DodoRefund } from "./dodo";
import { type Db, held, lockAccount, type Outcome, processed } from "./subscriptions";

/**
 * What Dodo's word does to an order of Ahi credits (migration 0084): the only place credits are
 * given or taken back. It is fed by a signed event (webhook.ts) or by a payment read from Dodo
 * with the API key (credits.ts); nothing a browser sends reaches it.
 *
 * A balance is the sum of `credit_ledger.delta` for the account in the current mode. A refund
 * takes credits back even when they are already spent, so a balance may go below zero; spending
 * is refused while the balance is not enough.
 */
export type CreditOrderRow = {
  id: string;
  user_id: string;
  mode: BillingMode;
  pack: CreditPackId;
  credits: number;
  amount_minor: number;
  status: "created" | "open" | "paid" | "failed" | "abandoned" | "refunded" | "held";
  dodo_session_id: string | null;
  dodo_payment_id: string | null;
  checkout_url: string | null;
  created_at: Date;
};
export const creditOrderColumns =
  "id, user_id, mode, pack, credits, amount_minor, status, dodo_session_id, dodo_payment_id, checkout_url, created_at";

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * The credit order an event speaks of, in this mode: by the order id its checkout carried in its
 * metadata, then by the checkout session, then by the payment that paid it. The account's row is
 * locked before the order is read for change.
 */
export async function findCreditOrder(
  client: Db,
  config: BillingConfig,
  keys: { orderId?: string | null; sessionId?: string | null; paymentId?: string | null },
): Promise<CreditOrderRow | null> {
  const by = async (column: "id" | "dodo_session_id" | "dodo_payment_id", value: string) =>
    (
      await client.query<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM credit_order WHERE mode=$1 AND ${column}=$2`,
        [config.mode, value],
      )
    ).rows[0];
  let found: { id: string; user_id: string } | undefined;
  if (keys.orderId && uuidPattern.test(keys.orderId)) found = await by("id", keys.orderId);
  if (!found && keys.sessionId) found = await by("dodo_session_id", keys.sessionId);
  if (!found && keys.paymentId) found = await by("dodo_payment_id", keys.paymentId);
  if (!found) return null;
  await lockAccount(client, found.user_id);
  return (
    (
      await client.query<CreditOrderRow>(
        `SELECT ${creditOrderColumns} FROM credit_order WHERE id=$1 FOR UPDATE`,
        [found.id],
      )
    ).rows[0] ?? null
  );
}

/**
 * Records one payment of a credit order as Dodo describes it. Credits are given once, in the
 * caller's transaction together with the order becoming paid, and only when the payment is in
 * EUR, of the pack's amount, for the pack's one product and not a subscription's; anything else
 * is held for the administration and gives nothing. `order` is locked by `findCreditOrder`.
 */
export async function recordCreditPayment(
  client: Db,
  config: BillingConfig,
  order: CreditOrderRow,
  payment: DodoPayment,
): Promise<Outcome> {
  const status = payment.status;
  if (status !== "succeeded" && status !== "failed" && status !== "cancelled")
    return { status: "ignored", outcome: "ignored" };
  // The same payment again (a second delivery, the webhook after the return page): done already.
  if (order.dodo_payment_id === payment.paymentId) return processed;
  if (status !== "succeeded") {
    // A later word about another payment changes nothing for an order that is not waiting.
    await client.query(
      "UPDATE credit_order SET status='failed', updated_at=now() WHERE id=$1 AND status='open'",
      [order.id],
    );
    return processed;
  }
  // A paid order stays as it is: a second payment for it is held on its own and gives nothing.
  if (order.dodo_payment_id !== null) return held("second_payment");

  const cart = payment.productCart;
  let reason: string | null = null;
  if (payment.currency !== "EUR") reason = "currency_mismatch";
  else if (payment.totalAmount !== order.amount_minor) reason = "amount_mismatch";
  // The product is proven by the cart when Dodo sends one. Dodo has also sent payments with no
  // cart (docs/handover/DODO-PRIPREMA.md, 5. 12.): then only a payment from the checkout session
  // this order opened counts, since we created that session with the pack's one product.
  else if (
    payment.subscriptionId !== null ||
    !config.creditProducts ||
    (cart === null
      ? !order.dodo_session_id || payment.checkoutSessionId !== order.dodo_session_id
      : cart.length !== 1 ||
        cart[0]?.quantity !== 1 ||
        cart[0]?.productId !== config.creditProducts[order.pack])
  )
    reason = "product_mismatch";
  if (reason) {
    await client.query(
      "UPDATE credit_order SET status='held', hold_reason=$2, updated_at=now() WHERE id=$1",
      [order.id, reason],
    );
    return held(reason);
  }
  await client.query(
    `UPDATE credit_order SET status='paid', hold_reason=NULL, dodo_payment_id=$2, updated_at=now()
      WHERE id=$1`,
    [order.id, payment.paymentId],
  );
  // No ON CONFLICT: a second purchase entry for the order is an error that undoes everything.
  await client.query(
    `INSERT INTO credit_ledger(user_id, mode, kind, delta, order_id, entry_key)
     VALUES ($1,$2,'purchase',$3,$4,$5)`,
    [order.user_id, order.mode, order.credits, order.id, `purchase:${order.id}`],
  );
  return processed;
}

/**
 * Records one succeeded refund of a paid credit order: the refunded share of the pack's credits
 * is taken back, rounded up against the member and never more than the pack held; once all of
 * them are taken the order is `refunded`. One ledger entry per Dodo refund.
 */
export async function recordCreditRefund(
  client: Db,
  order: CreditOrderRow,
  refund: DodoRefund,
): Promise<Outcome> {
  if (refund.status !== "succeeded" || order.status !== "paid") return processed;
  if (refund.currency !== null && refund.currency !== "EUR") return held("currency_mismatch");
  if (refund.amount === null || refund.amount <= 0) return processed;
  const key = `refund:${refund.refundId}`;
  const seen = await client.query("SELECT 1 FROM credit_ledger WHERE mode=$1 AND entry_key=$2", [
    order.mode,
    key,
  ]);
  if (seen.rowCount) return processed;
  const taken =
    (
      await client.query<{ taken: number }>(
        `SELECT COALESCE(-sum(delta),0)::integer AS taken FROM credit_ledger
          WHERE order_id=$1 AND kind='refund'`,
        [order.id],
      )
    ).rows[0]?.taken ?? 0;
  const take = Math.min(
    order.credits - taken,
    Math.ceil((order.credits * refund.amount) / order.amount_minor),
  );
  if (take <= 0) return processed;
  await client.query(
    `INSERT INTO credit_ledger(user_id, mode, kind, delta, order_id, entry_key)
     VALUES ($1,$2,'refund',$3,$4,$5)`,
    [order.user_id, order.mode, -take, order.id, key],
  );
  if (taken + take >= order.credits)
    await client.query("UPDATE credit_order SET status='refunded', updated_at=now() WHERE id=$1", [
      order.id,
    ]);
  return processed;
}
