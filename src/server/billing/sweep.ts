import type { Pool } from "pg";
import { openingState } from "../../lib/opening";
import { queueSponsoredNotices } from "../promotions/notice-mail";
import type { BillingConfig } from "./config";
import { verifyCreditOrder } from "./credits";
import type { DodoClient } from "./dodo";
import { queueFreeTermReminders } from "./notice-mail";
import { billingTransaction, verifyOrder } from "./orders";
import {
  applySubscriptionSnapshot,
  lockAccount,
  readOrder,
  readSubscriptionRow,
  settleSubscription,
} from "./subscriptions";
import { recordPayment } from "./webhook";

/**
 * The billing sweep, at most once per ten minutes from the mail worker and never while billing is
 * off: ends entitlements whose paid time has passed, re-reads subscriptions that should have
 * moved, closes orders nobody finished, reads Dodo's fees for the accounting, queues the reminders
 * about the end of Basic's free year (only while the app is open), and empties old event bodies.
 * One process at a time (an advisory lock); each step fails on its own.
 */
export const sweepLock = 7302079;

type Step = (deps: SweepDeps, now: Date) => Promise<void>;
type SweepDeps = { pool: Pool; config: BillingConfig; dodo: DodoClient };

/** 1. Entitlements that ended, and subscriptions of the mode that is no longer the current one. */
const settleEnded: Step = async ({ pool, config }, now) => {
  const rows = await pool.query<{ id: string }>(
    `SELECT id FROM billing_subscription WHERE granted
        AND ((status NOT IN ('active','past_due') AND paid_through <= $1::timestamptz)
             OR (mode='test' AND $2='live'))
      ORDER BY paid_through NULLS FIRST LIMIT 200`,
    [now, config.mode],
  );
  for (const { id } of rows.rows)
    await billingTransaction(pool, (client) => settleSubscription(client, config, id, now));
  // Under a live configuration what is left of test mode is over: its rows are marked ended, so
  // they never count as a running subscription again (an order, an erasure, "Moja članarina").
  if (config.mode === "live")
    await pool.query(
      `UPDATE billing_subscription SET status='expired', granted=false, updated_at=now()
        WHERE mode='test' AND status IN ('pending','active','past_due','on_hold','paused')`,
    );
};

/** 2. Subscriptions whose renewal or scheduled change should have been heard of by now. */
const rereadOverdue: Step = async ({ pool, config, dodo }, now) => {
  const rows = await pool.query<{
    id: string;
    user_id: string;
    dodo_subscription_id: string;
    overdue: boolean;
  }>(
    `SELECT id, user_id, dodo_subscription_id,
            COALESCE(granted AND paid_through < $1::timestamptz - interval '30 minutes', false)
              AS overdue
       FROM billing_subscription WHERE mode=$2
        -- Its paid time passed half an hour ago and nothing was heard: a renewal whose events
        -- were lost. The subscription and its payments are read from Dodo.
        AND ((granted AND paid_through < $1::timestamptz - interval '30 minutes')
          -- Known from its payment only: the subscription itself was never read.
          OR (status='pending' AND created_at < $1::timestamptz - interval '1 minute')
          OR scheduled_effective_at < $1::timestamptz - interval '1 hour')
      ORDER BY updated_at LIMIT 20`,
    [now, config.mode],
  );
  for (const row of rows.rows) {
    try {
      const data = await dodo.readSubscription(row.dodo_subscription_id);
      await billingTransaction(pool, async (client) => {
        await lockAccount(client, row.user_id);
        const subscription = await readSubscriptionRow(client, row.id, true);
        if (subscription)
          await applySubscriptionSnapshot(
            client,
            config,
            { order: null, subscription },
            data,
            now,
            now,
          );
      });
    } catch {
      console.error("A subscription could not be read again from Dodo.");
    }
    if (row.overdue)
      try {
        await recordMissedPayments({ pool, config, dodo }, row, now);
      } catch {
        console.error("The payments of a subscription could not be read from Dodo.");
      }
  }
};

