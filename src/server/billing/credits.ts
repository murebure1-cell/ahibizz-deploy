import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { eurAmount } from "../../lib/billing-theme";
import { type CreditPackId, creditPack, creditPackIds, isCreditPackId } from "../../lib/credits";
import type { Locale } from "../../lib/i18n/locales";
import { translator } from "../../lib/i18n/translate-catalog";
import { AccountAccessError, accountTransaction } from "../auth/accounts";
import type { BillingConfig } from "./config";
import {
  type CreditOrderRow,
  creditOrderColumns,
  findCreditOrder,
  recordCreditPayment,
} from "./credit-payments";
import { type DodoClient, DodoError, type DodoPayment } from "./dodo";
import {
  billingTransaction,
  type CheckoutCustomer,
  checkedProducts,
  checkoutAccepted,
  checkoutRequest,
  creditsExempt,
  orderLimit,
  type PlacedOrder,
  readPurchaseFacts,
  verifyThrottleSeconds,
} from "./orders";

/**
 * Buying Ahi credits (the owner's decision of 2026-12-07, migration 0084): the member's balance
 * and history, a new order with its Dodo checkout, and the verification of an order. It follows
 * membership orders (orders.ts) step by step. Nothing a browser sends marks an order paid: that
 * is `recordCreditPayment`, fed by Dodo's signed event or by a payment read from Dodo here.
 */
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function refuse(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}

export type CreditOrderInput = { requestId: string; pack: CreditPackId; theme: "dark" | "light" };
/** Exactly the three fields, each of its own type. */
export function creditOrderInput(value: unknown): CreditOrderInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) refuse(400, "INVALID_INPUT");
  const input = value as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => !["requestId", "pack", "theme"].includes(key)) ||
    typeof input.requestId !== "string" ||
    !uuidPattern.test(input.requestId) ||
    !isCreditPackId(input.pack) ||
    (input.theme !== "dark" && input.theme !== "light")
  )
    refuse(400, "INVALID_INPUT");
  return { requestId: input.requestId.toLowerCase(), pack: input.pack, theme: input.theme };
}

/**
 * Whether the three Dodo products are what the catalogue says: one-time, in EUR, tax included,
 * at the pack's fixed amount. The answer is kept for ten minutes.
 */
export async function verifyCreditProducts(
  config: BillingConfig,
  dodo: Pick<DodoClient, "readProduct">,
  now: Date,
): Promise<boolean> {
  const products = config.creditProducts;
  if (!products) return false;
  const key = `credits:${config.mode}:${creditPackIds.map((id) => products[id]).join(":")}`;
  return checkedProducts(key, now, async () => {
    for (const id of creditPackIds) {
      const product = await dodo.readProduct(products[id]);
      if (
        product.isRecurring !== false ||
        product.price.type !== "one_time_price" ||
        product.price.currency !== "EUR" ||
        product.price.price !== creditPack(id).chargeEurCents ||
        product.price.taxInclusive !== true
      )
        return false;
    }
    return true;
  });
}

type CreditDeps = {
  pool: Pool;
  config: BillingConfig;
  dodo: Pick<DodoClient, "createCheckout" | "readProduct">;
  /** The public origin of the app, for the return address. */
  origin: string;
};

/**
 * Creates the order and its Dodo checkout session for one account. `authorize` runs inside the
 * first transaction, after the account's row is locked: the caller checks the session there.
 */
