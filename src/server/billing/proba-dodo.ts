import { randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { probaMode } from "../../../scripts/proba-mode.mjs";
import { type CreditPackId, creditPack, creditPackIds } from "../../lib/credits";
import { type PackageId, packageIds, packageMonthlyChargeEurCents } from "../../lib/packages";
import { isProbaCheckoutId, probaCheckoutPath } from "../../lib/proba-checkout";
import { probaCreditProducts, probaDodoBaseUrl, probaProducts } from "./config";
import type { DodoTransport } from "./dodo";

/**
 * The trial app's stand-in for Dodo Payments (docs/handover/PROBA.md, part 7).
 *
 * It answers, inside this process, the calls the app makes to Dodo (dodo.ts): the client of a
 * simulated configuration gets `probaDodoTransport` in the place of `fetch`, so orders, the
 * webhook's receiver, memberships, credits, invoices and the sweep all run their own code,
 * unchanged, and no request ever leaves the server. Nothing is charged and no card exists; the
 * amounts are the app's own price list.
 *
 * It works only while the server is the trial app (`probaMode`, which refuses the live app's
 * addresses). Anywhere else every call answers 404 and nothing is read or written.
 *
 * What it keeps (checkout sessions, payments, subscriptions) lives in one table of its own,
 * `proba_dodo`, made here on first use and never by a migration: the trial app's migrations stay
 * the live app's. It holds no card, no key and no secret.
 *
 * What it does not do: a refund, a dispute, a failed renewal with a new card
 * (`update-payment-method` answers 501), 3-D Secure, Dodo's fees (the ledger is empty, so a fee
 * stays unknown) and Dodo's own e-mails. It shows how the app behaves; it proves nothing about
 * Dodo itself.
 */
export type ProbaDodoKind = "checkout" | "payment" | "subscription";
type Doc = Record<string, unknown>;

/** The simulator's objects, read and written inside one unit of work. */
export type ProbaDodoTx = {
  get(kind: ProbaDodoKind, id: string): Promise<Doc | null>;
  put(kind: ProbaDodoKind, id: string, data: Doc): Promise<void>;
  /** Every payment of one subscription, oldest first. */
  paymentsOf(subscriptionId: string): Promise<Doc[]>;
};
export type ProbaDodoStore = ProbaDodoTx & {
  /** Runs `body` with one object locked for change, so two requests never settle it twice. */
  locked<T>(kind: ProbaDodoKind, id: string, body: (tx: ProbaDodoTx) => Promise<T>): Promise<T>;
};

/** The simulator's only table. Idempotent; it is the trial app's own and no migration knows it. */
export const probaDodoTableSql = `CREATE TABLE IF NOT EXISTS proba_dodo (
  kind text NOT NULL CHECK (kind IN ('checkout','payment','subscription')),
  id text NOT NULL CHECK (id ~ '^[A-Za-z0-9_-]{1,128}$'),
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, id)
)`;
/** One process at a time makes the table (two at once can collide on the catalogue). */
const tableLock = 7302112;

type Queryable = Pick<PoolClient, "query">;
function transactionOn(client: Queryable): ProbaDodoTx {
  return {
    async get(kind, id) {
      const result = await client.query<{ data: Doc }>(
        "SELECT data FROM proba_dodo WHERE kind=$1 AND id=$2",
        [kind, id],
      );
      return result.rows[0]?.data ?? null;
    },
    async put(kind, id, data) {
      await client.query(
        `INSERT INTO proba_dodo(kind, id, data) VALUES ($1,$2,$3::jsonb)
         ON CONFLICT (kind, id) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`,
        [kind, id, JSON.stringify(data)],
      );
    },
    async paymentsOf(subscriptionId) {
      const result = await client.query<{ data: Doc }>(
        `SELECT data FROM proba_dodo WHERE kind='payment' AND data->>'subscription_id'=$1
          ORDER BY data->>'created_at', id`,
        [subscriptionId],
      );
      return result.rows.map((row) => row.data);
    },
  };
}

const stores = new WeakMap<Pool, ProbaDodoStore>();
/** The simulator's objects in the trial app's own database; the table is made on first use. */
export function probaDodoStore(pool: Pool): ProbaDodoStore {
  const known = stores.get(pool);
  if (known) return known;
  let ready: Promise<void> | null = null;
  const ensure = () => {
    ready ??= (async () => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [tableLock]);
        await client.query(probaDodoTableSql);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    })().catch((error) => {
      // Not kept: the next call tries again.
      ready = null;
      throw error;
    });
    return ready;
  };
  const direct = transactionOn(pool);
  const store: ProbaDodoStore = {
    async get(kind, id) {
      await ensure();
      return direct.get(kind, id);
    },
    async put(kind, id, data) {
      await ensure();
      return direct.put(kind, id, data);
    },
    async paymentsOf(subscriptionId) {
      await ensure();
      return direct.paymentsOf(subscriptionId);
    },
    async locked(kind, id, body) {
      await ensure();
      const client = await pool.connect();
      try {
        await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
        try {
          await client.query("SET LOCAL lock_timeout = '2s'");
          await client.query("SELECT 1 FROM proba_dodo WHERE kind=$1 AND id=$2 FOR UPDATE", [
            kind,
            id,
          ]);
          const result = await body(transactionOn(client));
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      } finally {
        client.release();
      }
    },
  };
  stores.set(pool, store);
  return store;
}