/**
 * A renewal whose webhook never arrived leaves no payment row, no period and no invoice. Every
 * succeeded payment Dodo lists for the subscription that is not stored yet is read whole and
 * recorded by the same `recordPayment` the webhook uses; one already stored is left alone.
 */
async function recordMissedPayments(
  { pool, config, dodo }: SweepDeps,
  row: { id: string; user_id: string; dodo_subscription_id: string },
  now: Date,
) {
  const listed = await dodo.listSubscriptionPayments(row.dodo_subscription_id);
  if (!listed.length) return;
  const stored = await pool.query<{ dodo_payment_id: string }>(
    "SELECT dodo_payment_id FROM billing_payment WHERE mode=$1 AND dodo_payment_id=ANY($2::text[])",
    [config.mode, listed],
  );
  const known = new Set(stored.rows.map((payment) => payment.dodo_payment_id));
  for (const paymentId of listed.filter((id) => !known.has(id)).slice(0, 10)) {
    const payment = await dodo.readPayment(paymentId);
    // Only a payment that names this very subscription is taken for it.
    if (payment.subscriptionId !== row.dodo_subscription_id) continue;
    await billingTransaction(pool, async (client) => {
      await lockAccount(client, row.user_id);
      const subscription = await readSubscriptionRow(client, row.id, true);
      if (!subscription) return;
      const order = await readOrder(client, subscription.order_id, true);
      await recordPayment(client, config, { order, subscription }, payment, now, now);
    });
  }
}

/** 3. Orders whose checkout was never opened, and open orders nobody paid. */
const closeOrders: Step = async (deps, now) => {
  const { pool, config } = deps;
  await pool.query(
    `UPDATE billing_order SET status='abandoned', updated_at=now()
      WHERE status='created' AND created_at < $1::timestamptz - interval '2 minutes'`,
    [now],
  );
  const open = await pool.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM billing_order WHERE status='open' AND mode=$2
        AND created_at < $1::timestamptz - interval '30 minutes' ORDER BY created_at LIMIT 20`,
    [now, config.mode],
  );
  for (const order of open.rows) {
    try {
      await verifyOrder(deps, order.id, order.user_id, now);
      await pool.query(
        // An order whose subscription gives its package (Basic bought with free days left, where
        // no payment comes yet) is not abandoned.
        `UPDATE billing_order o SET status='abandoned', updated_at=now() WHERE o.id=$1 AND o.status='open'
           AND NOT EXISTS (SELECT 1 FROM billing_subscription s WHERE s.order_id=o.id AND s.granted)`,
        [order.id],
      );
    } catch {
      console.error("An open order could not be verified with Dodo.");
    }
  }
};

/** 3b. The same for orders of Ahi credits: never opened, or open and never paid. */
const closeCreditOrders: Step = async (deps, now) => {
  const { pool, config } = deps;
  await pool.query(
    `UPDATE credit_order SET status='abandoned', updated_at=now()
      WHERE status='created' AND created_at < $1::timestamptz - interval '2 minutes'`,
    [now],
  );
  const open = await pool.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM credit_order WHERE status='open' AND mode=$2
        AND created_at < $1::timestamptz - interval '30 minutes' ORDER BY created_at LIMIT 20`,
    [now, config.mode],
  );
  for (const order of open.rows) {
    try {
      await verifyCreditOrder(deps, order.id, order.user_id, now);
      // A payment that still arrives for an abandoned order is recorded all the same.
      await pool.query(
        "UPDATE credit_order SET status='abandoned', updated_at=now() WHERE id=$1 AND status='open'",
        [order.id],
      );
    } catch {
      console.error("An open credit order could not be verified with Dodo.");
    }
  }
};

