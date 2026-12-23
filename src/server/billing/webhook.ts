import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { type PackageId, packageMonthlyChargeEurCents } from "../../lib/packages";
import type { BillingConfig } from "./config";
import { findCreditOrder, recordCreditPayment, recordCreditRefund } from "./credit-payments";
import {
  createDodoClient,
  type DodoClient,
  DodoError,
  type DodoPayment,
  type DodoRefund,
  parsePayment,
  parseRefund,
  parseSubscription,
} from "./dodo";
import { verifyWebhook, webhookBodyLimit } from "./signature";
import {
  applySubscriptionSnapshot,
  type Db,
  held,
  insertSubscription,
  lockAccount,
  type OrderRow,
  type Outcome,
  processed,
  readOrder,
  readSubscriptionRow,
  type SubscriptionRow,
  settleSubscription,
  subscriptionConflict,
} from "./subscriptions";

/**
 * Dodo's signed webhook and its durable inbox (migration 0079, table billing_webhook_inbox).
 *
 * An event is stored first, once per `webhook-id`, and processed in its own transaction; whatever
 * fails stays `pending` and the worker tries again. Nothing a browser sends ever reaches these
 * functions: an order becomes paid only through `recordPayment`, fed by a signed event or by a
 * payment read from Dodo with the API key.
 */
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ignored: Outcome = { status: "ignored", outcome: "ignored" };

export type Refs = { order: OrderRow | null; subscription: SubscriptionRow | null };

/**
 * The order and the subscription an event speaks of: by the order id the checkout carried in its
 * metadata, then (payments) by the checkout session, then by a subscription id already stored.
 * The account's row is locked before either row is read for change.
 */
export async function findReferences(
  client: Db,
  config: BillingConfig,
  keys: { orderId?: string | null; sessionId?: string | null; subscriptionId?: string | null },
): Promise<Refs | null> {
  let orderId: string | null = null;
  let subscriptionId: string | null = null;
  let userId: string | null = null;
  if (keys.orderId && uuidPattern.test(keys.orderId)) {
    const row = (
      await client.query<{ id: string; user_id: string }>(
        "SELECT id, user_id FROM billing_order WHERE id=$1 AND mode=$2",
        [keys.orderId, config.mode],
      )
    ).rows[0];
    if (row) [orderId, userId] = [row.id, row.user_id];
  }
  if (!orderId && keys.sessionId) {
    const row = (
      await client.query<{ id: string; user_id: string }>(
        "SELECT id, user_id FROM billing_order WHERE mode=$1 AND dodo_session_id=$2",
        [config.mode, keys.sessionId],
      )
    ).rows[0];
    if (row) [orderId, userId] = [row.id, row.user_id];
  }
  // A stored subscription decides: its own order and its own account.
  const stored = async () => {
    if (!keys.subscriptionId) return;
    const row = (
      await client.query<{ id: string; user_id: string; order_id: string }>(
        "SELECT id, user_id, order_id FROM billing_subscription WHERE mode=$1 AND dodo_subscription_id=$2",
        [config.mode, keys.subscriptionId],
      )
    ).rows[0];
    if (row) [subscriptionId, orderId, userId] = [row.id, row.order_id, row.user_id];
  };
  await stored();
  if (!userId) return null;
  await lockAccount(client, userId);
  // The purchase's other event may have written the subscription while this one waited for the
  // lock; without a second look it would be taken for a second subscription and held.
  if (!subscriptionId) await stored();
  return {
    order: orderId ? await readOrder(client, orderId, true) : null,
    subscription: subscriptionId ? await readSubscriptionRow(client, subscriptionId, true) : null,
  };
}

