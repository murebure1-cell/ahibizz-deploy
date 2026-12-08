import assert from "node:assert/strict";
import test from "node:test";
import { AccountAccessError } from "../src/server/auth/accounts";
import type { BillingConfig } from "../src/server/billing/config";
import type { DodoProduct } from "../src/server/billing/dodo";
import {
  checkoutAccepted,
  checkoutBody,
  forgetProductCheck,
  orderDecision,
  orderInput,
  type PurchaseFacts,
  purchasable,
  verifyProducts,
} from "../src/server/billing/orders";

// Order creation against real rows (replay, an open order reused, Dodo's refusals, a lost answer)
// runs in tests/integration/billing.test.mjs; here are its rules, one by one.
const config: BillingConfig = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: "whsec_Zml4dHVyZQ==",
  products: { basic: "pdt_basic", startup: "pdt_startup", business: "pdt_business" },
};
const now = new Date("2026-12-05T10:00:00Z");
const days = (count: number) => new Date(now.getTime() + count * 86400000);
const member: PurchaseFacts = {
  role: "member",
  founder: false,
  name: "Osoba Primjer",
  email: "osoba@fixture.invalid",
  held: "basic",
  subscribed: false,
  freeUntil: null,
  customerId: null,
};
const requestId = "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11";

test("an order takes exactly its four fields", () => {
  const good = { requestId, package: "startup", theme: "light", retry: false };
  assert.deepEqual(orderInput(good), good);
  const invalid = (error: unknown) =>
    error instanceof AccountAccessError && error.status === 400 && error.code === "INVALID_INPUT";
  for (const bad of [
    null,
    [],
    "startup",
    { ...good, requestId: "1" },
    { ...good, requestId: 5 },
    { ...good, package: "enterprise" },
    { ...good, theme: "system" },
    { ...good, retry: "false" },
    { ...good, amount: 1 },
    { requestId, package: "startup", theme: "light" },
  ])
    assert.throws(() => orderInput(bad), invalid, JSON.stringify(bad));
});

test("who may order what: the administration and the founder nothing, a subscriber nothing more", () => {
  assert.deepEqual(orderDecision({ ...member, role: "owner" }, "startup", now), {
    refusal: "NOT_ELIGIBLE",
  });
  assert.deepEqual(orderDecision({ ...member, founder: true }, "business", now), {
    refusal: "NOT_ELIGIBLE",
  });
  assert.deepEqual(orderDecision({ ...member, subscribed: true }, "business", now), {
    refusal: "ALREADY_SUBSCRIBED",
  });
  assert.deepEqual(orderDecision({ ...member, held: "business" }, "startup", now), {
    refusal: "PACKAGE_BELOW_CURRENT",
  });
  assert.deepEqual(orderDecision({ ...member, held: "startup" }, "startup", now), { trialDays: 0 });
  assert.deepEqual(orderDecision(member, "business", now), { trialDays: 0 });
  // A paid package never carries free days, whatever is left of the Basic year.
  assert.deepEqual(orderDecision({ ...member, freeUntil: days(10) }, "startup", now), {
    trialDays: 0,
  });
});

test("Basic: free without a term or with more than 30 days left, then its free days as the trial", () => {
  assert.deepEqual(orderDecision(member, "basic", now), { refusal: "BASIC_FREE" });
  assert.deepEqual(orderDecision({ ...member, freeUntil: days(31) }, "basic", now), {
    refusal: "BASIC_FREE",
  });
  assert.deepEqual(
    orderDecision({ ...member, freeUntil: new Date(days(30).getTime() + 1) }, "basic", now),
    { refusal: "BASIC_FREE" },
  );
  assert.deepEqual(orderDecision({ ...member, freeUntil: days(30) }, "basic", now), {
    trialDays: 30,
  });
  assert.deepEqual(orderDecision({ ...member, freeUntil: days(6.2) }, "basic", now), {
    trialDays: 7,
  });
  assert.deepEqual(orderDecision({ ...member, freeUntil: days(0) }, "basic", now), {
    trialDays: 0,
  });
  // The free year is over: Basic is bought and charged today.
  assert.deepEqual(orderDecision({ ...member, freeUntil: days(-40) }, "basic", now), {
    trialDays: 0,
  });
  assert.deepEqual(purchasable(member, now), ["startup", "business"]);
  assert.deepEqual(purchasable({ ...member, freeUntil: days(3) }, now), [
    "basic",
    "startup",
    "business",
  ]);
  assert.deepEqual(purchasable({ ...member, held: "startup", freeUntil: days(3) }, now), [
    "startup",
    "business",
  ]);
  assert.deepEqual(purchasable({ ...member, subscribed: true }, now), []);
});

