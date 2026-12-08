import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import type { Pool, PoolClient } from "pg";
import { creditPack, creditPackIds, isCreditPackId } from "../src/lib/credits";
import { AccountAccessError } from "../src/server/auth/accounts";
import { type BillingConfig, billingConfiguration } from "../src/server/billing/config";
import {
  type CreditOrderRow,
  findCreditOrder,
  recordCreditPayment,
  recordCreditRefund,
} from "../src/server/billing/credit-payments";
import {
  creditOrderInput,
  placeCreditOrder,
  readCredits,
  verifyCreditOrder,
  verifyCreditProducts,
} from "../src/server/billing/credits";
import {
  createDodoClient,
  type DodoProduct,
  parsePayment,
  parseRefund,
} from "../src/server/billing/dodo";
import { type BillingCredits, createCreditHandlers } from "../src/server/billing/http";
import { forgetProductCheck } from "../src/server/billing/orders";
import { processInboxEvent } from "../src/server/billing/webhook";

/**
 * Ahi credits, rule by rule, on rows kept in memory: the statements the credit code sends are
 * answered as migration 0084 would, with its unique keys. Dodo is faked at the transport, so no
 * request leaves the process. The same paths on real rows are in
 * tests/integration/credits.test.mjs.
 */
const creditProducts = { small: "pdt_credits_s", medium: "pdt_credits_m", large: "pdt_credits_l" };
const config: BillingConfig = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: "whsec_Zml4dHVyZQ==",
  products: { basic: "pdt_basic", startup: "pdt_startup", business: "pdt_business" },
  creditProducts,
};
const now = new Date("2026-12-07T10:00:00Z");
const origin = "https://ahibizz.example";
const requestId = "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11";
const refusal = (status: number, code: string) => (error: unknown) =>
  error instanceof AccountAccessError && error.status === status && error.code === code;

test("the three packs are the owner's, with the euro amount fixed in the catalogue", () => {
  assert.deepEqual([...creditPackIds], ["small", "medium", "large"]);
  assert.deepEqual(creditPack("small"), { credits: 200, price: 20, chargeEurCents: 1023 });
  assert.deepEqual(creditPack("medium"), { credits: 550, price: 50, chargeEurCents: 2556 });
  assert.deepEqual(creditPack("large"), { credits: 1150, price: 100, chargeEurCents: 5113 });
  assert.ok(isCreditPackId("large"));
  assert.ok(!isCreditPackId("huge"));
  // The migration's CHECK names the same three rows.
  const migration = readFileSync(
    join(import.meta.dirname, "..", "db", "migrations", "0084_ahi_credits.sql"),
    "utf8",
  );
  for (const id of creditPackIds) {
    const pack = creditPack(id);
    assert.ok(
      migration.includes(
        `pack = '${id}' AND credits = ${pack.credits} AND amount_minor = ${pack.chargeEurCents}`,
      ),
      id,
    );
  }
});

const membershipOnly = {
  AHIBIZZ_BILLING: "test",
  DODO_TEST_API_KEY: "dodo_test_fixture",
  DODO_TEST_WEBHOOK_SECRET: `whsec_${Buffer.from("fixture test secret").toString("base64")}`,
  DODO_TEST_PRODUCT_BASIC: "pdt_test_basic",
  DODO_TEST_PRODUCT_STARTUP: "pdt_test_startup",
  DODO_TEST_PRODUCT_BUSINESS: "pdt_test_business",
};
const withCredits = {
  ...membershipOnly,
  DODO_TEST_PRODUCT_CREDITS_SMALL: "pdt_test_credits_small",
  DODO_TEST_PRODUCT_CREDITS_MEDIUM: "pdt_test_credits_medium",
  DODO_TEST_PRODUCT_CREDITS_LARGE: "pdt_test_credits_large",
};

test("credits need all three products; without them memberships are configured as before", () => {
  const plain = billingConfiguration(membershipOnly);
  assert.deepEqual(plain, {
    mode: "test",
    baseUrl: "https://test.dodopayments.com",
    apiKey: "dodo_test_fixture",
    webhookSecret: membershipOnly.DODO_TEST_WEBHOOK_SECRET,
    products: {
      basic: "pdt_test_basic",
      startup: "pdt_test_startup",
      business: "pdt_test_business",
    },
  });
  assert.deepEqual(billingConfiguration(withCredits), {
    ...plain,
    creditProducts: {
      small: "pdt_test_credits_small",
      medium: "pdt_test_credits_medium",
      large: "pdt_test_credits_large",
    },
  });
  // One missing, one malformed, two the same, one that is a package's product: no credits, and
  // the membership configuration is untouched each time.
  for (const change of [
    { DODO_TEST_PRODUCT_CREDITS_LARGE: undefined },
    { DODO_TEST_PRODUCT_CREDITS_SMALL: "credits_small" },
    { DODO_TEST_PRODUCT_CREDITS_MEDIUM: "pdt_test_credits_small" },
    { DODO_TEST_PRODUCT_CREDITS_LARGE: "pdt_test_basic" },
  ])
    assert.deepEqual(billingConfiguration({ ...withCredits, ...change }), plain);
  // Live reads only its own names.
  const live = {
    AHIBIZZ_BILLING: "live",
    DODO_LIVE_API_KEY: "dodo_live_fixture",
    DODO_LIVE_WEBHOOK_SECRET: membershipOnly.DODO_TEST_WEBHOOK_SECRET,
    DODO_LIVE_PRODUCT_BASIC: "pdt_live_basic",
    DODO_LIVE_PRODUCT_STARTUP: "pdt_live_startup",
    DODO_LIVE_PRODUCT_BUSINESS: "pdt_live_business",
  };
  assert.equal(billingConfiguration({ ...withCredits, ...live })?.creditProducts, undefined);
  assert.equal(
    billingConfiguration({
      ...live,
      DODO_LIVE_PRODUCT_CREDITS_SMALL: "pdt_live_credits_small",
      DODO_LIVE_PRODUCT_CREDITS_MEDIUM: "pdt_live_credits_medium",
      DODO_LIVE_PRODUCT_CREDITS_LARGE: "pdt_live_credits_large",
    })?.creditProducts?.large,
    "pdt_live_credits_large",
  );
});