export async function placeCreditOrder(
  deps: CreditDeps,
  userId: string,
  input: CreditOrderInput,
  locale: Locale,
  authorize: (client: PoolClient) => Promise<unknown> = async () => {},
  now: Date = new Date(),
): Promise<PlacedOrder> {
  const { pool, config, dodo, origin } = deps;
  const products = config.creditProducts;
  if (!products) refuse(404, "NOT_FOUND");
  const pack = creditPack(input.pack);
  const placed = (row: CreditOrderRow): PlacedOrder => {
    if (!row.checkout_url) refuse(409, "ORDER_IN_PROGRESS");
    return {
      status: 200,
      body: { orderId: row.id, checkoutUrl: row.checkout_url, mode: config.mode },
    };
  };
  const first = await accountTransaction<
    { done: PlacedOrder } | { id: string; customer: CheckoutCustomer }
  >(pool, async (client) => {
    await client.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [userId]);
    await authorize(client);
    const facts = await readPurchaseFacts(client, userId, config);
    // The accounts that are never charged buy no credits either.
    if (!facts || creditsExempt(facts)) refuse(409, "NOT_ELIGIBLE");
    const replay = (
      await client.query<CreditOrderRow>(
        `SELECT ${creditOrderColumns} FROM credit_order WHERE user_id=$1 AND request_id=$2`,
        [userId, input.requestId],
      )
    ).rows[0];
    if (replay) {
      if (replay.status === "open") return { done: placed(replay) };
      refuse(409, replay.status === "created" ? "ORDER_IN_PROGRESS" : "ORDER_CLOSED");
    }
    const waiting = (
      await client.query<CreditOrderRow>(
        `SELECT ${creditOrderColumns} FROM credit_order
          WHERE user_id=$1 AND mode=$2 AND status IN ('created','open') FOR UPDATE`,
        [userId, config.mode],
      )
    ).rows[0];
    if (waiting) {
      // Another request of this account is creating its checkout this moment: it is not
      // abandoned under its feet.
      if (waiting.status === "created" && now.getTime() - waiting.created_at.getTime() < 120000)
        refuse(409, "ORDER_IN_PROGRESS");
      // An open order is not taken over by a new request (only the same request id reads it
      // again): after an error in the frame the member gets a new checkout. A payment that still
      // arrives for the abandoned one is recorded all the same.
      await client.query(
        "UPDATE credit_order SET status='abandoned', updated_at=now() WHERE id=$1",
        [waiting.id],
      );
    }
    const recent = await client.query<{ made: number }>(
      `SELECT count(*)::integer AS made FROM credit_order
        WHERE user_id=$1 AND created_at > $2::timestamptz - interval '10 minutes'`,
      [userId, now],
    );
    if ((recent.rows[0]?.made ?? 0) > orderLimit) refuse(429, "TOO_MANY_ORDERS");
    const id = randomUUID();
    await client.query(
      `INSERT INTO credit_order
         (id, user_id, request_id, mode, pack, credits, amount_minor, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'created')`,
      [id, userId, input.requestId, config.mode, input.pack, pack.credits, pack.chargeEurCents],
    );
    return {
      id,
      customer: facts.customerId
        ? { customerId: facts.customerId }
        : { email: facts.email, name: facts.name },
    };
  });
  if ("done" in first) return first.done;

  const fail = () =>
    pool.query(
      "UPDATE credit_order SET status='failed', updated_at=now() WHERE id=$1 AND status='created'",
      [first.id],
    );
  let matches: boolean;
  try {
    matches = await verifyCreditProducts(config, dodo, now);
  } catch (error) {
    // Nothing was sent to Dodo for this order, so it is closed, not left in doubt.
    await fail();
    if (error instanceof DodoError) refuse(502, "CHECKOUT_UNAVAILABLE");
    throw error;
  }
  if (!matches) {
    await fail();
    console.error("Dodo credit product does not match the catalogue.");
    refuse(503, "BILLING_UNAVAILABLE");
  }
  let answer: { sessionId: string; checkoutUrl: string };
  try {
    answer = await dodo.createCheckout(
      checkoutRequest({
        productId: products[input.pack],
        customer: first.customer,
        returnUrl: `${origin}/naplata/krediti/povratak?narudzba=${first.id}`,
        metadata: {
          ahibizz_credit_order_id: first.id,
          ahibizz_credit_pack: input.pack,
          ahibizz_mode: config.mode,
        },
        theme: input.theme,
        locale,
        payButton: translator(locale)("Plati {amount} €", {
          amount: eurAmount(pack.chargeEurCents),
        }),
      }),
    );
  } catch (error) {
    if (!(error instanceof DodoError)) throw error;
    // A refusal is final. A network error or a 5xx may have made a session: the order stays
    // `created`, is never sent again, and the sweep abandons it.
    if (error.status >= 400 && error.status < 500) await fail();
    refuse(502, "CHECKOUT_UNAVAILABLE");
  }
  if (!checkoutAccepted(config, answer)) {
    await fail();
    refuse(502, "CHECKOUT_UNAVAILABLE");
  }
  const opened = await pool.query(
    `UPDATE credit_order SET status='open', dodo_session_id=$2, checkout_url=$3, updated_at=now()
      WHERE id=$1 AND status='created'`,
    [first.id, answer.sessionId, answer.checkoutUrl],
  );
  if (!opened.rowCount) refuse(502, "CHECKOUT_UNAVAILABLE");
  return {
    status: 201,
    body: { orderId: first.id, checkoutUrl: answer.checkoutUrl, mode: config.mode },
  };
}

export type CreditOrderState = {
  orderId: string;
  pack: CreditPackId;
  credits: number;
  state: "pending" | "paid" | "failed" | "held" | "refunded";
};
function creditOrderState(order: CreditOrderRow): CreditOrderState {
  const { status } = order;
  return {
    orderId: order.id,
    pack: order.pack,
    credits: order.credits,
    state:
      status === "paid" || status === "failed" || status === "held" || status === "refunded"
        ? status
        : "pending",
  };
}

