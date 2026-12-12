import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { billingFrameLanguage, billingThemeConfig, payButtonText } from "../../lib/billing-theme";
import type { Locale } from "../../lib/i18n/locales";
import { translator } from "../../lib/i18n/translate-catalog";
import {
  isPackageId,
  type PackageId,
  packageIds,
  packageMonthlyChargeEurCents,
  packageRank,
} from "../../lib/packages";
import { probaCheckoutSession } from "../../lib/proba-checkout";
import { AccountAccessError, accountTransaction } from "../auth/accounts";
import type { BillingConfig } from "./config";
import { type DodoClient, DodoError, type DodoPayment, type DodoSubscription } from "./dodo";
import {
  applySubscriptionSnapshot,
  liveStatuses,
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
    await client.query<{ paid_through: Date | null; granted: boolean }>(
      "SELECT paid_through, granted FROM billing_subscription WHERE order_id=$1",
      [order.id],
    )
  ).rows[0];
  // The order's subscription gives its package: Basic bought with free days left is active
  // with no payment yet, and that is the order done.
  if (paid?.granted && order.status !== "held") state = "paid";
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
      if (payment.subscriptionId && payment.status === "succeeded") {
        const stored = await pool.query(
          "SELECT 1 FROM billing_subscription WHERE mode=$1 AND dodo_subscription_id=$2",
          [config.mode, payment.subscriptionId],
        );
        // The payment alone gives the package. The subscription is read for its dates and
        // state; when Dodo cannot be asked now, the sweep reads it again.
        if (!stored.rowCount)
          try {
            snapshot = await dodo.readSubscription(payment.subscriptionId);
          } catch (error) {
            if (!(error instanceof DodoError)) throw error;
            console.error("A subscription could not be read from Dodo after its payment.");
          }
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

/** The state of the member's own order as stored, without asking Dodo. */
export async function storedOrderState(
  pool: Pick<Pool, "query">,
  orderId: string,
  userId: string,
): Promise<OrderState | null> {
  const order = (
    await pool.query<OrderRow>(
      `SELECT ${orderColumns} FROM billing_order WHERE id=$1 AND user_id=$2`,
      [orderId, userId],
    )
  ).rows[0];
  return order ? orderState(pool, order) : null;
}

/** What the paid order's own payment took, in euro cents; null when nothing is stored for it. */
export async function paidOrderAmount(
  pool: Pick<Pool, "query">,
  orderId: string,
  userId: string,
): Promise<number | null> {
  const row = (
    await pool.query<{ gross_minor: number }>(
      `SELECT p.gross_minor FROM billing_order o
         JOIN billing_payment p ON p.mode=o.mode AND p.dodo_payment_id=o.dodo_payment_id
        WHERE o.id=$1 AND o.user_id=$2 AND p.status='succeeded'`,
      [orderId, userId],
    )
  ).rows[0];
  return row ? row.gross_minor : null;
}

/*
 * Order creation (specification 5.3).
 */
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function refuse(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}

export type OrderInput = {
  requestId: string;
  package: PackageId;
  theme: "dark" | "light";
  retry: boolean;
};
/** Exactly the four documented fields, each of its own type. */
export function orderInput(value: unknown): OrderInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) refuse(400, "INVALID_INPUT");
  const input = value as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => !["requestId", "package", "theme", "retry"].includes(key)) ||
    typeof input.requestId !== "string" ||
    !uuidPattern.test(input.requestId) ||
    !isPackageId(input.package) ||
    (input.theme !== "dark" && input.theme !== "light") ||
    typeof input.retry !== "boolean"
  )
    refuse(400, "INVALID_INPUT");
  return {
    requestId: input.requestId.toLowerCase(),
    package: input.package,
    theme: input.theme,
    retry: input.retry,
  };
}