test("a credit order takes exactly its three fields", () => {
  const good = { requestId, pack: "medium", theme: "dark" };
  assert.deepEqual(creditOrderInput(good), good);
  for (const bad of [
    null,
    [],
    "medium",
    { ...good, requestId: "1" },
    { ...good, pack: "huge" },
    { ...good, pack: "startup" },
    { ...good, theme: "system" },
    { ...good, credits: 100000 },
    { ...good, amount: 1 },
    { requestId, pack: "medium" },
  ])
    assert.throws(() => creditOrderInput(bad), refusal(400, "INVALID_INPUT"), JSON.stringify(bad));
});

const oneTime = (price: number): DodoProduct => ({
  isRecurring: false,
  price: {
    type: "one_time_price",
    currency: "EUR",
    price,
    paymentFrequencyInterval: null,
    paymentFrequencyCount: null,
    taxInclusive: true,
  },
});
const catalogueProducts: Record<string, DodoProduct> = {
  pdt_credits_s: oneTime(1023),
  pdt_credits_m: oneTime(2556),
  pdt_credits_l: oneTime(5113),
};

test("the Dodo products must be one-time, in EUR, tax included, at the catalogue's amount", async () => {
  const check = async (change: (products: Record<string, DodoProduct>) => void) => {
    forgetProductCheck();
    const products = structuredClone(catalogueProducts);
    change(products);
    return verifyCreditProducts(
      config,
      {
        readProduct: async (id) => {
          const product = products[id];
          if (!product) throw new Error("unknown product");
          return product;
        },
      },
      now,
    );
  };
  const medium = (products: Record<string, DodoProduct>) => products.pdt_credits_m as DodoProduct;
  assert.equal(await check(() => {}), true);
  assert.equal(
    await check((products) => {
      medium(products).isRecurring = true;
    }),
    false,
  );
  assert.equal(
    await check((products) => {
      medium(products).price.type = "recurring_price";
    }),
    false,
  );
  assert.equal(
    await check((products) => {
      medium(products).price.currency = "USD";
    }),
    false,
  );
  assert.equal(
    await check((products) => {
      medium(products).price.price = 2555;
    }),
    false,
  );
  assert.equal(
    await check((products) => {
      medium(products).price.taxInclusive = false;
    }),
    false,
  );
  // Without the credit products nothing is read and nothing matches.
  forgetProductCheck();
  assert.equal(
    await verifyCreditProducts(
      { ...config, creditProducts: undefined },
      { readProduct: async () => assert.fail("nothing is read") },
      now,
    ),
    false,
  );
  forgetProductCheck();
});

/*
 * The rows in memory.
 */