/** The state of the member's own credit order as stored, without asking Dodo. */
export async function storedCreditOrderState(
  pool: Pick<Pool, "query">,
  orderId: string,
  userId: string,
): Promise<CreditOrderState | null> {
  const order = (
    await pool.query<CreditOrderRow>(
      `SELECT ${creditOrderColumns} FROM credit_order WHERE id=$1 AND user_id=$2`,
      [orderId, userId],
    )
  ).rows[0];
  return order ? creditOrderState(order) : null;
}

/**
 * The verification of the member's own credit order (the return page, the screen while it waits,
 * the sweep): the checkout session and its payment are read from Dodo with the API key, at most
 * once every ten seconds per order, and recorded by the same function the webhook uses.
 */
export async function verifyCreditOrder(
  deps: {
    pool: Pool;
    config: BillingConfig;
    dodo: Pick<DodoClient, "readCheckout" | "readPayment">;
  },
  orderId: string,
  userId: string,
  now: Date = new Date(),
): Promise<CreditOrderState> {
  const { pool, config, dodo } = deps;
  const first = await billingTransaction(pool, async (client) => {
    const order = (
      await client.query<CreditOrderRow>(
        `SELECT ${creditOrderColumns} FROM credit_order WHERE id=$1 AND user_id=$2`,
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
      `UPDATE credit_order SET last_verified_at=$2::timestamptz WHERE id=$1
          AND (last_verified_at IS NULL
               OR last_verified_at <= $2::timestamptz - make_interval(secs => $3::integer))`,
      [order.id, now, verifyThrottleSeconds],
    );
    return { order, check: (claimed.rowCount ?? 0) > 0 };
  });
  let payment: DodoPayment | null = null;
  if (first.check && first.order.dodo_session_id) {
    const checkout = await dodo.readCheckout(first.order.dodo_session_id);
    if (checkout.paymentId) payment = await dodo.readPayment(checkout.paymentId);
  }
  if (!payment) return creditOrderState(first.order);
  const read = payment;
  return billingTransaction(pool, async (client) => {
    const order = await findCreditOrder(client, config, { orderId });
    if (!order || order.user_id !== userId) throw new AccountAccessError(404, "NOT_FOUND");
    await recordCreditPayment(client, config, order, read);
    const current = await client.query<CreditOrderRow>(
      `SELECT ${creditOrderColumns} FROM credit_order WHERE id=$1`,
      [orderId],
    );
    return creditOrderState(current.rows[0] ?? order);
  });
}

export type CreditsState = {
  /** The sum of the account's ledger in the current billing mode; may be below zero. */
  balance: number;
  /** The founder spends without a balance; the screens show ∞. */
  unlimited?: true;
  packs: { id: CreditPackId; credits: number; price: number; chargeEurCents: number }[];
  /**
   * The latest twenty changes of the balance, newest first. A spend on "Sponzorisano" and its
   * reversal name the place and its days.
   */
  history: { kind: string; delta: number; at: string; place?: string; days?: number }[];
  /** The order whose checkout is open now, when there is one. */
  openOrder: { orderId: string; pack: CreditPackId } | null;
};
/** What "Ahi krediti" shows. Read from our own rows only; Dodo is not asked. */
export async function readCredits(
  client: Pick<PoolClient, "query">,
  config: Pick<BillingConfig, "mode">,
  userId: string,
): Promise<CreditsState> {
  const balance = await client.query<{ balance: number }>(
    `SELECT COALESCE(sum(delta),0)::integer AS balance FROM credit_ledger
      WHERE user_id=$1 AND mode=$2`,
    [userId, config.mode],
  );
  const history = await client.query<{
    kind: string;
    delta: number;
    created_at: Date;
    place: string | null;
    days: number | null;
  }>(
    `SELECT l.kind, l.delta, l.created_at, p.kind AS place, p.duration_days AS days
       FROM credit_ledger l LEFT JOIN promotion_order p ON p.id=l.promotion_order_id
      WHERE l.user_id=$1 AND l.mode=$2 ORDER BY l.id DESC LIMIT 20`,
    [userId, config.mode],
  );
  const open = await client.query<{ id: string; pack: CreditPackId }>(
    "SELECT id, pack FROM credit_order WHERE user_id=$1 AND mode=$2 AND status='open'",
    [userId, config.mode],
  );
  return {
    balance: balance.rows[0]?.balance ?? 0,
    packs: creditPackIds.map((id) => ({ id, ...creditPack(id) })),
    history: history.rows.map((row) => ({
      kind: row.kind,
      delta: row.delta,
      at: row.created_at.toISOString(),
      ...(row.place && row.days ? { place: row.place, days: row.days } : {}),
    })),
    openOrder: open.rows[0] ? { orderId: open.rows[0].id, pack: open.rows[0].pack } : null,
  };
}
