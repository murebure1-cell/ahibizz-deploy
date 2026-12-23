import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { heldReasons } from "../src/lib/admin-billing";
import { frameBreakdown, frameReportsSuccess } from "../src/lib/billing-frame";
import { billingFrameLanguage } from "../src/lib/billing-theme";
import { eraseAccountRows, forgetBillingTables } from "../src/server/account-erasure";
import type { BillingConfig } from "../src/server/billing/config";
import { createDodoClient, parsePayment, parseSubscription } from "../src/server/billing/dodo";
import { requestLocale } from "../src/server/billing/http";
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
  assert.match(
    worker,
    /void runJob\("billing-sweep", \(\) =>\s+billingSweep\(pool, billing, createDodoClient\(billing\)\)/,
  );
  assert.match(worker, /if \(!sweeping && Date\.now\(\) - sweptAt >= 600000\)/);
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
    /billing=\{billingConfiguration\(\)\?\.mode \?\? null\}/,
  );
  const dashboard = read("src/components/admin/AdminDashboard.tsx");
  assert.match(dashboard, /<Memberships accountId=\{accountId\} billing=\{billing\} \/>/);
  assert.match(dashboard, /<AdminPayments accountId=\{accountId\} billing=\{billing\} \/>/);
  // No address, no request: null is what `useAdminResource` does not ask for.
  assert.match(
    read("src/components/admin/AdminPayments.tsx"),
    /useAdminResource\(\s*accountId,[^;]*\bbilling && `\/api\/admin\/uplate/,
  );
  assert.match(read("src/components/admin/admin-data.ts"), /if \(!path\) return;/);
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

// What a probe against Dodo's test mode found on 2026-12-06.
test("the frame's events are read where the library really puts them", () => {
  const breakdown = (message: Record<string, unknown>) => ({
    event_type: "checkout.breakdown",
    data: { message, timestamp: 1765000000000 },
  });
  // Startup, as the frame reported it.
  assert.deepEqual(
    frameBreakdown(
      breakdown({
        subTotal: 2551,
        total: 2551,
        currency: "EUR",
        finalTotal: 2551,
        finalTotalCurrency: "EUR",
      }),
    ),
    { amount: 2551, currency: "EUR" },
  );
  // Basic with free days left: charged today is the final total, zero.
  assert.deepEqual(
    frameBreakdown(
      breakdown({
        subTotal: 1529,
        total: 1529,
        currency: "EUR",
        finalTotal: 0,
        finalTotalCurrency: "EUR",
      }),
    ),
    { amount: 0, currency: "EUR" },
  );
  // Another currency is seen as such, so the screen can refuse it.
  assert.deepEqual(
    frameBreakdown(
      breakdown({ total: 2990, currency: "USD", finalTotal: 2990, finalTotalCurrency: "USD" }),
    ),
    { amount: 2990, currency: "USD" },
  );
  // The same fields directly in `data` are still read; nothing to read is nothing.
  assert.deepEqual(
    frameBreakdown({ event_type: "checkout.breakdown", data: { total: 2551, currency: "EUR" } }),
    { amount: 2551, currency: "EUR" },
  );
  assert.equal(frameBreakdown({ event_type: "checkout.breakdown" }), null);
  assert.equal(frameBreakdown(breakdown({ subTotal: 2551 })), null);
  assert.equal(
    frameReportsSuccess({
      event_type: "checkout.status",
      data: { message: { status: "succeeded" }, timestamp: 1 },
    }),
    true,
  );
  assert.equal(
    frameReportsSuccess({ event_type: "checkout.status", data: { status: "succeeded" } }),
    true,
  );
  assert.equal(
    frameReportsSuccess({ event_type: "checkout.status", data: { message: { status: "failed" } } }),
    false,
  );
  assert.equal(frameReportsSuccess({ event_type: "checkout.redirect_requested" }), true);
  assert.equal(frameReportsSuccess({ event_type: "checkout.pay_button_clicked" }), false);
  const screen = read("src/components/billing/PaymentScreen.tsx");
  assert.match(screen, /const charge = frameBreakdown\(event\);/);
  assert.doesNotMatch(screen, /data\.finalTotal/);
});

test("a late confirmation after a reported payment is said calmly, and two requests at once wait", () => {
  const screen = read("src/components/billing/PaymentScreen.tsx");
  assert.match(screen, /state\.failures = answer === null \? state\.failures \+ 1 : 0;/);
  assert.match(screen, /const late = reported\.current && state\.failures >= 3;/);
  assert.match(screen, /const wait = late \? 15000 : 5000;/);
  assert.match(
    screen,
    /Plaćanje je primljeno\. Potvrda kasni; članarina će se uključiti čim stigne\./,
  );
  // The calm state stands in the frame's place before any error could.
  assert.ok(screen.indexOf("{delayed ? (") > 0);
  assert.ok(
    screen.indexOf("{delayed ? (") < screen.indexOf("{t(limited ? limitError : genericError)}"),
  );
  assert.match(screen, /code === "ORDER_IN_PROGRESS" && waits\.current < 10/);
  // A card whose brand Dodo did not name is "Kartica •••• 4444".
  assert.match(
    read("src/components/billing/MembershipScreen.tsx"),
    /state\.card\.network \? cardName\(state\.card\.network\) : t\("Kartica"\)/,
  );
});

test("the frame's language follows the request, and no preference means Bosnian, shown in Croatian", () => {
  const locale = (headers: Record<string, string>) => requestLocale(new Headers(headers));
  assert.equal(locale({}), "bs");
  assert.equal(locale({ "accept-language": "*" }), "bs");
  assert.equal(locale({ "accept-language": "" }), "bs");
  assert.equal(locale({ "accept-language": "bs-BA,bs;q=0.9" }), "bs");
  assert.equal(locale({ "accept-language": "hr-HR" }), "bs");
  assert.equal(locale({ "accept-language": "de-DE,de;q=0.9" }), "de");
  assert.equal(locale({ "accept-language": "en-US" }), "en");
  // A language chosen by hand wins over the device.
  assert.equal(locale({ "accept-language": "de", cookie: "a=1; ahibizz-lang=tr" }), "tr");
  assert.equal(billingFrameLanguage(locale({})), "hr");
  assert.equal(billingFrameLanguage(locale({ "accept-language": "*" })), "hr");
});

test("the administration's screens word themselves by the mode the server rendered with", () => {
  // The mode given, not what has loaded: the words are right before the first answer.
  const memberships = read("src/components/admin/Memberships.tsx");
  assert.match(memberships, /\{billing !== "live" && \(/);
  assert.match(
    memberships,
    /Naplata je isključena\. Članarina se mijenja ručno, na kartici člana\./,
  );
  assert.match(memberships, /\.\.\.\(billing\s+\? \[/);
  const payments = read("src/components/admin/AdminPayments.tsx");
  assert.match(payments, /if \(!billing\)\s+return/);
  assert.match(payments, /\{billing === "test" && \(/);
  for (const screen of [memberships, payments])
    assert.match(screen, /Naplata radi u probnom načinu: uplate ovdje nisu pravi novac\./);
});

test("resolving a held payment is a note, and the screen never says that it releases anything", () => {
  const sheet = read("src/components/admin/MembershipBilling.tsx");
  assert.match(sheet, /"\/api\/checkout\/admin\/resolve"/);
  assert.match(sheet, /disabled=\{saving \|\| !note\.trim\(\)\}/);
  assert.match(sheet, /Ovim se samo bilježi šta je utvrđeno\. Ništa se ne uključuje/);
  assert.doesNotMatch(sheet, /oslobo|pust|odobri/i);
});

// What the second probe (a full-access test key, 2026-12-06) left to fix.
test("a subscription's succeeded payments are listed by its id", async () => {
  const calls: string[] = [];
  const client = createDodoClient(config, async (url, init) => {
    calls.push(`${init.method} ${url}`);
    return Response.json({
      items: [
        { payment_id: "pay_fixture_2", status: "succeeded", total_amount: 2551 },
        { payment_id: "pay_fixture_1", status: "succeeded", total_amount: 2551 },
      ],
    });
  });
  assert.deepEqual(await client.listSubscriptionPayments("sub_fixture_1"), [
    "pay_fixture_2",
    "pay_fixture_1",
  ]);
  assert.deepEqual(calls, [
    "GET https://test.dodopayments.com/payments?subscription_id=sub_fixture_1&status=succeeded&page_size=100",
  ]);
  const broken = createDodoClient(config, async () => Response.json({ payments: [] }));
  await assert.rejects(broken.listSubscriptionPayments("sub_fixture_1"));
  // The sweep reads them for a granted subscription half an hour past its paid time.
  const sweep = read("src/server/billing/sweep.ts");
  assert.match(sweep, /granted AND paid_through < \$1::timestamptz - interval '30 minutes'/);
  assert.doesNotMatch(sweep, /interval '2 days'/);
});

test("the new-card page: no amount promised, no invoice claimed for nothing charged, a dim disabled action", () => {
  const screen = read("src/components/billing/PaymentScreen.tsx");
  assert.match(
    screen,
    /\{!cardUpdate && \(\s+<div className=\{rowStyles\.row\}>\s+<span className=\{`\$\{rowStyles\.text\} \$\{pay\.strong\}`\}>\{t\("Danas plaćaš"\)\}<\/span>/,
  );
  // Whatever total the frame reports for that page (it said 0) is accepted: nothing is compared.
  assert.match(screen, /case "checkout\.breakdown": \{[^}]*?if \(cardUpdate\) return;/s);
  const paid = read("src/components/billing/PaidResult.tsx");
  assert.match(paid, /t\("Članarina se već vidi u aplikaciji\."\)/);
  assert.equal(paid.split("Račun je poslan na email.").length - 1, 1);
  assert.match(
    read("src/components/billing/billing.module.css"),
    /\.choice:disabled \.choiceText \.choiceAction \{\s+color: var\(--ui-muted\);/,
  );
});