/** 4. Dodo's fees per payment, for the accounting. Unknown stays unknown, never zero. */
const syncFees: Step = async ({ pool, config, dodo }, now) => {
  const payments = await pool.query<{ id: string; dodo_payment_id: string }>(
    `SELECT id, dodo_payment_id FROM billing_payment WHERE status='succeeded' AND mode=$2
        AND fees_synced_at IS NULL AND fee_sync_attempts < 14
        AND created_at < $1::timestamptz - interval '1 hour' ORDER BY created_at LIMIT 20`,
    [now, config.mode],
  );
  for (const payment of payments.rows) {
    try {
      await pool.query(
        "UPDATE billing_payment SET fee_sync_attempts=fee_sync_attempts+1 WHERE id=$1",
        [payment.id],
      );
      const entries = await dodo.readLedger(payment.dodo_payment_id);
      for (const entry of entries)
        await pool.query(
          `INSERT INTO billing_ledger_entry
             (mode, dodo_entry_id, payment_id, event_type, amount, currency, is_credit, dodo_created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
          [
            config.mode,
            entry.id,
            payment.id,
            entry.eventType,
            entry.amount,
            entry.currency,
            entry.isCredit,
            entry.createdAt,
          ],
        );
      const fees = entries.filter((entry) => /_fees?$/.test(entry.eventType));
      const currency = entries[0]?.currency;
      const fee = fees.reduce(
        (sum, entry) => sum + (entry.isCredit ? -entry.amount : entry.amount),
        0,
      );
      if (
        currency &&
        /^[A-Z]{3}$/.test(currency) &&
        fees.length > 0 &&
        entries.every((entry) => entry.currency === currency) &&
        Math.abs(fee) <= 2147483647
      )
        await pool.query(
          "UPDATE billing_payment SET fee_minor=$2, fee_currency=$3, fees_synced_at=$4 WHERE id=$1",
          [payment.id, fee, currency, now],
        );
    } catch {
      console.error("The fees of a payment could not be read from Dodo.");
    }
  }
};

/** 6. Old event bodies: what was processed or ignored more than 90 days ago keeps no body. */
const emptyOldBodies: Step = async ({ pool }, now) => {
  await pool.query(
    `UPDATE billing_webhook_inbox SET body='{}' WHERE body <> '{}' AND (
          (status IN ('processed','ignored') AND received_at < $1::timestamptz - interval '90 days')
          -- A held event keeps its body while somebody may still need to read it.
          OR (status='held' AND resolved_at < $1::timestamptz - interval '90 days')
          OR (status='held' AND resolved_at IS NULL
              AND received_at < $1::timestamptz - interval '180 days'))`,
    [now],
  );
};

/** 5. The reminders about the end of Basic's free year; nobody is reminded while closed. */
const remind: Step = async ({ pool, config }, now) => {
  if (openingState(process.env.AHIBIZZ_OPENING_AT, now.getTime()).closed) return;
  await queueFreeTermReminders(pool, config, now);
};

/** 6. The mails about places paid with Ahi credits (0086); none while closed. */
const sponsoredNotices: Step = async ({ pool, config }, now) => {
  if (openingState(process.env.AHIBIZZ_OPENING_AT, now.getTime()).closed) return;
  await queueSponsoredNotices(pool, config, now);
};

const steps: [string, Step][] = [
  ["Ended memberships could not be settled.", settleEnded],
  ["Overdue subscriptions could not be read again.", rereadOverdue],
  ["Unfinished orders could not be closed.", closeOrders],
  ["Unfinished credit orders could not be closed.", closeCreditOrders],
  ["Payment fees could not be read.", syncFees],
  ["Membership reminders could not be queued.", remind],
  ["Sponsored place mails could not be queued.", sponsoredNotices],
  ["Old billing events could not be emptied.", emptyOldBodies],
];

/** Runs the sweep unless another process holds it. Returns whether it ran. */
export async function billingSweep(
  pool: Pool,
  config: BillingConfig,
  dodo: DodoClient,
  now: Date = new Date(),
): Promise<boolean> {
  const guard = await pool.connect();
  try {
    await guard.query("BEGIN");
    const locked = await guard.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_xact_lock($1::bigint) AS locked",
      [sweepLock],
    );
    if (!locked.rows[0]?.locked) return false;
    for (const [failure, step] of steps) {
      try {
        await step({ pool, config, dodo }, now);
      } catch {
        console.error(failure);
      }
    }
    return true;
  } finally {
    try {
      await guard.query("ROLLBACK");
    } finally {
      guard.release();
    }
  }
}