/*
 * What is sold: the app's own catalogue, under the simulated configuration's product names.
 */
type Product =
  | { kind: "membership"; package: PackageId; price: number }
  | { kind: "credits"; pack: CreditPackId; price: number };
export function probaProduct(productId: unknown): Product | null {
  const pkg = packageIds.find((id) => probaProducts[id] === productId);
  if (pkg) return { kind: "membership", package: pkg, price: packageMonthlyChargeEurCents(pkg) };
  const pack = creditPackIds.find((id) => probaCreditProducts[id] === productId);
  return pack ? { kind: "credits", pack, price: creditPack(pack).chargeEurCents } : null;
}

const newId = (prefix: string) => `${prefix}_proba_${randomBytes(12).toString("hex")}`;
const text = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 && value.length <= 2000 ? value : null;
function fields(value: unknown): Doc | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Doc) : null;
}
function flatStrings(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(fields(value) ?? {}))
    if (typeof entry === "string") result[key] = entry;
  return result;
}
/** The same day of the next month, as PostgreSQL's `+ interval '1 month'`: 31 January gives the end of February. */
export function probaNextMonth(from: Date): Date {
  const next = new Date(from);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next;
}

type Customer = { customer_id: string; email?: string; name?: string };
/** A payment as Dodo describes one (the fields dodo.ts reads). Tax, settlement and fees are not made up. */
function paymentDoc(input: {
  status: "succeeded" | "failed";
  amount: number;
  subscriptionId: string | null;
  customer: Customer;
  metadata: Record<string, string>;
  productId: string | null;
  sessionId: string | null;
  chargeType: string | null;
  at: Date;
}): Doc {
  const paid = input.status === "succeeded";
  return {
    payment_id: newId("pay"),
    status: input.status,
    total_amount: input.amount,
    currency: "EUR",
    tax: null,
    settlement_amount: null,
    settlement_currency: null,
    settlement_tax: null,
    subscription_id: input.subscriptionId,
    customer: input.customer,
    metadata: input.metadata,
    // Seen against Dodo's test mode: a subscription's payment carries no cart, a one-time one does.
    product_cart: input.productId ? [{ product_id: input.productId, quantity: 1 }] : null,
    refunds: [],
    disputes: [],
    checkout_session_id: input.sessionId,
    charge_type: input.chargeType,
    error_code: paid ? null : "CARD_DECLINED",
    // Dodo's own well-known test card; the trial panel says so. No card is ever entered.
    card_last_four: paid ? "4242" : null,
    card_network: paid ? "visa" : null,
    created_at: input.at.toISOString(),
  };
}