type Order = CreditOrderRow & {
  request_id: string;
  hold_reason: string | null;
  last_verified_at: Date | null;
};
type Entry = {
  id: number;
  user_id: string;
  mode: string;
  kind: string;
  delta: number;
  order_id: string | null;
  entry_key: string;
  created_at: Date;
};
type Inbox = { id: string; event_type: string; body: string; status: string; outcome: unknown };
type Member = { role: string; founder: boolean };
function database(
  members: Record<string, Member> = { "member-1": { role: "member", founder: false } },
) {
  const orders: Order[] = [];
  const ledger: Entry[] = [];
  const inbox: Inbox[] = [];
  const statements: string[] = [];
  const answer = (rows: unknown[]) => ({ rows, rowCount: rows.length });
  const order = (id: unknown) => orders.find((row) => row.id === id);
  const waiting = (row: Order) => row.status === "created" || row.status === "open";
  async function query(text: string, values: unknown[] = []) {
    const sql = text.replace(/\s+/g, " ").trim();
    statements.push(sql);
    if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL)/.test(sql)) return answer([]);
    if (sql.includes("FROM auth_user WHERE id=$1 FOR UPDATE")) return answer([{ id: values[0] }]);
    if (sql.startsWith("SELECT u.role, COALESCE(u.founder,false) AS founder")) {
      const member = members[values[0] as string];
      return answer(
        member
          ? [
              {
                ...member,
                name: "Osoba Primjer",
                email: "osoba@fixture.invalid",
                held: "basic",
                subscribed: false,
                free_until: null,
                customer: null,
              },
            ]
          : [],
      );
    }
    // The inbox, as far as one event's processing touches it.
    if (sql.startsWith("SELECT id, mode, event_type, event_at, body FROM billing_webhook_inbox"))
      return answer(
        inbox
          .filter((row) => row.id === values[0] && row.status === "pending")
          .map((row) => ({ ...row, mode: "test", event_at: now })),
      );
    if (sql.startsWith("UPDATE billing_webhook_inbox SET status=$2, outcome=$3")) {
      const row = inbox.find((entry) => entry.id === values[0]);
      if (row) Object.assign(row, { status: values[1], outcome: values[2] });
      return answer([]);
    }
    if (sql.startsWith("UPDATE billing_webhook_inbox SET attempts=attempts+1")) {
      const row = inbox.find((entry) => entry.id === values[0]);
      if (row) row.outcome = "retry";
      return answer([]);
    }
    // A membership's rows: there are none here.
    if (
      /^SELECT .* FROM billing_(order|subscription|payment) WHERE/.test(sql) &&
      !sql.includes("credit_order")
    )
      return answer([]);
    if (
      sql.startsWith(
        "SELECT user_id FROM billing_payment WHERE mode=$1 AND dodo_payment_id=$2 UNION ALL SELECT user_id FROM credit_order",
      )
    )
      return answer(orders.filter((row) => row.dodo_payment_id === values[1]));

    if (sql.includes("FROM credit_order WHERE user_id=$1 AND request_id=$2"))
      return answer(
        orders.filter((row) => row.user_id === values[0] && row.request_id === values[1]),
      );
    if (
      sql.includes(
        "FROM credit_order WHERE user_id=$1 AND mode=$2 AND status IN ('created','open') FOR UPDATE",
      )
    )
      return answer(
        orders.filter((row) => row.user_id === values[0] && row.mode === values[1] && waiting(row)),
      );
    if (sql.startsWith("SELECT count(*)::integer AS made FROM credit_order"))
      return answer([{ made: orders.filter((row) => row.user_id === values[0]).length }]);
    if (sql.startsWith("INSERT INTO credit_order")) {
      const [id, user_id, request_id, mode, pack, credits, amount_minor] = values as [
        string,
        string,
        string,
        "test",
        "small",
        number,
        number,
      ];
      // credit_order_one_open and UNIQUE (user_id, request_id).
      assert.ok(
        !orders.some((row) => row.user_id === user_id && row.mode === mode && waiting(row)),
      );
      assert.ok(!orders.some((row) => row.user_id === user_id && row.request_id === request_id));
      orders.push({
        id,
        user_id,
        request_id,
        mode,
        pack,
        credits,
        amount_minor,
        status: "created",
        hold_reason: null,
        dodo_session_id: null,
        dodo_payment_id: null,
        checkout_url: null,
        last_verified_at: null,
        created_at: now,
      });
      return answer([]);
    }
    const by = /^SELECT id, user_id FROM credit_order WHERE mode=\$1 AND (\w+)=\$2$/.exec(sql);
    if (by) {
      const column = by[1] as "id" | "dodo_session_id" | "dodo_payment_id";
      return answer(orders.filter((row) => row.mode === values[0] && row[column] === values[1]));
    }
    if (/FROM credit_order WHERE id=\$1( FOR UPDATE)?$/.test(sql))
      return answer(orders.filter((row) => row.id === values[0]).map((row) => ({ ...row })));
    if (sql.includes("FROM credit_order WHERE id=$1 AND user_id=$2"))
      return answer(
        orders
          .filter((row) => row.id === values[0] && row.user_id === values[1])
          .map((row) => ({ ...row })),
      );
    if (sql.startsWith("UPDATE credit_order SET last_verified_at=")) {
      const row = order(values[0]);
      const [, at, seconds] = values as [string, Date, number];
      // One check with Dodo per ten seconds, as the statement's own condition has it.
      if (
        !row ||
        (row.last_verified_at && row.last_verified_at.getTime() > at.getTime() - seconds * 1000)
      )
        return answer([]);
      row.last_verified_at = at;
      return answer([row]);
    }
    const update =
      /^UPDATE credit_order SET status='(\w+)',(.*) updated_at=now\(\) WHERE id=\$1(?: AND status='(\w+)')?$/.exec(
        sql,
      );
    if (update) {
      const [, next, extra = "", required] = update;
      const row = order(values[0]);
      if (!row || (required && row.status !== required)) return answer([]);
      row.status = next as Order["status"];
      if (extra.includes("hold_reason=$2")) row.hold_reason = values[1] as string;
      if (extra.includes("hold_reason=NULL")) row.hold_reason = null;
      if (extra.includes("dodo_payment_id=$2")) {
        // credit_order_payment: one order per Dodo payment.
        assert.ok(!orders.some((other) => other.dodo_payment_id === values[1]));
        row.dodo_payment_id = values[1] as string;
      }
      if (extra.includes("dodo_session_id=$2"))
        Object.assign(row, { dodo_session_id: values[1], checkout_url: values[2] });
      // The table's own rules.
      assert.equal(row.status === "held", row.hold_reason !== null);
      assert.equal(
        row.status === "paid" || row.status === "refunded",
        row.dodo_payment_id !== null,
      );
      return answer([row]);
    }
    if (
      sql.startsWith(
        "SELECT id, pack FROM credit_order WHERE user_id=$1 AND mode=$2 AND status='open'",
      )
    )
      return answer(orders.filter((row) => row.user_id === values[0] && row.status === "open"));

    const insert =
      /^INSERT INTO credit_ledger\(user_id, mode, kind, delta, order_id, entry_key\) VALUES \(\$1,\$2,'(purchase|refund)',\$3,\$4,\$5\)$/.exec(
        sql,
      );
    if (insert) {
      const [user_id, mode, delta, order_id, entry_key] = values as [
        string,
        string,
        number,
        string,
        string,
      ];
      const kind = insert[1] as string;
      // UNIQUE (mode, entry_key) and the CHECKs of the two kinds.
      if (ledger.some((row) => row.mode === mode && row.entry_key === entry_key))
        throw new Error("duplicate key value violates unique constraint");
      assert.ok(Number.isInteger(delta) && delta !== 0);
      if (kind === "purchase") assert.ok(delta > 0 && entry_key === `purchase:${order_id}`);
      else assert.ok(delta < 0 && entry_key.startsWith("refund:"));
      ledger.push({
        id: ledger.length + 1,
        user_id,
        mode,
        kind,
        delta,
        order_id,
        entry_key,
        created_at: now,
      });
      return answer([]);
    }
    if (sql.startsWith("SELECT 1 FROM credit_ledger WHERE mode=$1 AND entry_key=$2"))
      return answer(ledger.filter((row) => row.mode === values[0] && row.entry_key === values[1]));
    if (sql.startsWith("SELECT COALESCE(-sum(delta),0)::integer AS taken FROM credit_ledger"))
      return answer([
        {
          taken: -ledger
            .filter((row) => row.order_id === values[0] && row.kind === "refund")
            .reduce((sum, row) => sum + row.delta, 0),
        },
      ]);
    const mine = (row: Entry) => row.user_id === values[0] && row.mode === values[1];
    if (sql.startsWith("SELECT COALESCE(sum(delta),0)::integer AS balance FROM credit_ledger"))
      return answer([{ balance: ledger.filter(mine).reduce((sum, row) => sum + row.delta, 0) }]);
    if (sql.startsWith("SELECT l.kind, l.delta, l.created_at, p.kind AS place"))
      return answer(ledger.filter(mine).reverse().slice(0, 20));
    throw new Error(`Unexpected statement: ${sql}`);
  }
  const client = { query, release() {} } as unknown as PoolClient;
  const pool = { query, connect: async () => client } as unknown as Pool;
  const balance = (user = "member-1") =>
    ledger.filter((row) => row.user_id === user).reduce((sum, row) => sum + row.delta, 0);
  return { pool, client, orders, ledger, inbox, statements, balance };
}
type Database = ReturnType<typeof database>;