const order = {
  orderId: "5a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11",
  package: "startup",
  productId: "pdt_startup",
  theme: "dark",
  retry: false,
  trialDays: 0,
  mode: "test",
  origin: "https://ahibizz.example",
  locale: "bs",
  customer: { email: "osoba@fixture.invalid", name: "Osoba Primjer" },
} as const;

test("the checkout body is exactly the specified one: cards only, one page, our theme", () => {
  const body = checkoutBody(order);
  const { theme_config: themeConfig, ...customization } = body.customization as Record<
    string,
    unknown
  >;
  assert.deepEqual(
    { ...body, customization },
    {
      product_cart: [{ product_id: "pdt_startup", quantity: 1 }],
      customer: { email: "osoba@fixture.invalid", name: "Osoba Primjer" },
      return_url:
        "https://ahibizz.example/naplata/povratak?narudzba=5a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11",
      metadata: {
        ahibizz_order_id: "5a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11",
        ahibizz_package: "startup",
        ahibizz_mode: "test",
      },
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
        theme: "dark",
        show_order_details: false,
        show_on_demand_tag: false,
        force_language: "hr",
      },
    },
  );
  const config = themeConfig as { pay_button_text: string; light: object; dark: object };
  assert.equal(config.pay_button_text, "Plati 25,51 €");
  assert.equal(Object.keys(config.light).length, 16);
  assert.equal(Object.keys(config.dark).length, 16);
  // Never sent: a billing currency, a confirmation, a cancel address, a billing address.
  for (const absent of ["billing_currency", "confirm", "cancel_url", "billing_address"])
    assert.equal(Object.hasOwn(body, absent), false, absent);
  assert.equal(Object.hasOwn(body, "subscription_data"), false);
});

test("the checkout body follows the order: known customer, theme, language, retry and trial", () => {
  const known = checkoutBody({ ...order, customer: { customerId: "cus_fixture_1" } });
  assert.deepEqual(known.customer, { customer_id: "cus_fixture_1" });
  const text = (body: Record<string, unknown>) =>
    (body.customization as { theme_config: { pay_button_text: string } }).theme_config
      .pay_button_text;
  const customization = (body: Record<string, unknown>) =>
    body.customization as { theme: string; force_language: string };
  const retried = checkoutBody({ ...order, theme: "light", retry: true, locale: "tr" });
  // The frame is forced into Turkish for this order, so its button is Turkish too.
  assert.equal(text(retried), "Tekrar dene · 25,51 €");
  assert.equal(customization(retried).theme, "light");
  assert.equal(customization(retried).force_language, "tr");
  for (const [locale, language] of [
    ["en", "en"],
    ["de", "de"],
    ["ar", "ar"],
  ] as const)
    assert.equal(customization(checkoutBody({ ...order, locale })).force_language, language);
  const trial = checkoutBody({
    ...order,
    package: "basic",
    productId: "pdt_basic",
    trialDays: 12,
    retry: true,
  });
  assert.deepEqual(trial.subscription_data, { trial_period_days: 12 });
  assert.equal(text(trial), "Plati Basic");
  assert.deepEqual(trial.product_cart, [{ product_id: "pdt_basic", quantity: 1 }]);
});