/**
 * What Dodo does by itself when a billing date comes: it ends a subscription that was cancelled
 * for that date, or takes the next month's payment, with the scheduled membership from that day
 * on. The simulator does it when the subscription is next read, which is when the app's sweep
 * looks for a renewal it has not heard of. No event is sent: the sweep reads the subscription
 * and its payments itself, as it does when Dodo's events are lost.
 */
async function rollSubscription(tx: ProbaDodoTx, sub: Doc, now: Date): Promise<Doc> {
  let changed = false;
  for (let turn = 0; turn < 60 && sub.status === "active"; turn++) {
    const due = new Date(String(sub.next_billing_date));
    if (!Number.isFinite(due.getTime()) || due.getTime() > now.getTime()) break;
    changed = true;
    if (sub.cancel_at_next_billing_date === true) {
      sub.status = "cancelled";
      sub.cancelled_at = due.toISOString();
      break;
    }
    const change = fields(sub.scheduled_change);
    let chargeType = "renewal";
    if (change && new Date(String(change.effective_at)).getTime() <= due.getTime()) {
      sub.product_id = change.product_id;
      sub.scheduled_change = null;
      chargeType = "plan_change";
    }
    const product = probaProduct(sub.product_id);
    if (product?.kind !== "membership") break;
    const payment = paymentDoc({
      status: "succeeded",
      amount: product.price,
      subscriptionId: String(sub.subscription_id),
      customer: sub.customer as Customer,
      metadata: flatStrings(sub.metadata),
      productId: null,
      sessionId: null,
      chargeType,
      at: due,
    });
    await tx.put("payment", String(payment.payment_id), payment);
    sub.previous_billing_date = due.toISOString();
    sub.next_billing_date = probaNextMonth(due).toISOString();
  }
  if (changed) await tx.put("subscription", String(sub.subscription_id), sub);
  return sub;
}
async function readSubscription(store: ProbaDodoStore, id: string, now: Date): Promise<Doc | null> {
  return store.locked("subscription", id, async (tx) => {
    const sub = await tx.get("subscription", id);
    return sub ? rollSubscription(tx, sub, now) : null;
  });
}

// The letters of WinAnsiEncoding that Latin-1 puts elsewhere.
const winAnsi: Record<string, string> = { š: "\x9a", ž: "\x9e", Š: "\x8a", Ž: "\x8e" };
/**
 * A minimal PDF that says what it is: the simulator has no invoice to give. One page in
 * Helvetica with WinAnsiEncoding, which has š and ž and lacks č, ć and đ: the words avoid those.
 */