type PaymentWrite = {
  status: "succeeded" | "failed" | "cancelled" | "held";
  holdReason: string | null;
  package: PackageId | null;
  userId: string;
  orderId: string | null;
  subscriptionId: string | null;
};
async function writePayment(
  client: Db,
  config: BillingConfig,
  payment: DodoPayment,
  write: PaymentWrite,
): Promise<string> {
  if (payment.totalAmount < 0 || !/^[A-Z]{3}$/.test(payment.currency))
    throw new Error("Payment amount or currency cannot be stored.");
  const settlementCurrency =
    payment.settlementCurrency && /^[A-Z]{3}$/.test(payment.settlementCurrency)
      ? payment.settlementCurrency
      : null;
  const result = await client.query<{ id: string }>(
    `INSERT INTO billing_payment
       (id, mode, dodo_payment_id, user_id, order_id, subscription_id, package, status, hold_reason,
        gross_minor, currency, tax_minor, settlement_minor, settlement_currency,
        settlement_tax_minor, charge_type, error_code, paid_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     ON CONFLICT (mode, dodo_payment_id) DO UPDATE SET
       user_id=EXCLUDED.user_id,
       order_id=COALESCE(EXCLUDED.order_id, billing_payment.order_id),
       subscription_id=COALESCE(EXCLUDED.subscription_id, billing_payment.subscription_id),
       package=EXCLUDED.package, status=EXCLUDED.status, hold_reason=EXCLUDED.hold_reason,
       gross_minor=EXCLUDED.gross_minor, currency=EXCLUDED.currency, tax_minor=EXCLUDED.tax_minor,
       settlement_minor=EXCLUDED.settlement_minor,
       settlement_currency=EXCLUDED.settlement_currency,
       settlement_tax_minor=EXCLUDED.settlement_tax_minor, charge_type=EXCLUDED.charge_type,
       error_code=EXCLUDED.error_code, paid_at=EXCLUDED.paid_at, updated_at=now()
     RETURNING id`,
    [
      randomUUID(),
      config.mode,
      payment.paymentId,
      write.userId,
      write.orderId,
      write.subscriptionId,
      write.package,
      write.status,
      write.holdReason,
      payment.totalAmount,
      payment.currency,
      payment.tax,
      payment.settlementAmount,
      settlementCurrency,
      payment.settlementTax,
      payment.chargeType?.slice(0, 30) ?? null,
      payment.errorCode?.slice(0, 80) ?? null,
      write.status === "succeeded" ? payment.createdAt : null,
    ],
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Payment row was not written.");
  return id;
}

/**
 * Records one payment as Dodo describes it, from a payment event or from the verification of an
 * order. A succeeded payment grants only when its currency, its amount and its product are the
 * ones of the package it pays for; anything else is held for the administration and grants
 * nothing.
 */
export async function recordPayment(
  client: Db,
  config: BillingConfig,
  refs: Refs,
  payment: DodoPayment,
  eventAt: Date,
  now: Date,
): Promise<Outcome> {
  const status = payment.status;
  if (status !== "succeeded" && status !== "failed" && status !== "cancelled") return ignored;
  const { order } = refs;
  let subscription = refs.subscription;
  const userId = order?.user_id ?? subscription?.user_id;
  if (!userId) throw new Error("Payment without an account.");

  await client.query(
    `INSERT INTO billing_customer(user_id, mode, dodo_customer_id)
     SELECT $1::text, $2::text, $3::text
      WHERE EXISTS (SELECT 1 FROM auth_user WHERE id=$1::text AND erased_at IS NULL)
     ON CONFLICT DO NOTHING`,
    [userId, config.mode, payment.customerId],
  );
  const existing = (
    await client.query<{ status: string }>(
      "SELECT status FROM billing_payment WHERE mode=$1 AND dodo_payment_id=$2 FOR UPDATE",
      [config.mode, payment.paymentId],
    )
  ).rows[0];
  // The payment belongs to the order's own checkout while the order has no paid payment yet,
  // or when it is that payment.
  const ofOrder =
    order !== null &&
    (order.dodo_payment_id === null || order.dodo_payment_id === payment.paymentId);
  const base = {
    userId,
    orderId: ofOrder && order ? order.id : null,
    subscriptionId: subscription?.id ?? null,
  };

  if (status !== "succeeded") {
    // A later word about a payment already recorded as succeeded or held changes nothing.
    if (existing && existing.status !== "failed" && existing.status !== "cancelled")
      return processed;
    await writePayment(client, config, payment, {
      ...base,
      status,
      holdReason: null,
      package: null,
    });
    if (ofOrder && order?.status === "open")
      await client.query(
        "UPDATE billing_order SET status='failed', updated_at=now() WHERE id=$1 AND status='open'",
        [order.id],
      );
    return processed;
  }
  if (existing?.status === "succeeded") {
    if (subscription) await settleSubscription(client, config, subscription.id, now);
    return processed;
  }

  let pkg: PackageId | null = null;
  let scheduledNow = false;
  if (
    ofOrder &&
    order &&
    (payment.totalAmount === order.amount_minor ||
      (payment.totalAmount === 0 && order.trial_days > 0))
  )
    pkg = order.package;
  // Not the order's own payment, but the subscription is already known (a renewal, or a trial with
  // no payment yet, then a change of package): the subscription's own packages decide, at today's
  // price or at the one it was bought for, which Dodo keeps charging after a change of prices.
  else if (subscription) {
    if (
      payment.totalAmount === packageMonthlyChargeEurCents(subscription.package) ||
      (order?.package === subscription.package && payment.totalAmount === order.amount_minor)
    )
      pkg = subscription.package;
    else if (
      subscription.scheduled_package &&
      payment.totalAmount === packageMonthlyChargeEurCents(subscription.scheduled_package)
    ) {
      pkg = subscription.scheduled_package;
      scheduledNow = true;
    }
  }
  const cart = payment.productCart;
  let reason: string | null = null;
  if (payment.currency !== "EUR") reason = "currency_mismatch";
  else if (!pkg) reason = "amount_mismatch";
  else if (
    cart &&
    cart.length > 0 &&
    (cart.length !== 1 || cart[0]?.quantity !== 1 || cart[0]?.productId !== config.products[pkg])
  )
    reason = "product_mismatch";
  // A payment that names no subscription is not a payment of one of the three products.
  else if (!subscription && !payment.subscriptionId) reason = "product_mismatch";
  else if (
    !subscription &&
    order &&
    (await subscriptionConflict(
      client,
      { userId, mode: config.mode, orderId: order.id, exceptId: null },
      true,
    ))
  )
    reason = "second_subscription";

  if (reason || !pkg) {
    const holdReason = reason ?? "amount_mismatch";
    await writePayment(client, config, payment, {
      ...base,
      status: "held",
      holdReason,
      package: null,
    });
    if (ofOrder && order && order.status !== "paid")
      await client.query(
        "UPDATE billing_order SET status='held', hold_reason=$2, updated_at=now() WHERE id=$1",
        [order.id, holdReason],
      );
    return held(holdReason);
  }

  if (!subscription) {
    if (!order || !payment.subscriptionId) throw new Error("Payment without a subscription.");
    subscription = await insertSubscription(client, order, payment.subscriptionId, eventAt);
  }
  const paymentRow = await writePayment(client, config, payment, {
    ...base,
    subscriptionId: subscription.id,
    status: "succeeded",
    holdReason: null,
    package: pkg,
  });
  if (ofOrder && order && order.status !== "paid")
    // An order whose checkout answer was lost has no session and keeps its state; the payment
    // and the subscription are stored with it all the same.
    await client.query(
      `UPDATE billing_order SET
         status=CASE WHEN dodo_session_id IS NULL THEN status ELSE 'paid' END,
         hold_reason=CASE WHEN dodo_session_id IS NULL THEN hold_reason ELSE NULL END,
         dodo_payment_id=$2, dodo_subscription_id=$3, updated_at=now() WHERE id=$1`,
      [order.id, payment.paymentId, payment.subscriptionId ?? subscription.dodo_subscription_id],
    );
  if (scheduledNow)
    await client.query(
      `UPDATE billing_subscription SET package=$2, product_id=$3, scheduled_package=NULL,
         scheduled_effective_at=NULL, updated_at=now() WHERE id=$1`,
      [subscription.id, pkg, config.products[pkg]],
    );
  if (payment.totalAmount > 0) {
    await client.query(
      `INSERT INTO billing_period(subscription_id, sequence, kind, payment_id, starts_at, ends_at)
       SELECT $1::uuid, COALESCE(max(sequence),0)+1, 'paid', $2::uuid, $3::timestamptz,
              $3::timestamptz + interval '1 month'
         FROM billing_period WHERE subscription_id=$1::uuid
       ON CONFLICT (payment_id) DO NOTHING`,
      [subscription.id, paymentRow, payment.createdAt],
    );
    await client.query(
      `UPDATE billing_subscription SET paid_through=GREATEST(COALESCE(paid_through,
         $2::timestamptz + interval '1 month'), $2::timestamptz + interval '1 month')
       WHERE id=$1`,
      [subscription.id, payment.createdAt],
    );
  }
  // Dodo's brand may come capitalised ("Visa"); it is kept in lower case.
  const network = payment.cardNetwork?.trim().toLowerCase() ?? null;
  // Dodo may name no brand (seen for its Mastercard test card): the last four stand alone.
  const brand = network !== null && /^[a-z_]{1,30}$/.test(network) ? network : null;
  const card = payment.cardLastFour !== null && /^[0-9]{4}$/.test(payment.cardLastFour);
  await client.query(
    `UPDATE billing_subscription SET refund_revoked_at=NULL,
       card_network=CASE WHEN $2::boolean THEN $3::text ELSE card_network END,
       card_last4=CASE WHEN $2::boolean THEN $4::text ELSE card_last4 END, updated_at=now() WHERE id=$1`,
    [subscription.id, card, brand, payment.cardLastFour],
  );
  await settleSubscription(client, config, subscription.id, now);
  return processed;
}

type StoredPayment = {
  id: string;
  user_id: string | null;
  subscription_id: string | null;
  status: string;
  gross_minor: number;
};
/** The stored payment a refund or a dispute speaks of, with its account's row locked first. */
async function storedPayment(
  client: Db,
  config: BillingConfig,
  dodoPaymentId: string,
): Promise<StoredPayment | null> {
  const select =
    "SELECT id, user_id, subscription_id, status, gross_minor FROM billing_payment WHERE mode=$1 AND dodo_payment_id=$2";
  const found = (await client.query<StoredPayment>(select, [config.mode, dodoPaymentId])).rows[0];
  if (!found) return null;
  if (found.user_id) await lockAccount(client, found.user_id);
  return (
    (await client.query<StoredPayment>(`${select} FOR UPDATE`, [config.mode, dodoPaymentId]))
      .rows[0] ?? null
  );
}

async function recordRefund(
  client: Db,
  config: BillingConfig,
  refund: DodoRefund,
  now: Date,
): Promise<Outcome | null> {
  const payment = await storedPayment(client, config, refund.paymentId);
  if (!payment) return null;
  await client.query(
    `INSERT INTO billing_refund(id, mode, dodo_refund_id, payment_id, status, amount_minor, currency, is_partial)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (mode, dodo_refund_id) DO UPDATE SET status=EXCLUDED.status,
       amount_minor=EXCLUDED.amount_minor, currency=EXCLUDED.currency, is_partial=EXCLUDED.is_partial`,
    [
      randomUUID(),
      config.mode,
      refund.refundId,
      payment.id,
      refund.status,
      refund.amount !== null && refund.amount >= 0 ? refund.amount : null,
      refund.currency,
      refund.isPartial,
    ],
  );
  const refunded =
    (
      await client.query<{ total: number }>(
        `UPDATE billing_payment SET updated_at=now(), refunded_minor=(
           SELECT COALESCE(sum(amount_minor),0)::integer FROM billing_refund
            WHERE payment_id=$1 AND status='succeeded')
         WHERE id=$1 RETURNING refunded_minor AS total`,
        [payment.id],
      )
    ).rows[0]?.total ?? 0;
  if (
    refund.status !== "succeeded" ||
    payment.status !== "succeeded" ||
    !payment.subscription_id ||
    refunded < payment.gross_minor
  )
    return processed;
  const latest = (
    await client.query<{ id: string }>(
      `SELECT id FROM billing_payment WHERE subscription_id=$1 AND status='succeeded'
        ORDER BY paid_at DESC NULLS LAST, created_at DESC LIMIT 1`,
      [payment.subscription_id],
    )
  ).rows[0];
  if (latest?.id !== payment.id) return processed;
  await client.query(
    "UPDATE billing_subscription SET refund_revoked_at=$2, updated_at=now() WHERE id=$1",
    [payment.subscription_id, now],
  );
  await settleSubscription(client, config, payment.subscription_id, now);
  return processed;
}

type InboxRow = { id: string; mode: string; event_type: string; event_at: Date; body: string };
/**
 * `outcome` null: the event cannot be applied yet and is tried again; after the last attempt it
 * is held with `waiting` as its outcome (an unknown reference unless said otherwise).
 */
type Dispatch = { outcome: Outcome | null; userId: string | null; waiting?: string };
export type PaymentReader = Pick<DodoClient, "readPayment">;

/** A field of the wrong type in an event: tried again, then held, never retried for ever. */
function readEvent<T>(parse: () => T): T | null {
  try {
    return parse();
  } catch (error) {
    if (error instanceof DodoError && error.code === "DODO_INVALID_RESPONSE") return null;
    throw error;
  }
}
const invalidEvent: Dispatch = { outcome: null, userId: null, waiting: "invalid_event" };

/**
 * The amount of a succeeded refund that the event did not carry, read from the payment at Dodo.
 * Null when Dodo does not say either: the refund is then never counted as nothing.
 */
async function refundAmount(dodo: PaymentReader, refund: DodoRefund): Promise<number | null> {
  try {
    const payment = await dodo.readPayment(refund.paymentId);
    for (const entry of payment.refunds) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as { refund_id?: unknown; amount?: unknown };
      if (
        item.refund_id === refund.refundId &&
        typeof item.amount === "number" &&
        Number.isSafeInteger(item.amount) &&
        item.amount >= 0
      )
        return item.amount;
    }
  } catch (error) {
    if (!(error instanceof DodoError)) throw error;
  }
  return null;
}