/** Dodo at the transport: products, a new checkout, and what a test put there to be read. */
function dodoFixture(change: { products?: Record<string, DodoProduct>; checkout?: Response } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const checkouts = new Map<string, unknown>();
  const payments = new Map<string, unknown>();
  const client = createDodoClient(config, async (url, init) => {
    const path = new URL(url).pathname;
    const method = init.method ?? "GET";
    calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const [, kind, id = ""] = path.split("/");
    if (method === "POST" && path === "/checkouts")
      return (
        change.checkout ??
        Response.json({
          session_id: `cks_fixture_${calls.length}`,
          checkout_url: `https://test.checkout.dodopayments.com/session/cks_fixture_${calls.length}`,
        })
      );
    if (kind === "products") {
      const product = (change.products ?? catalogueProducts)[id];
      if (product)
        return Response.json({
          is_recurring: product.isRecurring,
          price: {
            type: product.price.type,
            currency: product.price.currency,
            price: product.price.price,
            tax_inclusive: product.price.taxInclusive,
          },
        });
    }
    if (kind === "checkouts")
      return Response.json(checkouts.get(id) ?? { id, payment_id: null, payment_status: null });
    if (kind === "payments" && payments.has(id)) return Response.json(payments.get(id));
    return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  });
  return { client, calls, checkouts, payments };
}

async function place(
  db: Database,
  dodo = dodoFixture(),
  input = { requestId, pack: "medium", theme: "dark" },
) {
  forgetProductCheck();
  const placed = await placeCreditOrder(
    { pool: db.pool, config, dodo: dodo.client, origin },
    "member-1",
    creditOrderInput(input),
    "bs",
    async () => {},
    now,
  );
  return { placed, dodo };
}
function paymentOf(order: CreditOrderRow, change: Record<string, unknown> = {}) {
  return {
    payment_id: "pay_fixture_1",
    status: "succeeded",
    total_amount: order.amount_minor,
    currency: "EUR",
    tax: 0,
    settlement_amount: order.amount_minor,
    settlement_currency: "EUR",
    settlement_tax: 0,
    subscription_id: null,
    customer: { customer_id: "cus_fixture_1", email: "osoba@fixture.invalid", name: "Osoba" },
    metadata: {
      ahibizz_credit_order_id: order.id,
      ahibizz_credit_pack: order.pack,
      ahibizz_mode: "test",
    },
    product_cart: [{ product_id: creditProducts[order.pack], quantity: 1 }],
    refunds: [],
    disputes: [],
    checkout_session_id: order.dodo_session_id,
    charge_type: "one_time",
    error_code: null,
    card_last_four: "4242",
    card_network: "visa",
    created_at: now.toISOString(),
    ...change,
  };
}
/** One stored event through the inbox's own processing, as a signed delivery would go. */
async function deliver(db: Database, type: string, data: unknown, dodo = dodoFixture()) {
  const id = String(db.inbox.length + 1);
  db.inbox.push({
    id,
    event_type: type,
    body: JSON.stringify({ type, timestamp: now.toISOString(), data }),
    status: "pending",
    outcome: null,
  });
  await processInboxEvent(db.pool, config, id, now, dodo.client);
  const row = db.inbox.find((entry) => entry.id === id);
  return { status: row?.status, outcome: row?.outcome };
}
const firstOrder = (db: Database) => {
  const order = db.orders[0];
  assert.ok(order);
  return order;
};