export function probaInvoicePdf(payment: Doc): Uint8Array {
  const amount = (Number(payment.total_amount) / 100).toFixed(2).replace(".", ",");
  const day = String(payment.created_at).slice(0, 10).split("-").reverse().join(". ");
  const lines = [
    "AhiBizz proba",
    "",
    "Ovo je primjer dokumenta iz probne aplikacije, ne stvarna faktura.",
    "Novac nije skinut i nijedna kartica nije unesena.",
    "Na živoj aplikaciji ovdje se preuzima faktura koju izdaje Dodo Payments.",
    "",
    `Iznos: ${amount} EUR`,
    `Datum: ${day}.`,
    `Oznaka probne uplate: ${String(payment.payment_id)}`,
  ];
  const pdfText = (line: string) =>
    line
      .replace(/[šžŠŽ]/g, (letter) => winAnsi[letter] ?? "?")
      .replace(/[^\x20-\x7e\x8a\x8e\x9a\x9e]/g, "?")
      .replace(/[\\()]/g, (mark) => `\\${mark}`);
  const content = [
    "BT",
    "/F1 12 Tf",
    "16 TL",
    "56 780 Td",
    ...lines.map((line) => `(${pdfText(line)}) Tj T*`),
    "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const start = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body, "latin1"));
}

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const missing = () => answer({ code: "NOT_FOUND" }, 404);
const refused = (code: string, status = 422) => answer({ code }, status);

/** The store of the running app, or null when it has no database. Loaded late: dodo.ts stays light. */
async function runningStore(): Promise<ProbaDodoStore | null> {
  const { getAuthDatabasePool } = await import("../auth/service");
  const pool = getAuthDatabasePool();
  return pool ? probaDodoStore(pool) : null;
}

export type ProbaDodoDeps = { store?: ProbaDodoStore; now?: () => Date };

/**
 * The simulator as the transport of a Dodo client: the same addresses, methods and bodies the
 * app sends to Dodo, answered from the simulator's own objects.
 */
export function probaDodoTransport(deps: ProbaDodoDeps = {}): DodoTransport {
  return async (input, init) => {
    // Never outside the trial app, and never for an address that is not the simulator's.
    if (!probaMode()) return missing();
    let url: URL;
    try {
      url = new URL(input);
    } catch {
      return missing();
    }
    if (url.origin !== probaDodoBaseUrl) return missing();
    const store = deps.store ?? (await runningStore());
    if (!store) return answer({ code: "UNAVAILABLE" }, 503);
    const now = deps.now?.() ?? new Date();
    const method = (init.method ?? "GET").toUpperCase();
    const [, section, id, action, detail] = url.pathname.split("/");
    let body: Doc | null = null;
    if (typeof init.body === "string") {
      try {
        body = fields(JSON.parse(init.body));
      } catch {
        return refused("INVALID_BODY", 400);
      }
    }

    if (section === "products" && id && method === "GET" && !action) {
      const product = probaProduct(id);
      if (!product) return missing();
      const recurring = product.kind === "membership";
      return answer({
        product_id: id,
        is_recurring: recurring,
        price: {
          type: recurring ? "recurring_price" : "one_time_price",
          currency: "EUR",
          price: product.price,
          payment_frequency_interval: recurring ? "Month" : null,
          payment_frequency_count: recurring ? 1 : null,
          tax_inclusive: true,
        },
      });
    }

    if (section === "checkouts" && !id && method === "POST") {
      const cart = Array.isArray(body?.product_cart) ? body.product_cart : [];
      const line = cart.length === 1 ? fields(cart[0]) : null;
      const product = line?.quantity === 1 ? probaProduct(line.product_id) : null;
      const customer = fields(body?.customer);
      const returnUrl = text(body?.return_url);
      let origin: string | null = null;
      try {
        origin = returnUrl ? new URL(returnUrl).origin : null;
      } catch {
        origin = null;
      }
      const trial = fields(body?.subscription_data)?.trial_period_days;
      const trialDays = trial === undefined ? 0 : trial;
      if (
        !product ||
        !customer ||
        !(text(customer.customer_id) || (text(customer.email) && text(customer.name))) ||
        !origin ||
        typeof trialDays !== "number" ||
        !Number.isSafeInteger(trialDays) ||
        trialDays < 0 ||
        trialDays > 366 ||
        (trialDays > 0 && product.kind !== "membership")
      )
        return refused("INVALID_CHECKOUT");
      const sessionId = newId("cks");
      await store.put("checkout", sessionId, {
        session_id: sessionId,
        product_id: line?.product_id,
        trial_days: trialDays,
        customer: {
          customer_id: text(customer.customer_id),
          email: text(customer.email),
          name: text(customer.name),
        },
        return_url: returnUrl,
        metadata: flatStrings(body?.metadata),
        payment_id: null,
        payment_status: null,
        subscription_id: null,
        created_at: now.toISOString(),
      });
      return answer({
        session_id: sessionId,
        checkout_url: `${origin}${probaCheckoutPath(sessionId)}`,
      });
    }
    if (section === "checkouts" && id && method === "GET" && !action) {
      const checkout = isProbaCheckoutId(id) ? await store.get("checkout", id) : null;
      if (!checkout) return missing();
      return answer({
        id,
        payment_id: checkout.payment_id ?? null,
        payment_status: checkout.payment_status ?? null,
      });
    }

    if (section === "payments" && !id && method === "GET") {
      const subscriptionId = url.searchParams.get("subscription_id");
      if (!subscriptionId) return answer({ items: [] });
      // The renewals that came due are made first, so the list holds them.
      await readSubscription(store, subscriptionId, now);
      const wanted = url.searchParams.get("status");
      const payments = await store.paymentsOf(subscriptionId);
      return answer({
        items: payments
          .filter((payment) => !wanted || payment.status === wanted)
          .reverse()
          .slice(0, 100)
          .map((payment) => ({ payment_id: payment.payment_id, status: payment.status })),
      });
    }
    if (section === "payments" && id && method === "GET" && !action) {
      const payment = await store.get("payment", id);
      return payment ? answer(payment) : missing();
    }
    if (section === "invoices" && id === "payments" && action && method === "GET" && !detail) {
      const payment = await store.get("payment", action);
      if (payment?.status !== "succeeded") return missing();
      const bytes = probaInvoicePdf(payment);
      return new Response(Buffer.from(bytes), {
        status: 200,
        headers: { "Content-Type": "application/pdf", "Content-Length": String(bytes.length) },
      });
    }
    if (section === "balances" && id === "ledger" && method === "GET")
      // Dodo's fees are Dodo's to say: none is made up, so a fee stays unknown.
      return answer({ items: [] });

    if (section === "subscriptions" && id) {
      if (method === "GET" && !action) {
        const sub = await readSubscription(store, id, now);
        return sub ? answer(sub) : missing();
      }
      if (method === "PATCH" && !action) {
        if (body?.cancel_at_next_billing_date !== true) return refused("NOT_SIMULATED", 501);
        return store.locked("subscription", id, async (tx) => {
          const found = await tx.get("subscription", id);
          if (!found) return missing();
          const sub = await rollSubscription(tx, found, now);
          if (sub.status !== "active") return refused("SUBSCRIPTION_NOT_ACTIVE");
          sub.cancel_at_next_billing_date = true;
          await tx.put("subscription", id, sub);
          return answer(sub);
        });
      }
      if (method === "POST" && action === "change-plan" && !detail) {
        const product = probaProduct(body?.product_id);
        if (
          product?.kind !== "membership" ||
          body?.quantity !== 1 ||
          body?.effective_at !== "next_billing_date"
        )
          return refused("INVALID_CHANGE");
        return store.locked("subscription", id, async (tx) => {
          const found = await tx.get("subscription", id);
          if (!found) return missing();
          const sub = await rollSubscription(tx, found, now);
          if (sub.status !== "active" || sub.cancel_at_next_billing_date === true)
            return refused("SUBSCRIPTION_NOT_ACTIVE");
          if (sub.product_id === body.product_id) return refused("SAME_PRODUCT");
          if (sub.scheduled_change && body.cancel_scheduled_change_plan !== true)
            return refused("CHANGE_ALREADY_SCHEDULED", 409);
          sub.scheduled_change = {
            id: newId("sch"),
            product_id: body.product_id,
            quantity: 1,
            effective_at: sub.next_billing_date,
            created_at: now.toISOString(),
          };
          await tx.put("subscription", id, sub);
          return answer({ status: "scheduled" }, 202);
        });
      }
      if (method === "DELETE" && action === "change-plan" && detail === "scheduled")
        return store.locked("subscription", id, async (tx) => {
          const sub = await tx.get("subscription", id);
          if (!sub?.scheduled_change) return missing();
          sub.scheduled_change = null;
          await tx.put("subscription", id, sub);
          return new Response(null, { status: 204 });
        });
      // A new card after a failed charge: the simulator never fails a renewal, so it has no
      // such page to offer.
      if (method === "POST" && action === "update-payment-method")
        return refused("NOT_SIMULATED", 501);
    }
    return refused("NOT_SIMULATED", 501);
  };
}

/** One event as Dodo would send it: its type and the object it carries. */
export type ProbaDodoEvent = { type: string; data: Doc };
export type ProbaSettlement = {
  status: "paid" | "declined";
  /** What Dodo would now tell the app; empty when the session was settled before. */
  events: ProbaDodoEvent[];
};

/**
 * "Plati (proba)" and "Kartica odbijena (proba)": gives a checkout session its one outcome and
 * says which events Dodo would send for it. A session is settled once; asked again, it answers
 * with what it already holds and sends nothing. Null for a session the simulator does not have,
 * and always outside the trial app.
 */
export async function settleProbaCheckout(
  store: ProbaDodoStore,
  sessionId: string,
  outcome: "pay" | "decline",
  now: Date = new Date(),
): Promise<ProbaSettlement | null> {
  if (!probaMode() || !isProbaCheckoutId(sessionId)) return null;
  return store.locked("checkout", sessionId, async (tx) => {
    const checkout = await tx.get("checkout", sessionId);
    const product = checkout ? probaProduct(checkout.product_id) : null;
    if (!checkout || !product) return null;
    if (checkout.payment_id)
      return {
        status: checkout.payment_status === "succeeded" ? ("paid" as const) : ("declined" as const),
        events: [],
      };
    const asked = fields(checkout.customer) ?? {};
    const customer: Customer = {
      customer_id: text(asked.customer_id) ?? newId("cus"),
      ...(text(asked.email) ? { email: String(asked.email) } : {}),
      ...(text(asked.name) ? { name: String(asked.name) } : {}),
    };
    const metadata = flatStrings(checkout.metadata);
    const paid = outcome === "pay";
    const trialDays = product.kind === "membership" ? Number(checkout.trial_days) || 0 : 0;
    const subscriptionId = paid && product.kind === "membership" ? newId("sub") : null;
    const payment = paymentDoc({
      status: paid ? "succeeded" : "failed",
      // Free days left on Basic: Dodo takes nothing today (seen against its test mode).
      amount: paid && trialDays > 0 ? 0 : product.price,
      subscriptionId,
      customer,
      metadata,
      productId: product.kind === "credits" ? String(checkout.product_id) : null,
      sessionId,
      chargeType: product.kind === "membership" ? "new" : null,
      at: now,
    });
    await tx.put("payment", String(payment.payment_id), payment);
    const events: ProbaDodoEvent[] = [
      { type: paid ? "payment.succeeded" : "payment.failed", data: payment },
    ];
    if (subscriptionId) {
      const subscription: Doc = {
        subscription_id: subscriptionId,
        status: "active",
        product_id: checkout.product_id,
        quantity: 1,
        currency: "EUR",
        next_billing_date: (trialDays > 0
          ? new Date(now.getTime() + trialDays * 86400000)
          : probaNextMonth(now)
        ).toISOString(),
        previous_billing_date: now.toISOString(),
        cancel_at_next_billing_date: false,
        cancelled_at: null,
        customer,
        metadata,
        scheduled_change: null,
        created_at: now.toISOString(),
      };
      await tx.put("subscription", subscriptionId, subscription);
      events.push({ type: "subscription.active", data: subscription });
    }
    await tx.put("checkout", sessionId, {
      ...checkout,
      payment_id: payment.payment_id,
      payment_status: payment.status,
      subscription_id: subscriptionId,
    });
    return { status: paid ? ("paid" as const) : ("declined" as const), events };
  });
}

/** What the checkout page needs to know of a session; null when the simulator has none such. */
export async function readProbaCheckout(
  store: ProbaDodoStore,
  sessionId: string,
): Promise<{
  product: Product;
  trialDays: number;
  status: "open" | "paid" | "declined";
  returnUrl: string;
  metadata: Record<string, string>;
} | null> {
  if (!probaMode() || !isProbaCheckoutId(sessionId)) return null;
  const checkout = await store.get("checkout", sessionId);
  const product = checkout ? probaProduct(checkout.product_id) : null;
  if (!checkout || !product) return null;
  return {
    product,
    trialDays: product.kind === "membership" ? Number(checkout.trial_days) || 0 : 0,
    status: !checkout.payment_id
      ? "open"
      : checkout.payment_status === "succeeded"
        ? "paid"
        : "declined",
    returnUrl: String(checkout.return_url),
    metadata: flatStrings(checkout.metadata),
  };
}