/** What one stored event does. */
async function dispatch(
  client: Db,
  config: BillingConfig,
  row: InboxRow,
  now: Date,
  dodo: PaymentReader,
): Promise<Dispatch> {
  let data: unknown;
  try {
    data = (JSON.parse(row.body) as { data?: unknown }).data;
  } catch {
    data = undefined;
  }
  // The body of an erased account's event was emptied; there is nothing left to apply.
  if (!data || typeof data !== "object" || Array.isArray(data))
    return { outcome: { status: "ignored", outcome: "emptied" }, userId: null };
  const type = row.event_type;
  if (type === "payment.succeeded" || type === "payment.failed" || type === "payment.cancelled") {
    const payment = readEvent(() => parsePayment(data));
    if (!payment) return invalidEvent;
    // A payment of an order of Ahi credits goes its own way; everything else is a membership's,
    // where a payment that names no subscription is still held.
    const credit = await findCreditOrder(client, config, {
      orderId: payment.metadata.ahibizz_credit_order_id,
      sessionId: payment.checkoutSessionId,
    });
    if (credit)
      return {
        outcome: await recordCreditPayment(client, config, credit, payment),
        userId: credit.user_id,
      };
    const refs = await findReferences(client, config, {
      orderId: payment.metadata.ahibizz_order_id,
      sessionId: payment.checkoutSessionId,
      subscriptionId: payment.subscriptionId,
    });
    if (!refs) return { outcome: null, userId: null };
    return {
      outcome: await recordPayment(client, config, refs, payment, row.event_at, now),
      userId: refs.order?.user_id ?? refs.subscription?.user_id ?? null,
    };
  }
  if (type.startsWith("subscription.")) {
    const known = [
      "active",
      "renewed",
      "updated",
      "plan_changed",
      "update_payment_method",
      "past_due",
      "on_hold",
      "cancelled",
      "expired",
      "failed",
    ];
    if (!known.includes(type.slice("subscription.".length)))
      return { outcome: ignored, userId: null };
    const subscription = readEvent(() => parseSubscription(data));
    if (!subscription) return invalidEvent;
    const refs = await findReferences(client, config, {
      orderId: subscription.metadata.ahibizz_order_id,
      subscriptionId: subscription.subscriptionId,
    });
    if (!refs) return { outcome: null, userId: null };
    return {
      outcome: await applySubscriptionSnapshot(
        client,
        config,
        refs,
        subscription,
        row.event_at,
        now,
      ),
      userId: refs.order?.user_id ?? refs.subscription?.user_id ?? null,
    };
  }
  if (type === "refund.succeeded" || type === "refund.failed") {
    const refund = readEvent(() => parseRefund(data));
    if (!refund) return invalidEvent;
    const userId = await paymentAccount(client, config, refund.paymentId);
    if (refund.status === "succeeded" && refund.amount === null) {
      refund.amount = await refundAmount(dodo, refund);
      if (refund.amount === null)
        return { outcome: null, userId, waiting: "refund_amount_unknown" };
    }
    return applyRefund(client, config, refund, now, userId);
  }
  if (type === "dispute.lost") {
    // A lost dispute takes the money back as a full refund would, so it takes back what the
    // payment gave: the credits of a pack, a membership's period. It is recorded as a refund
    // under the dispute's own id, so a repeated event is counted once.
    const { payment_id: paymentId, dispute_id: disputeId } = data as {
      payment_id?: unknown;
      dispute_id?: unknown;
    };
    if (
      typeof paymentId !== "string" ||
      typeof disputeId !== "string" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(disputeId)
    )
      return invalidEvent;
    const userId = await paymentAccount(client, config, paymentId);
    let paid: { amount: number; currency: string } | null = null;
    try {
      const payment = await dodo.readPayment(paymentId);
      paid = { amount: payment.totalAmount, currency: payment.currency };
    } catch (error) {
      if (!(error instanceof DodoError)) throw error;
    }
    if (!paid) return { outcome: null, userId, waiting: "refund_amount_unknown" };
    return applyRefund(
      client,
      config,
      {
        refundId: `dispute_${disputeId}`,
        paymentId,
        status: "succeeded",
        amount: paid.amount,
        currency: paid.currency,
        isPartial: false,
        createdAt: now,
      },
      now,
      userId,
    );
  }
  if (type === "dispute.opened") {
    const paymentId = (data as { payment_id?: unknown }).payment_id;
    if (typeof paymentId !== "string") return invalidEvent;
    // A disputed payment of Ahi credits is held for the administration, like a membership's.
    const credit = await findCreditOrder(client, config, { paymentId });
    if (credit) return { outcome: held("dispute"), userId: credit.user_id };
    const payment = await storedPayment(client, config, paymentId);
    if (!payment) return { outcome: null, userId: null };
    await client.query(
      "UPDATE billing_payment SET dispute_status='opened', updated_at=now() WHERE id=$1",
      [payment.id],
    );
    return { outcome: held("dispute"), userId: payment.user_id };
  }
  return { outcome: ignored, userId: null };
}
/** A refund, or a lost dispute counted as one, on a pack of credits or on a membership. */
async function applyRefund(
  client: Db,
  config: BillingConfig,
  refund: DodoRefund,
  now: Date,
  userId: string | null,
) {
  const credit = await findCreditOrder(client, config, { paymentId: refund.paymentId });
  if (credit)
    return { outcome: await recordCreditRefund(client, credit, refund), userId: credit.user_id };
  return { outcome: await recordRefund(client, config, refund, now), userId };
}
async function paymentAccount(client: Db, config: BillingConfig, dodoPaymentId: string) {
  return (
    (
      await client.query<{ user_id: string | null }>(
        `SELECT user_id FROM billing_payment WHERE mode=$1 AND dodo_payment_id=$2
         UNION ALL SELECT user_id FROM credit_order WHERE mode=$1 AND dodo_payment_id=$2`,
        [config.mode, dodoPaymentId],
      )
    ).rows[0]?.user_id ?? null
  );
}