test("a checkout answer counts only with a session id and a page on Dodo's own host", () => {
  const good = {
    sessionId: "cks_fixture_1",
    checkoutUrl: "https://test.checkout.dodopayments.com/session/cks_fixture_1",
  };
  assert.equal(checkoutAccepted(config, good), true);
  assert.equal(
    checkoutAccepted(
      { mode: "live" },
      { ...good, checkoutUrl: "https://checkout.dodopayments.com/session/cks_fixture_1" },
    ),
    true,
  );
  for (const [change, mode] of [
    [{ sessionId: "sess_1" }, "test"],
    [{ sessionId: "" }, "test"],
    [{ checkoutUrl: "http://test.checkout.dodopayments.com/session/x" }, "test"],
    [{ checkoutUrl: "https://test.checkout.dodopayments.com.example.net/x" }, "test"],
    [{ checkoutUrl: "https://dodopayments.com.example.net/x" }, "live"],
    [{ checkoutUrl: "https://evil.example/?next=.dodopayments.com" }, "live"],
    [{ checkoutUrl: "https://user@test.checkout.dodopayments.com/x" }, "test"],
    [{ checkoutUrl: "https://test.checkout.dodopayments.com:8443/x" }, "test"],
    // In test mode the host must be the test one.
    [{ checkoutUrl: "https://checkout.dodopayments.com/session/x" }, "test"],
    // In live mode a test page is refused.
    [{ checkoutUrl: "https://test.checkout.dodopayments.com/session/x" }, "live"],
    [{ checkoutUrl: "not an address" }, "test"],
    [{ checkoutUrl: `https://test.checkout.dodopayments.com/${"x".repeat(500)}` }, "test"],
  ] as const)
    assert.equal(checkoutAccepted({ mode }, { ...good, ...change }), false, JSON.stringify(change));
});

function product(price: number, change: Partial<DodoProduct["price"]> = {}): DodoProduct {
  return {
    isRecurring: true,
    price: {
      type: "recurring_price",
      currency: "EUR",
      price,
      paymentFrequencyInterval: "Month",
      paymentFrequencyCount: 1,
      taxInclusive: true,
      ...change,
    },
  };
}
test("the three products must be the price list's: monthly, in EUR, tax included, at the amount", async () => {
  const list: Record<string, DodoProduct> = {
    pdt_basic: product(1529),
    pdt_startup: product(2551),
    pdt_business: product(4597),
  };
  let reads = 0;
  const dodo = {
    async readProduct(id: string) {
      reads++;
      const found = list[id];
      if (!found) throw new Error("unknown product");
      return found;
    },
  };
  forgetProductCheck();
  assert.equal(await verifyProducts(config, dodo, now), true);
  assert.equal(reads, 3);
  // The answer is kept for ten minutes, then asked again.
  assert.equal(await verifyProducts(config, dodo, new Date(now.getTime() + 599000)), true);
  assert.equal(reads, 3);
  assert.equal(await verifyProducts(config, dodo, new Date(now.getTime() + 600000)), true);
  assert.equal(reads, 6);
  const wrong: [string, DodoProduct][] = [
    ["pdt_startup", product(2550)],
    ["pdt_basic", product(1529, { currency: "USD" })],
    ["pdt_business", product(4597, { paymentFrequencyInterval: "Year" })],
    ["pdt_business", product(4597, { paymentFrequencyCount: 3 })],
    ["pdt_startup", product(2551, { taxInclusive: false })],
    ["pdt_startup", product(2551, { taxInclusive: null })],
    ["pdt_startup", product(2551, { type: "one_time_price" })],
    ["pdt_basic", { ...product(1529), isRecurring: false }],
  ];
  for (const [id, changed] of wrong) {
    forgetProductCheck();
    assert.equal(
      await verifyProducts(
        config,
        { readProduct: async (asked) => (asked === id ? changed : (list[asked] ?? product(0))) },
        now,
      ),
      false,
      `${id} ${JSON.stringify(changed)}`,
    );
  }
  forgetProductCheck();
});