/** What decides whether an account may buy a package now. */
export type PurchaseFacts = {
  role: string;
  founder: boolean;
  name: string;
  email: string;
  /** The package the account holds. */
  held: PackageId;
  /** A subscription of this mode that is live or still gives its package. */
  subscribed: boolean;
  freeUntil: Date | null;
  customerId: string | null;
};
export async function readPurchaseFacts(
  client: Pick<PoolClient, "query">,
  userId: string,
  config: BillingConfig,
): Promise<PurchaseFacts | null> {
  const row = (
    await client.query<{
      role: string;
      founder: boolean;
      name: string;
      email: string;
      held: string;
      subscribed: boolean;
      free_until: Date | null;
      customer: string | null;
    }>(
      `SELECT u.role, COALESCE(u.founder,false) AS founder, u.name, u.email,
         COALESCE((SELECT package FROM account_package WHERE user_id=u.id),'basic') AS held,
         EXISTS (SELECT 1 FROM billing_subscription s WHERE s.user_id=u.id AND s.mode=$2
                   AND (s.granted OR s.status=ANY($3::text[]))) AS subscribed,
         (SELECT free_until FROM account_free_period WHERE user_id=u.id) AS free_until,
         (SELECT dodo_customer_id FROM billing_customer WHERE user_id=u.id AND mode=$2) AS customer
       FROM auth_user u WHERE u.id=$1 AND u.erased_at IS NULL`,
      [userId, config.mode, liveStatuses],
    )
  ).rows[0];
  if (!row || !isPackageId(row.held)) return null;
  return {
    role: row.role,
    founder: row.founder,
    name: row.name,
    email: row.email,
    held: row.held,
    subscribed: row.subscribed,
    freeUntil: row.free_until,
    customerId: row.customer,
  };
}

/** An account that is not charged at all: the administration and the founder. */
export function purchaseExempt(facts: Pick<PurchaseFacts, "role" | "founder">): boolean {
  return facts.role !== "member" || facts.founder;
}
/** Ahi credits are a purchase of their own: the founder buys them like a member (his wish, 2026-12-07). */
export function creditsExempt(facts: Pick<PurchaseFacts, "role">): boolean {
  return facts.role !== "member";
}
const day = 86400000;
/**
 * Whether the account may order this package now: the refusal's code, or the free days left
 * that become the subscription's trial (Basic only, within 30 days of the free year's end).
 */
export function orderDecision(
  facts: Pick<PurchaseFacts, "role" | "founder" | "held" | "subscribed" | "freeUntil">,
  requested: PackageId,
  now: Date,
): { refusal: string } | { trialDays: number } {
  if (purchaseExempt(facts)) return { refusal: "NOT_ELIGIBLE" };
  if (facts.subscribed) return { refusal: "ALREADY_SUBSCRIBED" };
  if (packageRank(requested) < packageRank(facts.held)) return { refusal: "PACKAGE_BELOW_CURRENT" };
  if (requested !== "basic") return { trialDays: 0 };
  if (!facts.freeUntil) return { refusal: "BASIC_FREE" };
  const left = facts.freeUntil.getTime() - now.getTime();
  if (left > 30 * day) return { refusal: "BASIC_FREE" };
  return { trialDays: Math.max(0, Math.ceil(left / day)) };
}
/** The packages an order would be accepted for now. */
export function purchasable(facts: PurchaseFacts, now: Date): PackageId[] {
  return packageIds.filter((id) => "trialDays" in orderDecision(facts, id, now));
}

export type CheckoutCustomer = { customerId: string } | { email: string; name: string };
/**
 * What every checkout of ours sends to `POST /checkouts`: one product, the customer, where the
 * frame returns to, our own metadata, and how the frame is dressed and worded.
 */
export function checkoutRequest(input: {
  productId: string;
  customer: CheckoutCustomer;
  returnUrl: string;
  metadata: Record<string, string>;
  theme: "dark" | "light";
  locale: Locale;
  payButton: string;
}): Record<string, unknown> {
  return {
    product_cart: [{ product_id: input.productId, quantity: 1 }],
    customer:
      "customerId" in input.customer
        ? { customer_id: input.customer.customerId }
        : { email: input.customer.email, name: input.customer.name },
    return_url: input.returnUrl,
    metadata: input.metadata,
    allowed_payment_method_types: ["credit", "debit"],
    minimal_address: true,
    show_saved_payment_methods: false,
    feature_flags: {
      single_page: true,
      allow_discount_code: false,
      allow_currency_selection: false,
      allow_phone_number_collection: false,
      allow_tax_id: false,
      allow_customer_editing_email: false,
      allow_customer_editing_name: false,
    },
    customization: {
      theme: input.theme,
      show_order_details: false,
      show_on_demand_tag: false,
      force_language: billingFrameLanguage(input.locale),
      theme_config: billingThemeConfig(input.payButton),
    },
  };
}

/** The body of `POST /checkouts`, exactly as specified; nothing else is ever sent. */
export function checkoutBody(input: {
  orderId: string;
  package: PackageId;
  productId: string;
  theme: "dark" | "light";
  retry: boolean;
  trialDays: number;
  mode: BillingConfig["mode"];
  origin: string;
  locale: Locale;
  customer: CheckoutCustomer;
}): Record<string, unknown> {
  return {
    ...checkoutRequest({
      productId: input.productId,
      customer: input.customer,
      returnUrl: `${input.origin}/naplata/povratak?narudzba=${input.orderId}`,
      metadata: {
        ahibizz_order_id: input.orderId,
        ahibizz_package: input.package,
        ahibizz_mode: input.mode,
      },
      theme: input.theme,
      locale: input.locale,
      payButton: payButtonText(
        input.package,
        input.retry,
        input.trialDays,
        translator(input.locale),
      ),
    }),
    ...(input.trialDays > 0 ? { subscription_data: { trial_period_days: input.trialDays } } : {}),
  };
}