/** How many times an event that cannot be applied yet is tried before it is held. */
export const unknownReferenceAttempts = 6;
/** How many times an event whose processing throws is tried before it is held. */
export const processingErrorAttempts = 12;

/**
 * Processes one stored event in one transaction. A row that is not pending, belongs to the other
 * mode, or is being processed elsewhere is left alone. When processing throws, everything it did
 * is rolled back, the row stays pending with a later next attempt, and the error is thrown on.
 */
export async function processInboxEvent(
  pool: Pool,
  config: BillingConfig,
  id: string,
  now: Date = new Date(),
  dodo: PaymentReader = createDodoClient(config),
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    try {
      await client.query("SET LOCAL lock_timeout = '2s'");
      const row = (
        await client.query<InboxRow>(
          `SELECT id, mode, event_type, event_at, body FROM billing_webhook_inbox
            WHERE id=$1 AND status='pending' AND mode=$2 FOR UPDATE SKIP LOCKED`,
          [id, config.mode],
        )
      ).rows[0];
      if (row) {
        const { outcome, userId, waiting } = await dispatch(client, config, row, now, dodo);
        if (outcome)
          await client.query(
            `UPDATE billing_webhook_inbox SET status=$2, outcome=$3, processed_at=$4::timestamptz,
               user_id=COALESCE($5::text, user_id) WHERE id=$1`,
            [id, outcome.status, outcome.outcome, now, userId],
          );
        else
          await client.query(
            `UPDATE billing_webhook_inbox SET attempts=attempts+1,
               next_attempt_at=$2::timestamptz + interval '30 seconds',
               status=CASE WHEN attempts+1 >= $3::integer THEN 'held' ELSE status END,
               outcome=CASE WHEN attempts+1 >= $3::integer THEN $4::text ELSE outcome END,
               user_id=COALESCE($5::text, user_id),
               processed_at=CASE WHEN attempts+1 >= $3::integer THEN $2::timestamptz ELSE processed_at END
             WHERE id=$1`,
            [id, now, unknownReferenceAttempts, waiting ?? "unknown_reference", userId],
          );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      await client.query(
        `UPDATE billing_webhook_inbox SET attempts=attempts+1,
           next_attempt_at=$2::timestamptz
             + make_interval(mins => LEAST(360, power(2, LEAST(attempts+1, 12)))::integer),
           -- An event that keeps failing is put before the administration, not tried for ever.
           status=CASE WHEN attempts+1 >= $3::integer THEN 'held' ELSE status END,
           outcome=CASE WHEN attempts+1 >= $3::integer THEN 'processing_error' ELSE outcome END,
           processed_at=CASE WHEN attempts+1 >= $3::integer THEN $2::timestamptz ELSE processed_at END
         WHERE id=$1 AND status='pending'`,
        [id, now, processingErrorAttempts],
      );
      throw error;
    }
  } finally {
    client.release();
  }
}

