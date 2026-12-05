import assert from "node:assert/strict";
import test from "node:test";
import type { BillingConfig } from "../src/server/billing/config";
import {
  createDodoClient,
  DodoError,
  parsePayment,
  parseSubscription,
} from "../src/server/billing/dodo";

const config: BillingConfig = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: "whsec_Zml4dHVyZQ==",
  products: { basic: "pdt_basic", startup: "pdt_startup", business: "pdt_business" },
};
type Call = { url: string; init: RequestInit };
/** A faked transport: no request ever leaves the process. */
function transport(answers: (Response | Error)[]) {
  const calls: Call[] = [];
  return {
    calls,
    send: async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const answer = answers.shift();
      if (!answer) throw new Error("No answer left in the fixture.");
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}
const json = (body: unknown, status = 200) => Response.json(body, { status });
const refused = (code: string, status: number) => (error: unknown) =>
  error instanceof DodoError && error.code === code && error.status === status;

const payment = {
  payment_id: "pay_fixture_1",
  status: "succeeded",
  total_amount: 2551,
  currency: "EUR",
  tax: 371,
  settlement_amount: 2551,
  settlement_currency: "EUR",
  settlement_tax: 371,
  subscription_id: "sub_fixture_1",
  customer: { customer_id: "cus_fixture_1", email: "osoba@fixture.invalid", name: "Osoba" },
  metadata: { ahibizz_order_id: "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11", extra: 5 },
  product_cart: null,
  refunds: [],
  disputes: [],
  checkout_session_id: "cks_fixture_1",
  charge_type: "new",
  error_code: null,
  card_last_four: "4242",
  card_network: "visa",
  created_at: "2026-12-05T09:00:00Z",
};
const subscription = {
  subscription_id: "sub_fixture_1",
  status: "active",
  product_id: "pdt_startup",
  quantity: 1,
  currency: "EUR",
  next_billing_date: "2027-01-05T09:00:00Z",
  previous_billing_date: "2026-12-05T09:00:00Z",
  cancel_at_next_billing_date: false,
  cancelled_at: null,
  customer: { customer_id: "cus_fixture_1" },
  metadata: {},
  scheduled_change: {
    id: "sch_1",
    product_id: "pdt_business",
    quantity: 1,
    effective_at: "2027-01-05T09:00:00Z",
    created_at: "2026-12-06T09:00:00Z",
  },
};

test("every call carries the key, JSON, no redirect, no cache and a time limit", async () => {
  const fake = transport([
    json({ session_id: "cks_fixture_1", checkout_url: "https://x.example" }),
  ]);
  const client = createDodoClient(config, fake.send);
  assert.deepEqual(await client.createCheckout({ product_cart: [] }), {
    sessionId: "cks_fixture_1",
    checkoutUrl: "https://x.example",
  });
  const [call] = fake.calls;
  assert.equal(call?.url, "https://test.dodopayments.com/checkouts");
  assert.equal(call?.init.method, "POST");
  assert.deepEqual(call?.init.headers, {
    Authorization: "Bearer dodo_test_fixture",
    "Content-Type": "application/json",
  });
  assert.equal(call?.init.redirect, "error");
  assert.equal(call?.init.cache, "no-store");
  assert.ok(call?.init.signal instanceof AbortSignal);
  assert.equal(call?.init.body, JSON.stringify({ product_cart: [] }));
});

test("a GET is repeated once after a network error or a 5xx; a changing call never", async () => {
  const afterError = transport([new Error("network"), json(payment)]);
  assert.equal(
    (await createDodoClient(config, afterError.send).readPayment("pay_fixture_1")).totalAmount,
    2551,
  );
  assert.equal(afterError.calls.length, 2);
  const afterFailure = transport([json({ code: "INTERNAL" }, 500), json(subscription)]);
  assert.equal(
    (await createDodoClient(config, afterFailure.send).readSubscription("sub_fixture_1")).status,
    "active",
  );
  assert.equal(afterFailure.calls.length, 2);
  const twice = transport([json({}, 503), json({ code: "DOWN" }, 503)]);
  await assert.rejects(
    createDodoClient(config, twice.send).readPayment("pay_fixture_1"),
    refused("DOWN", 503),
  );
  assert.equal(twice.calls.length, 2);

  const post = transport([new Error("network")]);
  await assert.rejects(
    createDodoClient(config, post.send).createCheckout({}),
    refused("DODO_UNREACHABLE", 502),
  );
  assert.equal(post.calls.length, 1);
  const patch = transport([json({ code: "INTERNAL" }, 500)]);
  await assert.rejects(
    createDodoClient(config, patch.send).patchSubscription("sub_fixture_1", {
      cancel_at_next_billing_date: true,
    }),
    refused("INTERNAL", 500),
  );
  assert.equal(patch.calls.length, 1);
  assert.equal(patch.calls[0]?.init.body, JSON.stringify({ cancel_at_next_billing_date: true }));
});

test("a refusal carries Dodo's code when it is a string; a wrong field type is an invalid answer", async () => {
  await assert.rejects(
    createDodoClient(config, transport([json({ code: "PLAN_LOCKED" }, 409)]).send).changePlan(
      "sub_fixture_1",
      {},
    ),
    refused("PLAN_LOCKED", 409),
  );
  await assert.rejects(
    createDodoClient(config, transport([json({ code: 7 }, 422)]).send).changePlan("sub_1", {}),
    refused("DODO_ERROR", 422),
  );
  for (const broken of [
    { ...payment, total_amount: "2551" },
    { ...payment, payment_id: 5 },
    { ...payment, customer: null },
    { ...payment, created_at: "sometime" },
    { ...payment, product_cart: [{ product_id: "pdt_startup", quantity: "1" }] },
    [],
  ])
    await assert.rejects(
      createDodoClient(config, transport([json(broken)]).send).readPayment("pay_fixture_1"),
      refused("DODO_INVALID_RESPONSE", 502),
    );
  await assert.rejects(
    createDodoClient(
      config,
      transport([json({ ...subscription, status: "trialing" })]).send,
    ).readSubscription("sub_fixture_1"),
    refused("DODO_INVALID_RESPONSE", 502),
  );
  // An id that could change the path is refused before any request is made.
  const none = transport([]);
  await assert.rejects(
    createDodoClient(config, none.send).readPayment("../products"),
    refused("DODO_INVALID_ARGUMENT", 400),
  );
  assert.equal(none.calls.length, 0);
});

test("a payment and a subscription are read field by field", () => {
  const read = parsePayment(payment);
  assert.equal(read.paymentId, "pay_fixture_1");
  assert.equal(read.customerId, "cus_fixture_1");
  assert.equal(read.checkoutSessionId, "cks_fixture_1");
  assert.equal(read.productCart, null);
  assert.equal(read.cardNetwork, "visa");
  assert.equal(read.cardLastFour, "4242");
  // Only string metadata is kept.
  assert.deepEqual(read.metadata, { ahibizz_order_id: "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11" });
  assert.equal(read.createdAt.toISOString(), "2026-12-05T09:00:00.000Z");
  const sub = parseSubscription(subscription);
  assert.equal(sub.cancelAtNextBillingDate, false);
  assert.equal(sub.cancelledAt, null);
  assert.equal(sub.scheduledChange?.productId, "pdt_business");
  assert.equal(sub.scheduledChange?.effectiveAt.toISOString(), "2027-01-05T09:00:00.000Z");
  assert.equal(
    parseSubscription({ ...subscription, scheduled_change: null }).scheduledChange,
    null,
  );
});

test("the other calls: paths, bodies and what counts as done", async () => {
  const scheduled = transport([new Response(null, { status: 204 }), json({}, 404)]);
  const client = createDodoClient(config, scheduled.send);
  await client.cancelScheduledChange("sub_fixture_1");
  await client.cancelScheduledChange("sub_fixture_1");
  assert.equal(
    scheduled.calls[0]?.url,
    "https://test.dodopayments.com/subscriptions/sub_fixture_1/change-plan/scheduled",
  );
  assert.equal(scheduled.calls[0]?.init.method, "DELETE");

  const card = transport([
    json({ payment_link: "https://test.checkout.dodopayments.com/x", payment_id: null }),
  ]);
  const update = await createDodoClient(config, card.send).updatePaymentMethod(
    "sub_fixture_1",
    "https://ahibizz.example/naplata",
  );
  assert.equal(update.paymentLink, "https://test.checkout.dodopayments.com/x");
  assert.equal(update.expiresOn, null);
  assert.equal(
    card.calls[0]?.init.body,
    JSON.stringify({ type: "new", return_url: "https://ahibizz.example/naplata" }),
  );

  const checkout = transport([
    json({ id: "cks_fixture_1", payment_id: null, payment_status: null }),
  ]);
  assert.deepEqual(await createDodoClient(config, checkout.send).readCheckout("cks_fixture_1"), {
    id: "cks_fixture_1",
    paymentId: null,
    paymentStatus: null,
  });

  const ledger = transport([
    json({
      items: [
        {
          id: "led_1",
          event_type: "payment_fees",
          amount: 115,
          currency: "EUR",
          is_credit: false,
          created_at: "2026-12-05T09:00:05Z",
        },
      ],
    }),
  ]);
  const entries = await createDodoClient(config, ledger.send).readLedger("pay_fixture_1");
  assert.equal(
    ledger.calls[0]?.url,
    "https://test.dodopayments.com/balances/ledger?reference_object_id=pay_fixture_1&page_size=100",
  );
  assert.deepEqual(
    entries.map((entry) => [entry.id, entry.eventType, entry.amount, entry.isCredit]),
    [["led_1", "payment_fees", 115, false]],
  );
});

test("an invoice is PDF bytes or an invalid answer", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 fixture");
  const good = transport([new Response(pdf, { headers: { "Content-Type": "application/pdf" } })]);
  const bytes = await createDodoClient(config, good.send).readInvoicePdf("pay_fixture_1");
  assert.equal(new TextDecoder().decode(bytes), "%PDF-1.7 fixture");
  assert.equal(good.calls[0]?.url, "https://test.dodopayments.com/invoices/payments/pay_fixture_1");
  await assert.rejects(
    createDodoClient(config, transport([new Response("<html>")]).send).readInvoicePdf("pay_1"),
    refused("DODO_INVALID_RESPONSE", 502),
  );
  const large = new Uint8Array(5 * 1024 * 1024 + 1);
  large.set(pdf);
  await assert.rejects(
    createDodoClient(config, transport([new Response(large)]).send).readInvoicePdf("pay_1"),
    refused("DODO_INVALID_RESPONSE", 502),
  );
});