/**
 * Whether Dodo's answer names a session and a checkout page on Dodo's own host for this mode.
 * The trial app's simulated configuration is the one exception: its checkout is the simulator's
 * own page on this very site (`origin`), for exactly that session, and never an address of Dodo.
 */
export function checkoutAccepted(
  config: Pick<BillingConfig, "mode" | "simulated">,
  answer: { sessionId: string; checkoutUrl: string },
  origin?: string,
): boolean {
  if (!/^cks_[A-Za-z0-9_-]{1,100}$/.test(answer.sessionId) || answer.checkoutUrl.length > 500)
    return false;
  if (config.simulated)
    return (
      origin !== undefined && probaCheckoutSession(answer.checkoutUrl, origin) === answer.sessionId
    );
  let url: URL;
  try {
    url = new URL(answer.checkoutUrl);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    url.hostname.endsWith(".dodopayments.com") &&
    // Test pages only in test mode, and none in live mode.
    (config.mode === "test") === url.hostname.startsWith("test.")
  );
}

const productChecks = new Map<string, { at: number; matches: boolean }>();
/** Forgets what was learned about the products; for tests. */
export function forgetProductCheck() {
  productChecks.clear();
}
/**
 * Whether the three Dodo products are what the price list says: monthly, in EUR, tax included,
 * at the fixed amount. The answer is kept for ten minutes.
 */
export async function verifyProducts(
  config: BillingConfig,
  dodo: Pick<DodoClient, "readProduct">,
  now: Date,
): Promise<boolean> {
  const key = `${config.mode}:${packageIds.map((id) => config.products[id]).join(":")}`;
  return checkedProducts(key, now, async () => {
    for (const id of packageIds) {
      const product = await dodo.readProduct(config.products[id]);
      if (
        product.isRecurring !== true ||
        product.price.type !== "recurring_price" ||
        product.price.currency !== "EUR" ||
        product.price.price !== packageMonthlyChargeEurCents(id) ||
        product.price.paymentFrequencyInterval !== "Month" ||
        product.price.paymentFrequencyCount !== 1 ||
        product.price.taxInclusive !== true
      )
        return false;
    }
    return true;
  });
}
/** One answer per set of products, kept for ten minutes; an error from `read` is not kept. */
export async function checkedProducts(
  key: string,
  now: Date,
  read: () => Promise<boolean>,
): Promise<boolean> {
  const known = productChecks.get(key);
  if (known && now.getTime() - known.at < 600000 && now.getTime() >= known.at) return known.matches;
  const matches = await read();
  productChecks.set(key, { at: now.getTime(), matches });
  return matches;
}

/** More orders than this in ten minutes and the next one is refused. */
export const orderLimit = 5;

