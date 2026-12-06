import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { heldReasons } from "../src/lib/admin-billing";
import { eraseAccountRows, forgetBillingTables } from "../src/server/account-erasure";
import type { BillingConfig } from "../src/server/billing/config";
import { parsePayment, parseSubscription } from "../src/server/billing/dodo";
import { orderLimit } from "../src/server/billing/orders";
import {
  type Db,
  type SubscriptionRow,
  settleSubscription,
} from "../src/server/billing/subscriptions";
import { processingErrorAttempts } from "../src/server/billing/webhook";

// The defects an independent review found on 2026-12-05, each with what must hold now. What needs
// real rows (a trial's whole life, the sweep in both modes, erasure) is in
// tests/integration/billing.test.mjs under "review:".
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const config: BillingConfig = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: "whsec_Zml4dHVyZQ==",
  products: { basic: "pdt_basic", startup: "pdt_startup", business: "pdt_business" },
};

test("a test configuration never touches a live subscription, whatever its state", async () => {
  const past = new Date("2026-11-01T10:00:00Z");
  const now = new Date("2026-12-05T10:00:00Z");
  const sub: SubscriptionRow = {
    id: "5a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11",
    user_id: "member-1",
    mode: "live",
    dodo_subscription_id: "sub_fixture_1",
    order_id: "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11",
    package: "startup",
    product_id: "pdt_startup",
    status: "cancelled",
    trial: false,
    cancel_at_period_end: true,
    paid_through: past,
    granted: true,
    refund_revoked_at: null,
    scheduled_package: null,
    scheduled_effective_at: null,
    last_event_at: past,
  };
  const statements: string[] = [];
  const client = {
    async query(sql: string) {
      statements.push(sql);
      if (sql.startsWith("SELECT user_id FROM billing_subscription"))
        return { rows: [{ user_id: sub.user_id }], rowCount: 1 };
      if (sql.includes("FROM auth_user WHERE id=$1 FOR UPDATE")) return { rows: [{}], rowCount: 1 };
      if (sql.includes("FROM billing_subscription WHERE id=$1 FOR UPDATE"))
        return { rows: [{ ...sub }], rowCount: 1 };
      throw new Error(`A live subscription was touched under a test configuration: ${sql}`);
    },
  } as unknown as Db;
  await settleSubscription(client, config, sub.id, now);
  assert.equal(statements.filter((sql) => /^(?:UPDATE|INSERT|DELETE)/.test(sql)).length, 0);
  // The sweep picks rows of the other mode only when they are test rows under a live flag.
  const sweep = read("src/server/billing/sweep.ts");
  assert.match(sweep, /OR \(mode='test' AND \$2='live'\)/);
  assert.doesNotMatch(sweep, /mode <> \$2/);
});

test("an empty string in an optional Dodo field is absent; a required one stays strict", () => {
  const payment = {
    payment_id: "pay_fixture_1",
    status: "succeeded",
    total_amount: 2551,
    currency: "EUR",
    tax: null,
    settlement_amount: null,
    settlement_currency: "",
    settlement_tax: null,
    subscription_id: "",
    customer: { customer_id: "cus_fixture_1" },
    metadata: {},
    product_cart: null,
    checkout_session_id: "",
    charge_type: "",
    error_code: "",
    card_last_four: "",
    card_network: "",
    created_at: "2026-12-05T09:00:00Z",
  };
  const read = parsePayment(payment);
  assert.deepEqual(
    [
      read.settlementCurrency,
      read.subscriptionId,
      read.checkoutSessionId,
      read.chargeType,
      read.errorCode,
      read.cardLastFour,
      read.cardNetwork,
    ],
    [null, null, null, null, null, null, null],
  );
  for (const required of ["payment_id", "currency", "created_at"])
    assert.throws(() => parsePayment({ ...payment, [required]: "" }), required);
  const subscription = {
    subscription_id: "sub_fixture_1",
    status: "active",
    product_id: "pdt_startup",
    quantity: 1,
    currency: "EUR",
    next_billing_date: "2027-01-05T09:00:00Z",
    previous_billing_date: "",
    cancel_at_next_billing_date: false,
    cancelled_at: "",
    customer: { customer_id: "cus_fixture_1" },
    metadata: {},
    scheduled_change: null,
  };
  const sub = parseSubscription(subscription);
  assert.equal(sub.previousBillingDate, null);
  assert.equal(sub.cancelledAt, null);
  assert.throws(() => parseSubscription({ ...subscription, next_billing_date: "" }));
  assert.throws(() => parseSubscription({ ...subscription, product_id: "" }));
});