test("an order: one row, one checkout at Dodo for the pack's product, and the same answer on a replay", async () => {
  const db = database();
  const { placed, dodo } = await place(db);
  assert.equal(placed.status, 201);
  const order = firstOrder(db);
  assert.deepEqual(
    [order.pack, order.credits, order.amount_minor, order.status, order.mode],
    ["medium", 550, 2556, "open", "test"],
  );
  assert.deepEqual(placed.body, {
    orderId: order.id,
    checkoutUrl: order.checkout_url,
    mode: "test",
  });
  const sent = dodo.calls.filter((call) => call.method === "POST");
  assert.equal(sent.length, 1);
  const body = sent[0]?.body as Record<string, unknown>;
  assert.deepEqual(body.product_cart, [{ product_id: "pdt_credits_m", quantity: 1 }]);
  assert.deepEqual(body.metadata, {
    ahibizz_credit_order_id: order.id,
    ahibizz_credit_pack: "medium",
    ahibizz_mode: "test",
  });
  assert.equal(body.return_url, `${origin}/naplata/krediti/povratak?narudzba=${order.id}`);
  assert.deepEqual(body.customer, { email: "osoba@fixture.invalid", name: "Osoba Primjer" });
  // A one-time purchase: nothing of a subscription is sent, and no amount (the product has it).
  assert.equal("subscription_data" in body, false);
  assert.equal(JSON.stringify(body).includes("2556"), false);
  assert.equal(
    (body.customization as { theme_config: { pay_button_text: string } }).theme_config
      .pay_button_text,
    "Plati 25,56 €",
  );
  // Nothing is given by an order.
  assert.equal(db.ledger.length, 0);

  // The same request again: the same order, and Dodo is not asked a second time.
  const again = await place(db, dodo);
  assert.equal(again.placed.status, 200);
  assert.deepEqual(again.placed.body, placed.body);
  assert.equal(db.orders.length, 1);
  assert.equal(dodo.calls.filter((call) => call.method === "POST").length, 1);

  // Another request: the open order is abandoned and a new one is opened; never two open.
  const other = await place(db, dodo, {
    requestId: "1b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11",
    pack: "small",
    theme: "light",
  });
  assert.equal(other.placed.status, 201);
  assert.deepEqual(
    db.orders.map((row) => row.status),
    ["abandoned", "open"],
  );
  // A closed order's request id is not opened again.
  await assert.rejects(place(db, dodo), refusal(409, "ORDER_CLOSED"));
});

test("who gets no order: no credit products, an account that is never charged, too many, a wrong product", async () => {
  const missing = database();
  await assert.rejects(
    placeCreditOrder(
      {
        pool: missing.pool,
        config: { ...config, creditProducts: undefined },
        dodo: dodoFixture().client,
        origin,
      },
      "member-1",
      creditOrderInput({ requestId, pack: "small", theme: "dark" }),
      "bs",
    ),
    refusal(404, "NOT_FOUND"),
  );
  assert.equal(missing.statements.length, 0);

  const administration = database({ "member-1": { role: "owner", founder: false } });
  await assert.rejects(place(administration), refusal(409, "NOT_ELIGIBLE"));
  assert.equal(administration.orders.length, 0);
  // The founder pays no membership but buys credits like any member.
  const founder = database({ "member-1": { role: "member", founder: true } });
  await place(founder);
  assert.equal(founder.orders.length, 1);
  await assert.rejects(place(database({})), refusal(409, "NOT_ELIGIBLE"));

  // The same limit as membership orders: the seventh order in ten minutes is refused.
  const busy = database();
  const dodo = dodoFixture();
  for (let index = 0; index < 6; index++)
    await place(busy, dodo, {
      requestId: `${index}b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11`,
      pack: "small",
      theme: "dark",
    });
  await assert.rejects(
    place(busy, dodo, {
      requestId: "9b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11",
      pack: "small",
      theme: "dark",
    }),
    refusal(429, "TOO_MANY_ORDERS"),
  );
  assert.equal(busy.orders.length, 6);

  // A Dodo product that is not the catalogue's: no checkout is made and the order is closed.
  const wrong = database();
  const priced = dodoFixture({ products: { ...catalogueProducts, pdt_credits_m: oneTime(2000) } });
  const error = console.error;
  console.error = () => {};
  try {
    await assert.rejects(place(wrong, priced), refusal(503, "BILLING_UNAVAILABLE"));
  } finally {
    console.error = error;
  }
  assert.equal(firstOrder(wrong).status, "failed");
  assert.equal(priced.calls.filter((call) => call.method === "POST").length, 0);

  // An answer that is not a Dodo checkout page: the order is closed, nothing is opened.
  const strange = database();
  await assert.rejects(
    place(
      strange,
      dodoFixture({
        checkout: Response.json({
          session_id: "cks_fixture_1",
          checkout_url: "https://example.com/pay",
        }),
      }),
    ),
    refusal(502, "CHECKOUT_UNAVAILABLE"),
  );
  assert.equal(firstOrder(strange).status, "failed");
  forgetProductCheck();
});