export type PlacedOrder = {
  status: 200 | 201;
  body: { orderId: string; checkoutUrl: string; mode: BillingConfig["mode"] };
};
type OrderDeps = {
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
export async function placeOrder(
  deps: OrderDeps,
  userId: string,
  input: OrderInput,
  locale: Locale,
  authorize: (client: PoolClient) => Promise<unknown> = async () => {},
  now: Date = new Date(),
): Promise<PlacedOrder> {
  const { pool, config, dodo, origin } = deps;
  type Existing = {
    id: string;
    package: PackageId;
    theme: string;
    retry: boolean;
    status: string;
    checkout_url: string | null;
    created_at: Date;
  };
  const existingColumns = "id, package, theme, retry, status, checkout_url, created_at";
  const placed = (row: Existing): PlacedOrder => {
    if (!row.checkout_url) refuse(409, "ORDER_IN_PROGRESS");
    return {
      status: 200,
      body: { orderId: row.id, checkoutUrl: row.checkout_url, mode: config.mode },
    };
  };
  const first = await accountTransaction<
    { done: PlacedOrder } | { id: string; trialDays: number; facts: PurchaseFacts }
  >(pool, async (client) => {
    await client.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [userId]);
    await authorize(client);
    const facts = await readPurchaseFacts(client, userId, config);
    if (!facts || purchaseExempt(facts)) refuse(409, "NOT_ELIGIBLE");
    const replay = (
      await client.query<Existing>(
        `SELECT ${existingColumns} FROM billing_order WHERE user_id=$1 AND request_id=$2`,
        [userId, input.requestId],
      )
    ).rows[0];
    if (replay) {
      if (replay.status === "open") return { done: placed(replay) };
      refuse(409, replay.status === "created" ? "ORDER_IN_PROGRESS" : "ORDER_CLOSED");
    }
    const decision = orderDecision(facts, input.package, now);
    if ("refusal" in decision) refuse(409, decision.refusal);
    const waiting = (
      await client.query<Existing>(
        `SELECT ${existingColumns} FROM billing_order
          WHERE user_id=$1 AND mode=$2 AND status IN ('created','open') FOR UPDATE`,
        [userId, config.mode],
      )
    ).rows[0];
    if (waiting) {
      // Another request of this account is creating its checkout this moment (two tabs, a
      // screen drawn twice). It is not abandoned under its feet: this one waits and reads again.
      if (waiting.status === "created" && now.getTime() - waiting.created_at.getTime() < 120000)
        refuse(409, "ORDER_IN_PROGRESS");
      if (
        waiting.status === "open" &&
        waiting.package === input.package &&
        waiting.theme === input.theme &&
        waiting.retry === input.retry &&
        now.getTime() - waiting.created_at.getTime() < 1800000
      )
        return { done: placed(waiting) };
      await client.query(
        "UPDATE billing_order SET status='abandoned', updated_at=now() WHERE id=$1",
        [waiting.id],
      );
    }
    // No more than five orders in ten minutes: a screen that keeps asking is stopped here.
    const recent = await client.query<{ made: number }>(
      `SELECT count(*)::integer AS made FROM billing_order
        WHERE user_id=$1 AND created_at > $2::timestamptz - interval '10 minutes'`,
      [userId, now],
    );
    if ((recent.rows[0]?.made ?? 0) > orderLimit) refuse(429, "TOO_MANY_ORDERS");
    const id = randomUUID();
    await client.query(
      `INSERT INTO billing_order
         (id, user_id, request_id, mode, package, product_id, amount_minor, currency, trial_days,
          theme, retry, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'EUR',$8,$9,$10,'created')`,
      [
        id,
        userId,
        input.requestId,
        config.mode,
        input.package,
        config.products[input.package],
        packageMonthlyChargeEurCents(input.package),
        decision.trialDays,
        input.theme,
        input.retry,
      ],
    );
    return { id, trialDays: decision.trialDays, facts };
  });
  if ("done" in first) return first.done;

  const fail = () =>
    pool.query(
      "UPDATE billing_order SET status='failed', updated_at=now() WHERE id=$1 AND status='created'",
      [first.id],
    );
  let matches: boolean;
  try {
    matches = await verifyProducts(config, dodo, now);
  } catch (error) {
    // Nothing was sent to Dodo for this order, so it is closed, not left in doubt.
    await fail();
    if (error instanceof DodoError) refuse(502, "CHECKOUT_UNAVAILABLE");
    throw error;
  }
  if (!matches) {
    await fail();
    console.error("Dodo product does not match the price list.");
    refuse(503, "BILLING_UNAVAILABLE");
  }
  let answer: { sessionId: string; checkoutUrl: string };
  try {
    answer = await dodo.createCheckout(
      checkoutBody({
        orderId: first.id,
        package: input.package,
        productId: config.products[input.package],
        theme: input.theme,
        retry: input.retry,
        trialDays: first.trialDays,
        mode: config.mode,
        origin,
        locale,
        customer: first.facts.customerId
          ? { customerId: first.facts.customerId }
          : { email: first.facts.email, name: first.facts.name },
      }),
    );
  } catch (error) {
    if (!(error instanceof DodoError)) throw error;
    // A refusal is final. A network error or a 5xx may have made a session: the order stays
    // `created`, is never sent again, and the sweep abandons it.
    if (error.status >= 400 && error.status < 500) await fail();
    refuse(502, "CHECKOUT_UNAVAILABLE");
  }
  if (!checkoutAccepted(config, answer, origin)) {
    await fail();
    refuse(502, "CHECKOUT_UNAVAILABLE");
  }
  const opened = await pool.query(
    `UPDATE billing_order SET status='open', dodo_session_id=$2, checkout_url=$3, updated_at=now()
      WHERE id=$1 AND status='created'`,
    [first.id, answer.sessionId, answer.checkoutUrl],
  );
  if (!opened.rowCount) refuse(502, "CHECKOUT_UNAVAILABLE");
  return {
    status: 201,
    body: { orderId: first.id, checkoutUrl: answer.checkoutUrl, mode: config.mode },
  };
}