/** The ids of the pending events of this mode that are due, oldest first. */
export async function dueInboxEvents(
  pool: Pick<Pool, "query">,
  config: BillingConfig,
  limit: number,
  now: Date = new Date(),
): Promise<string[]> {
  const result = await pool.query<{ id: string }>(
    `SELECT id FROM billing_webhook_inbox WHERE status='pending' AND mode=$1
        AND next_attempt_at <= $2 ORDER BY next_attempt_at, id LIMIT $3`,
    [config.mode, now, limit],
  );
  return result.rows.map((row) => row.id);
}

export type WebhookReply =
  | { status: 200; body: { received: true; duplicate: boolean } }
  | { status: 400 | 401 | 413; body: { code: string } };

/**
 * Receives one webhook call: size, signature, envelope, then the inbox. A second delivery of the
 * same `webhook-id` with the same body is acknowledged and not processed again; with another
 * body it is refused. Whatever processing throws is swallowed: the row stays pending and Dodo
 * is told the event arrived.
 */
export async function receiveWebhook(
  deps: { pool: Pool; config: BillingConfig; dodo?: PaymentReader },
  headers: Headers,
  raw: Uint8Array,
  now: Date = new Date(),
): Promise<WebhookReply> {
  const { pool, config } = deps;
  if (raw.byteLength > webhookBodyLimit)
    return { status: 413, body: { code: "REQUEST_TOO_LARGE" } };
  const verified = verifyWebhook(config.webhookSecret, headers, raw, now.getTime());
  if (!verified.ok) return { status: verified.status, body: { code: verified.code } };
  const invalid = { status: 400, body: { code: "WEBHOOK_INVALID" } } as const;
  let body: string;
  let envelope: { type?: unknown; timestamp?: unknown; data?: unknown };
  try {
    body = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return invalid;
    envelope = parsed;
  } catch {
    return invalid;
  }
  const { type, timestamp, data } = envelope;
  const eventAt = typeof timestamp === "string" ? new Date(timestamp) : null;
  if (
    typeof type !== "string" ||
    type.length < 1 ||
    type.length > 80 ||
    typeof timestamp !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/.test(timestamp) ||
    !eventAt ||
    !Number.isFinite(eventAt.getTime()) ||
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  )
    return invalid;
  const hash = createHash("sha256").update(raw).digest("hex");
  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO billing_webhook_inbox(mode, event_id, event_type, event_at, body, body_sha256, next_attempt_at, received_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7::timestamptz,$7::timestamptz) ON CONFLICT (mode, event_id) DO NOTHING RETURNING id`,
    [config.mode, verified.id, type, eventAt, body, hash, now],
  );
  const id = inserted.rows[0]?.id;
  if (!id) {
    const stored = await pool.query<{ body_sha256: string }>(
      "SELECT body_sha256 FROM billing_webhook_inbox WHERE mode=$1 AND event_id=$2",
      [config.mode, verified.id],
    );
    return stored.rows[0]?.body_sha256 === hash
      ? { status: 200, body: { received: true, duplicate: true } }
      : invalid;
  }
  try {
    await processInboxEvent(pool, config, id, now, deps.dodo);
  } catch {
    /* The row stays pending; the worker tries again. */
  }
  return { status: 200, body: { received: true, duplicate: false } };
}