test("the mail worker starts the sweep and never waits for it, one at a time", () => {
  const worker = read("src/server/moderation/mail-worker.ts");
  assert.doesNotMatch(worker, /await billingSweep\(/);
  assert.match(worker, /void billingSweep\(pool, billing, createDodoClient\(billing\)\)/);
  assert.match(worker, /if \(!sweeping && Date\.now\(\) - sweptAt >= 600000\)/);
  assert.match(worker, /\.catch\(\(\) => console\.error\("Billing sweep unavailable\."\)\)/);
  assert.match(worker, /sweeping = false;/);
});

test("an event that cannot be applied has a reason the administration can read", () => {
  assert.equal(processingErrorAttempts, 12);
  for (const outcome of ["refund_amount_unknown", "invalid_event", "processing_error"]) {
    assert.match(heldReasons[outcome] ?? "", /^[a-zčćšžđ ]{5,40}$/, outcome);
    assert.notEqual(heldReasons[outcome], outcome);
  }
  const webhook = read("src/server/billing/webhook.ts");
  assert.match(webhook, /THEN 'processing_error' ELSE outcome END/);
});

test("old held bodies are emptied too: resolved after 90 days, unresolved after 180", () => {
  const sweep = read("src/server/billing/sweep.ts");
  assert.match(sweep, /status='held' AND resolved_at < \$1::timestamptz - interval '90 days'/);
  assert.match(
    sweep,
    /resolved_at IS NULL\s+AND received_at < \$1::timestamptz - interval '180 days'/,
  );
});

test("erasure on a database without the billing tables names none of them", async () => {
  forgetBillingTables();
  const statements: string[] = [];
  const client = {
    async query(sql: string) {
      statements.push(sql);
      // As on a database where migration 0079 has not run: the one question whether the tables
      // are there is answered "no", and any statement on a billing table is an error.
      if (sql.includes("to_regclass")) return { rows: [{ present: false }], rowCount: 1 };
      if (/billing_/.test(sql)) throw new Error("relation does not exist");
      return { rows: [], rowCount: 0 };
    },
  };
  await eraseAccountRows(
    client as never,
    { id: "member-1", email: "member@fixture.invalid" },
    "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11",
    "owner-1",
    null,
  );
  assert.ok(statements.length >= 5);
  assert.deepEqual(
    statements.filter((sql) => /billing_/.test(sql)),
    ["SELECT to_regclass('billing_customer') IS NOT NULL AS present"],
  );
  // Asked once per process: a second erasure does not ask again.
  statements.length = 0;
  await eraseAccountRows(
    client as never,
    { id: "member-2", email: "member2@fixture.invalid" },
    "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a12",
    "owner-1",
    null,
  );
  assert.equal(statements.filter((sql) => /billing_/.test(sql)).length, 0);
  forgetBillingTables();
  // With billing on the check looks at the current mode's rows only.
  const asked: unknown[][] = [];
  await assert.rejects(
    eraseAccountRows(
      {
        async query(sql: string, values: unknown[]) {
          if (sql.includes("FROM billing_subscription")) {
            asked.push(values);
            return { rows: [{}], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
      } as never,
      { id: "member-1", email: "member@fixture.invalid" },
      "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11",
      "owner-1",
      config,
    ),
    (error) => (error as { code?: string }).code === "SUBSCRIPTION_ACTIVE",
  );
  assert.deepEqual(asked, [["member-1", "test"]]);
});

test("the pages of billing ask the gate first, like every page of the app, and start the free year", () => {
  for (const page of ["page.tsx", "basic/page.tsx", "placanje/page.tsx", "povratak/page.tsx"]) {
    const source = read(`src/app/(public)/naplata/${page}`);
    // While the app is closed the layout's gate sends a member to "Uskoro otvaramo" whatever
    // the page would answer, so the page does not try to answer first.
    const gate = source.indexOf("await requireOpen();");
    const billing = source.search(/billingService\(\)|billingConfiguration\(\)/);
    assert.ok(gate > 0 && billing > gate, page);
    assert.doesNotMatch(source, /notFound\(\);\s+await requireOpen\(\);/, page);
  }
  for (const page of ["page.tsx", "basic/page.tsx"])
    assert.match(
      read(`src/app/(public)/naplata/${page}`),
      /await startFreeTerm\(service\.pool, /,
      page,
    );
  // Still only while billing is on.
  assert.match(read("src/server/billing/free-term.ts"), /if \(!billing \|\| closed\(\)\) return;/);
});

test("with billing off the administration asks nothing of billing", () => {
  assert.match(
    read("src/app/(public)/administracija/page.tsx"),
    /billing=\{billingConfiguration\(\) !== null\}/,
  );
  assert.match(
    read("src/components/admin/AdminDashboard.tsx"),
    /<Memberships accountId=\{initial\.id\} billing=\{billing\} \/>/,
  );
  const hook = read("src/components/admin/MembershipBilling.tsx");
  assert.match(hook, /if \(!enabled\) return;\s+read\(\)/);
  assert.match(read("src/components/admin/Memberships.tsx"), /billing: billingOn = false/);
});

test("more than five orders in ten minutes are refused, and the screen says so plainly", () => {
  assert.equal(orderLimit, 5);
  const orders = read("src/server/billing/orders.ts");
  assert.match(orders, /> orderLimit\) refuse\(429, "TOO_MANY_ORDERS"\)/);
  const screen = read("src/components/billing/PaymentScreen.tsx");
  assert.match(screen, /setLimited\(code === "TOO_MANY_ORDERS"\)/);
  assert.match(screen, /Previše pokušaja zaredom\. Sačekaj nekoliko minuta pa pokušaj ponovo\./);
});

test("with billing off but its tables there, an erased account still loses its billing data", async () => {
  forgetBillingTables();
  const statements: string[] = [];
  const client = {
    async query(sql: string) {
      statements.push(sql);
      if (sql.includes("to_regclass")) return { rows: [{ present: true }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
  };
  await eraseAccountRows(
    client as never,
    { id: "member-1", email: "member@fixture.invalid" },
    "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11",
    "owner-1",
    null,
  );
  const billing = statements.filter((sql) => /billing_/.test(sql));
  // Billing is off, so nothing asks whether a subscription is running.
  assert.equal(billing.filter((sql) => /^SELECT 1 FROM billing_subscription/.test(sql)).length, 0);
  // The card, the Dodo customer and the event bodies go all the same.
  assert.ok(billing.some((sql) => /UPDATE billing_webhook_inbox i SET body='\{\}'/.test(sql)));
  assert.ok(
    billing.some((sql) => sql.includes("SET card_network=NULL, card_last4=NULL WHERE user_id=$1")),
  );
  assert.ok(billing.some((sql) => sql.startsWith("DELETE FROM billing_customer WHERE user_id=$1")));
  assert.ok(
    billing.some((sql) => sql.startsWith("DELETE FROM billing_free_term WHERE user_id=$1")),
  );
  // Orders, subscriptions, payments and periods are kept: they hold no name and no address.
  assert.equal(
    billing.filter((sql) => /DELETE FROM billing_(?:order|subscription|payment|period)/.test(sql))
      .length,
    0,
  );
  forgetBillingTables();
});