test("paid only by Dodo's word: a signed payment gives the pack's credits once", async () => {
  const db = database();
  await place(db);
  const order = firstOrder(db);
  assert.deepEqual(await deliver(db, "payment.succeeded", paymentOf(order)), {
    status: "processed",
    outcome: null,
  });
  assert.equal(order.status, "paid");
  assert.equal(order.dodo_payment_id, "pay_fixture_1");
  assert.deepEqual(
    db.ledger.map((row) => [row.kind, row.delta, row.order_id, row.entry_key, row.mode]),
    [["purchase", 550, order.id, `purchase:${order.id}`, "test"]],
  );
  assert.equal(db.balance(), 550);

  // The same payment in another delivery, and read again by the return page: nothing more.
  assert.deepEqual(await deliver(db, "payment.succeeded", paymentOf(order)), {
    status: "processed",
    outcome: null,
  });
  const dodo = dodoFixture();
  dodo.checkouts.set(order.dodo_session_id ?? "", {
    id: order.dodo_session_id,
    payment_id: "pay_fixture_1",
    payment_status: "succeeded",
  });
  dodo.payments.set("pay_fixture_1", paymentOf(order));
  assert.deepEqual(
    await verifyCreditOrder(
      { pool: db.pool, config, dodo: dodo.client },
      order.id,
      "member-1",
      now,
    ),
    { orderId: order.id, pack: "medium", credits: 550, state: "paid" },
  );
  // A paid order is not asked about at Dodo any more.
  assert.equal(dodo.calls.length, 0);
  // A later word that the payment failed changes nothing.
  await deliver(db, "payment.failed", paymentOf(order, { status: "failed" }));
  assert.equal(order.status, "paid");
  assert.equal(db.ledger.length, 1);
  assert.equal(db.balance(), 550);

  // A second, different payment for the paid order is held and gives nothing.
  assert.deepEqual(
    await deliver(db, "payment.succeeded", paymentOf(order, { payment_id: "pay_fixture_2" })),
    { status: "held", outcome: "second_payment" },
  );
  assert.equal(order.status, "paid");
  assert.equal(db.balance(), 550);

  const state = await readCredits(db.pool, config, "member-1");
  assert.equal(state.balance, 550);
  assert.deepEqual(
    state.packs.map((pack) => [pack.id, pack.credits, pack.price, pack.chargeEurCents]),
    [
      ["small", 200, 20, 1023],
      ["medium", 550, 50, 2556],
      ["large", 1150, 100, 5113],
    ],
  );
  assert.deepEqual(state.history, [{ kind: "purchase", delta: 550, at: now.toISOString() }]);
  assert.equal(state.openOrder, null);
});

test("without a webhook the return page's check pays the order, by what Dodo says", async () => {
  const db = database();
  await place(db);
  const order = firstOrder(db);
  const dodo = dodoFixture();
  const verify = (at: Date) =>
    verifyCreditOrder({ pool: db.pool, config, dodo: dodo.client }, order.id, "member-1", at);
  // Nothing paid yet at Dodo.
  assert.equal((await verify(now)).state, "pending");
  assert.equal((await readCredits(db.pool, config, "member-1")).openOrder?.orderId, order.id);
  dodo.checkouts.set(order.dodo_session_id ?? "", {
    id: order.dodo_session_id,
    payment_id: "pay_fixture_1",
    payment_status: "succeeded",
  });
  dodo.payments.set("pay_fixture_1", paymentOf(order));
  // Asked again within ten seconds: Dodo is not called, the stored state is answered.
  const asked = dodo.calls.length;
  assert.equal((await verify(new Date(now.getTime() + 3000))).state, "pending");
  assert.equal(dodo.calls.length, asked);
  assert.equal((await verify(new Date(now.getTime() + 11000))).state, "paid");
  assert.equal(db.balance(), 550);
  // Somebody else's order does not exist.
  await assert.rejects(
    verifyCreditOrder({ pool: db.pool, config, dodo: dodo.client }, order.id, "member-2", now),
    refusal(404, "NOT_FOUND"),
  );
  // The webhook after it: the same payment, nothing more.
  await deliver(db, "payment.succeeded", paymentOf(order));
  assert.equal(db.ledger.length, 1);
});

test("a payment with no cart counts when it comes from the order's own checkout session", async () => {
  const db = database();
  await place(db);
  const order = firstOrder(db);
  assert.deepEqual(
    await deliver(db, "payment.succeeded", paymentOf(order, { product_cart: null })),
    { status: "processed", outcome: null },
  );
  assert.equal(order.status, "paid");
  assert.equal(db.ledger.length, 1);
  assert.equal(db.balance(), order.credits);
});

test("every mismatch is held for the administration and gives nothing", async () => {
  const cases: [string, Record<string, unknown>, string][] = [
    ["amount", { total_amount: 2555 }, "amount_mismatch"],
    ["a smaller pack's amount", { total_amount: 1023 }, "amount_mismatch"],
    ["currency", { currency: "USD" }, "currency_mismatch"],
    [
      "another pack's product",
      { product_cart: [{ product_id: "pdt_credits_l", quantity: 1 }] },
      "product_mismatch",
    ],
    [
      "a package's product",
      { product_cart: [{ product_id: "pdt_startup", quantity: 1 }] },
      "product_mismatch",
    ],
    [
      "two of the product",
      { product_cart: [{ product_id: "pdt_credits_m", quantity: 2 }] },
      "product_mismatch",
    ],
    [
      "no product named, from another session",
      { product_cart: null, checkout_session_id: "cks_another" },
      "product_mismatch",
    ],
    [
      "no product named, no session",
      { product_cart: null, checkout_session_id: null },
      "product_mismatch",
    ],
    ["a subscription's payment", { subscription_id: "sub_fixture_1" }, "product_mismatch"],
  ];
  for (const [name, change, reason] of cases) {
    const db = database();
    await place(db);
    const order = firstOrder(db);
    assert.deepEqual(
      await deliver(db, "payment.succeeded", paymentOf(order, change)),
      { status: "held", outcome: reason },
      name,
    );
    assert.deepEqual(
      [order.status, order.hold_reason, order.dodo_payment_id],
      ["held", reason, null],
    );
    assert.equal(db.ledger.length, 0, name);
  }
  // With the credit products gone from the configuration the product cannot be proven either.
  const db = database();
  await place(db);
  const order = firstOrder(db);
  const found = await findCreditOrder(db.client, config, { sessionId: order.dodo_session_id });
  assert.ok(found);
  assert.deepEqual(
    await recordCreditPayment(
      db.client,
      { ...config, creditProducts: undefined },
      found,
      parsePayment(paymentOf(order)),
    ),
    { status: "held", outcome: "product_mismatch" },
  );
  assert.equal(db.ledger.length, 0);
  // A held order is paid by a later payment that is right.
  assert.equal(
    (await deliver(db, "payment.succeeded", paymentOf(order, { payment_id: "pay_fixture_3" })))
      .status,
    "processed",
  );
  assert.deepEqual([order.status, order.hold_reason], ["paid", null]);
  assert.equal(db.balance(), 550);
});

test("a failed or cancelled payment closes the open order and gives nothing", async () => {
  for (const status of ["failed", "cancelled"]) {
    const db = database();
    await place(db);
    const order = firstOrder(db);
    assert.equal(
      (await deliver(db, `payment.${status}`, paymentOf(order, { status }))).status,
      "processed",
    );
    assert.equal(order.status, "failed");
    assert.equal(db.ledger.length, 0);
    // The member's next payment in the same checkout still counts.
    await deliver(db, "payment.succeeded", paymentOf(order, { payment_id: "pay_fixture_2" }));
    assert.equal(order.status, "paid");
    assert.equal(db.balance(), 550);
  }
});

const refundOf = (id: string, amount: number | null, change: Record<string, unknown> = {}) => ({
  refund_id: id,
  payment_id: "pay_fixture_1",
  status: "succeeded",
  amount,
  currency: "EUR",
  is_partial: amount !== 2556,
  created_at: now.toISOString(),
  ...change,
});

test("a full refund takes all the pack's credits back, once, even below zero", async () => {
  const db = database();
  await place(db);
  const order = firstOrder(db);
  await deliver(db, "payment.succeeded", paymentOf(order));
  assert.equal(
    (await deliver(db, "refund.succeeded", refundOf("ref_1", 2556))).status,
    "processed",
  );
  assert.equal(order.status, "refunded");
  assert.deepEqual(
    db.ledger.map((row) => [row.kind, row.delta, row.entry_key]),
    [
      ["purchase", 550, `purchase:${order.id}`],
      ["refund", -550, "refund:ref_1"],
    ],
  );
  assert.equal(db.balance(), 0);
  // The same refund in another delivery, and another refund of an order already refunded.
  await deliver(db, "refund.succeeded", refundOf("ref_1", 2556));
  await deliver(db, "refund.succeeded", refundOf("ref_2", 2556));
  assert.equal(db.ledger.length, 2);
  assert.equal(db.balance(), 0);
  assert.equal(
    (
      await verifyCreditOrder(
        { pool: db.pool, config, dodo: dodoFixture().client },
        order.id,
        "member-1",
        now,
      )
    ).state,
    "refunded",
  );
});

test("a partial refund takes the refunded share, rounded up, and never more than the pack", async () => {
  const db = database();
  await place(db, dodoFixture(), { requestId, pack: "small", theme: "dark" });
  const order = firstOrder(db);
  await deliver(db, "payment.succeeded", paymentOf(order));
  assert.equal(db.balance(), 200);
  // 100 of 1023 cents: 200 * 100 / 1023 = 19.55, so 20 credits.
  await deliver(db, "refund.succeeded", refundOf("ref_1", 100));
  assert.equal(db.balance(), 180);
  assert.equal(order.status, "paid");
  // A failed refund, a refund in another currency and one without an amount Dodo can name take
  // nothing; the last two are put before the administration.
  await deliver(db, "refund.failed", refundOf("ref_2", 500, { status: "failed" }));
  assert.deepEqual(
    await deliver(db, "refund.succeeded", refundOf("ref_3", 500, { currency: "USD" })),
    {
      status: "held",
      outcome: "currency_mismatch",
    },
  );
  assert.equal((await deliver(db, "refund.succeeded", refundOf("ref_4", null))).outcome, "retry");
  assert.equal(db.balance(), 180);
  // The same refund again changes nothing.
  await deliver(db, "refund.succeeded", refundOf("ref_1", 100));
  assert.equal(db.balance(), 180);
  // The rest of the money: what is left of the pack goes, not more (181 by the share, 180 left).
  await deliver(db, "refund.succeeded", refundOf("ref_5", 923));
  assert.equal(db.balance(), 0);
  assert.equal(order.status, "refunded");
  assert.deepEqual(
    db.ledger.map((row) => row.delta),
    [200, -20, -180],
  );

  // An amount the event did not carry is read from the payment at Dodo.
  const other = database();
  await place(other, dodoFixture(), { requestId, pack: "large", theme: "dark" });
  const large = firstOrder(other);
  await deliver(other, "payment.succeeded", paymentOf(large));
  const dodo = dodoFixture();
  dodo.payments.set(
    "pay_fixture_1",
    paymentOf(large, { refunds: [{ refund_id: "ref_9", amount: 2557 }] }),
  );
  await deliver(other, "refund.succeeded", refundOf("ref_9", null), dodo);
  // 1150 * 2557 / 5113 = 575.1, so 576.
  assert.equal(other.balance(), 1150 - 576);

  // The pure rule, on an order that was never paid: nothing was given, nothing is taken.
  const unpaid = database();
  await place(unpaid);
  assert.deepEqual(
    await recordCreditRefund(
      unpaid.client,
      firstOrder(unpaid),
      parseRefund(refundOf("ref_1", 2556)),
    ),
    { status: "processed", outcome: null },
  );
  assert.equal(unpaid.ledger.length, 0);
});

test("a dispute is held; a payment of something else never reaches the credits", async () => {
  const db = database();
  await place(db);
  const order = firstOrder(db);
  await deliver(db, "payment.succeeded", paymentOf(order));
  assert.deepEqual(await deliver(db, "dispute.opened", { payment_id: "pay_fixture_1" }), {
    status: "held",
    outcome: "dispute",
  });
  assert.equal(order.status, "paid");
  assert.equal(db.balance(), 550);

  // A membership's payment: the credit order is not looked for by anything but its own keys,
  // nothing of the credits is written, and the membership's own code is asked for its order.
  const before = db.statements.length;
  const membership = paymentOf(order, {
    payment_id: "pay_fixture_7",
    subscription_id: "sub_fixture_7",
    metadata: {
      ahibizz_order_id: "7a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11",
      ahibizz_package: "startup",
    },
    product_cart: null,
    checkout_session_id: null,
    total_amount: 2551,
  });
  assert.equal((await deliver(db, "payment.succeeded", membership)).outcome, "retry");
  const asked = db.statements.slice(before);
  assert.equal(asked.filter((sql) => sql.includes("credit_")).length, 0);
  assert.ok(asked.some((sql) => sql.includes("FROM billing_order WHERE id=$1 AND mode=$2")));
  // A one-time payment that names a credit order which does not exist is nobody's: it waits as
  // an unknown reference and gives nothing.
  const unknown = paymentOf(order, {
    payment_id: "pay_fixture_8",
    metadata: { ahibizz_credit_order_id: "8a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11" },
    checkout_session_id: "cks_unknown",
  });
  assert.equal((await deliver(db, "payment.succeeded", unknown)).outcome, "retry");
  assert.equal(db.ledger.length, 1);
  assert.equal(db.balance(), 550);
});

test("the credit interfaces answer 404 while credits are not offered, and keep the order's rules", async () => {
  const orderId = "5a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11";
  const headers = { Origin: origin, "Content-Type": "application/json" };
  const post = (value: unknown, change: Record<string, string> = {}) =>
    new Request(`${origin}/api/checkout/credits`, {
      method: "POST",
      headers: { ...headers, ...change },
      body: JSON.stringify(value),
    });
  const answer = async (response: Response) => {
    assert.equal(response.headers.get("cache-control"), "no-store");
    return [response.status, await response.json()];
  };
  const off = createCreditHandlers(() => "off");
  const good = { requestId, pack: "small", theme: "dark" };
  assert.deepEqual(await answer(await off.order(post(good))), [404, { code: "NOT_FOUND" }]);
  assert.deepEqual(await answer(await off.state(new Request(`${origin}/api/checkout/credits`))), [
    404,
    { code: "NOT_FOUND" },
  ]);
  assert.deepEqual(
    await answer(
      await off.orderState(new Request(`${origin}/api/checkout/credits/orders/${orderId}`)),
    ),
    [404, { code: "NOT_FOUND" }],
  );

  const credits: BillingCredits = {
    async state() {
      return { balance: 200, packs: [], history: [], openOrder: null };
    },
    async createOrder(_headers, input) {
      creditOrderInput(input);
      return {
        status: 201,
        body: {
          orderId,
          checkoutUrl: "https://test.checkout.dodopayments.com/session/cks_fixture_1",
          mode: "test",
        },
      };
    },
    async readOrder(_headers, id) {
      return { orderId: id, pack: "small", credits: 200, state: "pending" };
    },
  };
  const on = createCreditHandlers(() => ({ members: credits, origin }));
  assert.equal((await on.order(post(good))).status, 201);
  assert.deepEqual(await answer(await on.order(post(good, { Origin: "https://evil.example" }))), [
    403,
    { code: "INVALID_ORIGIN" },
  ]);
  assert.deepEqual(await answer(await on.order(post(good, { "Content-Type": "text/plain" }))), [
    415,
    { code: "INVALID_CONTENT_TYPE" },
  ]);
  assert.deepEqual(await answer(await on.order(post({ ...good, credits: 5000 }))), [
    400,
    { code: "INVALID_INPUT" },
  ]);
  assert.deepEqual(await answer(await on.state(new Request(`${origin}/api/checkout/credits`))), [
    200,
    { balance: 200, packs: [], history: [], openOrder: null },
  ]);
  assert.deepEqual(
    await answer(
      await on.orderState(new Request(`${origin}/api/checkout/credits/orders/${orderId}`)),
    ),
    [200, { orderId, pack: "small", credits: 200, state: "pending" }],
  );
  assert.deepEqual(
    await answer(
      await on.orderState(new Request(`${origin}/api/checkout/credits/orders/${orderId}?paid=1`)),
    ),
    [400, { code: "INVALID_INPUT" }],
  );
});

test("a lost dispute takes the pack's credits back like a full refund, once", async () => {
  const db = database();
  await place(db);
  const order = firstOrder(db);
  await deliver(db, "payment.succeeded", paymentOf(order));
  const dodo = dodoFixture();
  dodo.payments.set("pay_fixture_1", paymentOf(order));
  const lost = { payment_id: "pay_fixture_1", dispute_id: "dsp_fixture_1" };
  assert.equal((await deliver(db, "dispute.lost", lost, dodo)).status, "processed");
  assert.equal(order.status, "refunded");
  assert.deepEqual(db.ledger.at(-1)?.entry_key, "refund:dispute_dsp_fixture_1");
  assert.equal(db.balance(), 0);
  await deliver(db, "dispute.lost", lost, dodo);
  assert.equal(db.ledger.length, 2, "a repeated event takes nothing twice");
  // Without the payment's amount it waits instead of guessing.
  const unknown = await deliver(db, "dispute.lost", { ...lost, dispute_id: "dsp_2" });
  assert.notEqual(unknown.status, "processed");
});
