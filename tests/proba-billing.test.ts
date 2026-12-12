import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";
import type { Pool } from "pg";
import { creditPack, creditPackIds } from "../src/lib/credits";
import { packageIds, packageMonthlyChargeEurCents } from "../src/lib/packages";
import {
  isProbaCheckoutId,
  probaCheckoutPath,
  probaCheckoutSession,
  readProbaCheckoutView,
} from "../src/lib/proba-checkout";
import {
  type BillingConfig,
  billingConfiguration,
  billingMode,
  probaBillingSimulated,
  probaCreditProducts,
  probaDodoBaseUrl,
  probaProducts,
} from "../src/server/billing/config";
import { verifyCreditProducts } from "../src/server/billing/credits";
import {
  createDodoClient,
  DodoError,
  parsePayment,
  parseSubscription,
} from "../src/server/billing/dodo";
import { createWebhookHandler } from "../src/server/billing/http";
import { changePlanBody } from "../src/server/billing/membership";
import {
  checkoutAccepted,
  checkoutBody,
  checkoutRequest,
  forgetProductCheck,
  verifyProducts,
} from "../src/server/billing/orders";
import {
  actOnProbaCheckout,
  createProbaCheckoutHandlers,
  deliverProbaEvent,
  type ProbaCheckout,
  probaCheckoutAction,
  probaCheckoutHandlers,
  probaCheckoutService,
  probaCheckoutView,
} from "../src/server/billing/proba-checkout";
import {
  type ProbaDodoKind,
  type ProbaDodoStore,
  probaDodoTableSql,
  probaDodoTransport,
  probaNextMonth,
  readProbaCheckout,
  settleProbaCheckout,
} from "../src/server/billing/proba-dodo";
import { verifyWebhook } from "../src/server/billing/signature";

// The trial app's built-in stand-in for Dodo Payments (docs/handover/PROBA.md, part 7): when it
// is on, what it refuses, and that it answers the app in Dodo's own shapes. Nothing here reaches
// a network or a database; the whole flow on real rows is tests/integration/proba-billing.test.mjs.
const on = { AHIBIZZ_PROBA: "1", BETTER_AUTH_URL: "https://proba.fixture.invalid" };
const origin = "https://proba.fixture.invalid";
// Made-up values of the documented shapes; none is a key of any account.
const testValues = {
  DODO_TEST_API_KEY: "dodo_test_fixture",
  DODO_TEST_WEBHOOK_SECRET: `whsec_${Buffer.from("fixture test secret").toString("base64")}`,
  DODO_TEST_PRODUCT_BASIC: "pdt_test_basic",
  DODO_TEST_PRODUCT_STARTUP: "pdt_test_startup",
  DODO_TEST_PRODUCT_BUSINESS: "pdt_test_business",
};
const liveValues = {
  DODO_LIVE_API_KEY: "dodo_live_fixture",
  DODO_LIVE_WEBHOOK_SECRET: `whsec_${Buffer.from("fixture live secret").toString("base64")}`,
  DODO_LIVE_PRODUCT_BASIC: "pdt_live_basic",
  DODO_LIVE_PRODUCT_STARTUP: "pdt_live_startup",
  DODO_LIVE_PRODUCT_BUSINESS: "pdt_live_business",
};
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

function withEnvironment(t: TestContext, values: Record<string, string | undefined>) {
  const before = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(before))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  });
  for (const [key, value] of Object.entries(values))
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
}
/** The trial app, with nothing of billing set and no database: the simulator's own ground. */
const trial = (t: TestContext) =>
  withEnvironment(t, { ...on, AHIBIZZ_BILLING: undefined, DATABASE_URL: undefined });
/** Any other server: no trial setting at all. */
const elsewhere = (t: TestContext) =>
  withEnvironment(t, { AHIBIZZ_PROBA: undefined, AHIBIZZ_BILLING: undefined });

/** The simulator's objects kept in memory, with a count of every read and write. */
function memoryStore() {
  const rows = new Map<string, Record<string, unknown>>();
  const touched = { reads: 0, writes: 0 };
  const tx = {
    async get(kind: ProbaDodoKind, id: string) {
      touched.reads++;
      const row = rows.get(`${kind}:${id}`);
      return row ? structuredClone(row) : null;
    },
    async put(kind: ProbaDodoKind, id: string, data: Record<string, unknown>) {
      touched.writes++;
      rows.set(`${kind}:${id}`, structuredClone(data));
    },
    async paymentsOf(subscriptionId: string) {
      touched.reads++;
      return [...rows.entries()]
        .filter(
          ([key, row]) => key.startsWith("payment:") && row.subscription_id === subscriptionId,
        )
        .map(([, row]) => structuredClone(row))
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    },
  };
  const store: ProbaDodoStore = { ...tx, locked: (_kind, _id, body) => body(tx) };
  const of = (kind: ProbaDodoKind) =>
    [...rows.entries()].filter(([key]) => key.startsWith(`${kind}:`)).map(([, row]) => row);
  return { store, rows, touched, of };
}
function simulated(): BillingConfig {
  const config = billingConfiguration({ ...on });
  assert.ok(config?.simulated);
  return config;
}
const t0 = new Date("2026-12-12T10:00:00.000Z");
const membershipCheckout = (pkg: "basic" | "startup" | "business", trialDays = 0) =>
  checkoutBody({
    orderId: "0b0e6a59-63a5-4c4d-9a3f-6f1a1c0f2a11",
    package: pkg,
    productId: probaProducts[pkg],
    theme: "light",
    retry: false,
    trialDays,
    mode: "test",
    origin,
    locale: "bs",
    customer: { email: "basic@proba.test", name: "Proba Basic" },
  });

test("the simulated configuration exists only on the trial app with no billing mode chosen", () => {
  for (const flag of [undefined, "", "off", "on", "TEST", "proba"]) {
    const env = { ...on, ...testValues, ...liveValues, AHIBIZZ_BILLING: flag };
    const config = billingConfiguration(env);
    assert.equal(config?.simulated, true, String(flag));
    assert.equal(config?.mode, "test");
    assert.equal(probaBillingSimulated(env), true);
    assert.equal(billingMode(env), "test");
    // Nothing of a Dodo account is in it, whatever the server's settings hold.
    assert.equal(config?.baseUrl, probaDodoBaseUrl);
    assert.deepEqual(config?.products, probaProducts);
    assert.deepEqual(config?.creditProducts, probaCreditProducts);
    assert.notEqual(config?.apiKey, testValues.DODO_TEST_API_KEY);
    assert.notEqual(config?.webhookSecret, testValues.DODO_TEST_WEBHOOK_SECRET);
    assert.match(config?.webhookSecret ?? "", /^whsec_[A-Za-z0-9+/]{43}=$/);
  }
  // The address can never be Dodo's, nor any that resolves.
  assert.equal(new URL(probaDodoBaseUrl).hostname.endsWith(".invalid"), true);
  assert.doesNotMatch(probaDodoBaseUrl, /dodopayments/);
  // Six different products: the three memberships and the three packs of credits.
  assert.equal(
    new Set([...Object.values(probaProducts), ...Object.values(probaCreditProducts)]).size,
    packageIds.length + creditPackIds.length,
  );

  // Without the trial setting, or on an address of the live app, billing is as it always was.
  for (const env of [
    {},
    { AHIBIZZ_PROBA: "true", BETTER_AUTH_URL: on.BETTER_AUTH_URL },
    { AHIBIZZ_PROBA: "0", BETTER_AUTH_URL: on.BETTER_AUTH_URL },
    { ...on, BETTER_AUTH_URL: "https://ahibizz.com" },
    { ...on, BETTER_AUTH_URL: "https://app.ahibizz.com" },
    { ...on, BETTER_AUTH_URL: "https://ahibizz-deploy.octadeploy.com" },
  ])
    for (const flag of [undefined, "", "off", "proba"]) {
      const all = { ...testValues, ...liveValues, ...env, AHIBIZZ_BILLING: flag };
      assert.equal(billingConfiguration(all), null, JSON.stringify([env, flag]));
      assert.equal(probaBillingSimulated(all), false);
      assert.equal(billingMode(all), null);
    }
});

test("real Dodo settings come first, and the trial app never runs live billing", () => {
  const error = console.error;
  const said: unknown[][] = [];
  console.error = (...values: unknown[]) => {
    said.push(values);
  };
  try {
    // `test` with its values: the real test flow, exactly as on any server.
    const real = billingConfiguration({ ...on, ...testValues, AHIBIZZ_BILLING: "test" });
    assert.equal(real?.simulated, undefined);
    assert.equal(real?.baseUrl, "https://test.dodopayments.com");
    assert.equal(real?.apiKey, testValues.DODO_TEST_API_KEY);
    assert.deepEqual(real?.products, {
      basic: "pdt_test_basic",
      startup: "pdt_test_startup",
      business: "pdt_test_business",
    });
    assert.equal(probaBillingSimulated({ ...on, ...testValues, AHIBIZZ_BILLING: "test" }), false);
    // A half-filled set stays a mistake: billing is off, and the simulator does not step in.
    assert.equal(billingConfiguration({ ...on, AHIBIZZ_BILLING: "test" }), null);
    assert.equal(
      billingConfiguration({
        ...on,
        ...testValues,
        DODO_TEST_PRODUCT_BUSINESS: "",
        AHIBIZZ_BILLING: "test",
      }),
      null,
    );
    // `live` on the trial app: off, even with every live value in place, and not simulated.
    const live = { ...on, ...liveValues, AHIBIZZ_BILLING: "live" };
    assert.equal(billingConfiguration(live), null);
    assert.equal(billingMode(live), null);
    assert.equal(probaBillingSimulated(live), false);
    // The same values off the trial app are the live configuration, as before.
    assert.equal(billingConfiguration({ ...liveValues, AHIBIZZ_BILLING: "live" })?.mode, "live");
  } finally {
    console.error = error;
  }
  // What is said about it names no value of any setting.
  for (const line of said)
    for (const value of [...Object.values(testValues), ...Object.values(liveValues)])
      assert.equal(JSON.stringify(line).includes(value), false);
});

test("a simulated checkout is accepted only as this site's own page for that very session", () => {
  const config = { mode: "test", simulated: true } as const;
  const sessionId = "cks_proba_0123456789abcdef01234567";
  const good = { sessionId, checkoutUrl: `${origin}${probaCheckoutPath(sessionId)}` };
  assert.equal(checkoutAccepted(config, good, origin), true);
  assert.equal(isProbaCheckoutId(sessionId), true);
  assert.equal(probaCheckoutSession(good.checkoutUrl, origin), sessionId);
  for (const [change, where] of [
    [{ checkoutUrl: `https://test.checkout.dodopayments.com/session/${sessionId}` }, origin],
    [{ checkoutUrl: `https://evil.example${probaCheckoutPath(sessionId)}` }, origin],
    [{ checkoutUrl: `${origin}${probaCheckoutPath(sessionId)}?x=1` }, origin],
    [{ checkoutUrl: `${origin}${probaCheckoutPath(sessionId)}#x` }, origin],
    [{ checkoutUrl: `${origin}${probaCheckoutPath(sessionId)}/x` }, origin],
    [{ checkoutUrl: `${origin}/naplata/proba/cks_proba_ffffffffffffffffffffffff` }, origin],
    [{ checkoutUrl: `https://user@proba.fixture.invalid${probaCheckoutPath(sessionId)}` }, origin],
    [{ checkoutUrl: `${origin}/naplata/povratak` }, origin],
    [{ sessionId: "cks_other" }, origin],
    [{}, "https://ahibizz.com"],
    [{}, undefined],
  ] as const)
    assert.equal(
      checkoutAccepted(config, { ...good, ...change }, where),
      false,
      JSON.stringify([change, where]),
    );
  // A configuration of a real Dodo account never takes the simulator's page, in either mode.
  for (const mode of ["test", "live"] as const)
    assert.equal(checkoutAccepted({ mode }, good, origin), false);
});

test("off the trial app the simulator answers 404, touches nothing and settles nothing", async (t) => {
  elsewhere(t);
  const { store, touched } = memoryStore();
  const dial = probaDodoTransport({ store });
  for (const [method, path, body] of [
    ["POST", "/checkouts", membershipCheckout("startup")],
    ["GET", "/checkouts/cks_proba_0123456789abcdef01234567", undefined],
    ["GET", `/products/${probaProducts.basic}`, undefined],
    ["GET", "/payments/pay_proba_1", undefined],
    ["GET", "/subscriptions/sub_proba_1", undefined],
    ["PATCH", "/subscriptions/sub_proba_1", { cancel_at_next_billing_date: true }],
    ["POST", "/subscriptions/sub_proba_1/change-plan", changePlanBody(probaProducts.business)],
  ] as const) {
    const response = await dial(`${probaDodoBaseUrl}${path}`, {
      method,
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(response.status, 404, `${method} ${path}`);
  }
  const sessionId = "cks_proba_0123456789abcdef01234567";
  assert.equal(await settleProbaCheckout(store, sessionId, "pay"), null);
  assert.equal(await readProbaCheckout(store, sessionId), null);
  assert.deepEqual(touched, { reads: 0, writes: 0 });

  // The page's interface is not there, and neither is its service.
  assert.equal(probaCheckoutService(), "off");
  for (const request of [
    new Request(`${origin}/api/checkout/proba/${sessionId}`),
    new Request(`${origin}/api/checkout/proba/${sessionId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ action: "pay" }),
    }),
  ]) {
    const handler =
      request.method === "GET" ? probaCheckoutHandlers.view : probaCheckoutHandlers.act;
    const response = await handler(request);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { code: "NOT_FOUND" });
  }
  // Even handed a simulated configuration by mistake, nothing is shown, settled or delivered.
  const config = simulated();
  const asked: string[] = [];
  const pool = {
    async query(text: string) {
      asked.push(text);
      return { rows: [{ user_id: "u1" }] };
    },
  } as unknown as Pool;
  const dodo = createDodoClient(config, dial);
  const deps = { config, pool, dodo, origin, store };
  assert.equal(await probaCheckoutView(deps, sessionId, "u1"), null);
  assert.equal(await actOnProbaCheckout(deps, sessionId, "u1", "pay"), null);
  await deliverProbaEvent(deps, { type: "payment.succeeded", data: {} }, new Date());
  assert.deepEqual(asked, []);
  assert.deepEqual(touched, { reads: 0, writes: 0 });
});

test("the simulated client never uses the network", async (t) => {
  trial(t);
  const config = simulated();
  const fetched: unknown[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (...input: unknown[]) => {
    fetched.push(input);
    throw new Error("the network was dialled");
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  // With no transport given, a simulated configuration talks to the simulator alone. This run
  // has no database, so its answer is an error, and still nothing is dialled.
  const client = createDodoClient(config);
  await assert.rejects(client.readProduct(probaProducts.basic), DodoError);
  await assert.rejects(client.createCheckout(membershipCheckout("startup")), DodoError);
  assert.deepEqual(fetched, []);
  // The simulator answers only its own address: nothing of Dodo's is ever stood in for.
  const { store, touched } = memoryStore();
  const dial = probaDodoTransport({ store });
  for (const address of [
    "https://test.dodopayments.com/checkouts",
    "https://live.dodopayments.com/products/pdt_proba_basic",
    "not an address",
  ])
    assert.equal((await dial(address, { method: "GET" })).status, 404, address);
  assert.deepEqual(touched, { reads: 0, writes: 0 });
  assert.deepEqual(fetched, []);
  // The simulator's own code names no address of Dodo and makes no request.
  for (const file of ["src/server/billing/proba-dodo.ts", "src/server/billing/proba-checkout.ts"]) {
    const source = read(file);
    assert.doesNotMatch(source, /dodopayments\.com/, file);
    assert.doesNotMatch(source, /\bfetch\s*\(/, file);
  }
});

test("a membership is paid once, and the app is told in Dodo's own shapes", async (t) => {
  trial(t);
  forgetProductCheck();
  const config = simulated();
  const { store, of } = memoryStore();
  const dodo = createDodoClient(config, probaDodoTransport({ store, now: () => t0 }));
  // The app's own check of the price list passes: the simulator sells at the app's prices.
  assert.equal(await verifyProducts(config, dodo, t0), true);
  assert.equal(await verifyCreditProducts(config, dodo, t0), true);

  const made = await dodo.createCheckout(membershipCheckout("startup"));
  assert.equal(checkoutAccepted(config, made, origin), true);
  assert.equal(made.checkoutUrl, `${origin}/naplata/proba/${made.sessionId}`);
  assert.deepEqual(await dodo.readCheckout(made.sessionId), {
    id: made.sessionId,
    paymentId: null,
    paymentStatus: null,
  });
  assert.equal((await readProbaCheckout(store, made.sessionId))?.status, "open");

  const settled = await settleProbaCheckout(store, made.sessionId, "pay", t0);
  assert.equal(settled?.status, "paid");
  assert.deepEqual(
    settled?.events.map((event) => event.type),
    ["payment.succeeded", "subscription.active"],
  );
  const payment = parsePayment(settled?.events[0]?.data);
  const subscription = parseSubscription(settled?.events[1]?.data);
  assert.equal(payment.status, "succeeded");
  assert.equal(payment.totalAmount, packageMonthlyChargeEurCents("startup"));
  assert.equal(payment.currency, "EUR");
  assert.equal(payment.subscriptionId, subscription.subscriptionId);
  assert.equal(payment.checkoutSessionId, made.sessionId);
  // Seen against Dodo's test mode: a subscription's first payment carries no cart.
  assert.equal(payment.productCart, null);
  assert.equal(payment.chargeType, "new");
  assert.deepEqual(payment.metadata, {
    ahibizz_order_id: "0b0e6a59-63a5-4c4d-9a3f-6f1a1c0f2a11",
    ahibizz_package: "startup",
    ahibizz_mode: "test",
  });
  // Tax, settlement and fees are Dodo's to say: none is made up.
  assert.deepEqual(
    [payment.tax, payment.settlementAmount, payment.settlementCurrency, payment.settlementTax],
    [null, null, null, null],
  );
  assert.deepEqual([payment.refunds, payment.disputes], [[], []]);
  assert.equal(subscription.status, "active");
  assert.equal(subscription.productId, probaProducts.startup);
  assert.equal(subscription.customerId, payment.customerId);
  assert.match(subscription.customerId, /^cus_proba_[a-f0-9]{24}$/);
  assert.equal(subscription.nextBillingDate.toISOString(), "2027-01-12T10:00:00.000Z");
  assert.equal(subscription.cancelAtNextBillingDate, false);
  assert.equal(subscription.scheduledChange, null);

  // The app reads the same from the simulator as from Dodo.
  assert.deepEqual(await dodo.readCheckout(made.sessionId), {
    id: made.sessionId,
    paymentId: payment.paymentId,
    paymentStatus: "succeeded",
  });
  assert.deepEqual(await dodo.readPayment(payment.paymentId), payment);
  assert.deepEqual(await dodo.readSubscription(subscription.subscriptionId), subscription);
  assert.deepEqual(await dodo.listSubscriptionPayments(subscription.subscriptionId), [
    payment.paymentId,
  ]);

  // A session is settled once: asked again, either way, it changes and sends nothing.
  for (const outcome of ["pay", "decline"] as const)
    assert.deepEqual(await settleProbaCheckout(store, made.sessionId, outcome, t0), {
      status: "paid",
      events: [],
    });
  assert.equal(of("payment").length, 1);
  assert.equal(of("subscription").length, 1);
  // A session the simulator does not have, or a name that is not one of its sessions.
  assert.equal(await settleProbaCheckout(store, "cks_proba_ffffffffffffffffffffffff", "pay"), null);
  assert.equal(await settleProbaCheckout(store, "cks_shop_1", "pay"), null);

  // A returning customer keeps the id Dodo gave it.
  const again = await dodo.createCheckout({
    ...membershipCheckout("business"),
    customer: { customer_id: payment.customerId },
  });
  const second = await settleProbaCheckout(store, again.sessionId, "pay", t0);
  assert.equal(parsePayment(second?.events[0]?.data).customerId, payment.customerId);
});

test("a declined card, Basic with free days left, and a pack of credits", async (t) => {
  trial(t);
  const config = simulated();
  const { store, of } = memoryStore();
  const dodo = createDodoClient(config, probaDodoTransport({ store, now: () => t0 }));

  const declined = await dodo.createCheckout(membershipCheckout("business"));
  const refusal = await settleProbaCheckout(store, declined.sessionId, "decline", t0);
  assert.equal(refusal?.status, "declined");
  assert.deepEqual(
    refusal?.events.map((event) => event.type),
    ["payment.failed"],
  );
  const failed = parsePayment(refusal?.events[0]?.data);
  assert.deepEqual(
    [failed.status, failed.errorCode, failed.subscriptionId, failed.cardLastFour],
    ["failed", "CARD_DECLINED", null, null],
  );
  // Nothing was subscribed, and paying the same session afterwards changes nothing.
  assert.equal(of("subscription").length, 0);
  assert.deepEqual(await settleProbaCheckout(store, declined.sessionId, "pay", t0), {
    status: "declined",
    events: [],
  });
  assert.equal((await dodo.readCheckout(declined.sessionId)).paymentStatus, "failed");

  // Basic bought with free days left: nothing today, the first charge when the days end.
  const free = await dodo.createCheckout(membershipCheckout("basic", 40));
  const started = await settleProbaCheckout(store, free.sessionId, "pay", t0);
  assert.equal(parsePayment(started?.events[0]?.data).totalAmount, 0);
  assert.equal(
    parseSubscription(started?.events[1]?.data).nextBillingDate.toISOString(),
    new Date(t0.getTime() + 40 * 86400000).toISOString(),
  );

  // A pack of credits: a one-time payment with its cart and no subscription.
  for (const pack of creditPackIds) {
    const made = await dodo.createCheckout(
      checkoutRequest({
        productId: probaCreditProducts[pack],
        customer: { email: "startup@proba.test", name: "Proba Startup" },
        returnUrl: `${origin}/naplata/krediti/povratak?narudzba=4b5d3f0e-0d5a-4c5e-8f43-0a4f6a0c1b22`,
        metadata: {
          ahibizz_credit_order_id: "4b5d3f0e-0d5a-4c5e-8f43-0a4f6a0c1b22",
          ahibizz_credit_pack: pack,
          ahibizz_mode: "test",
        },
        theme: "dark",
        locale: "bs",
        payButton: "Plati",
      }),
    );
    const bought = await settleProbaCheckout(store, made.sessionId, "pay", t0);
    assert.deepEqual(
      bought?.events.map((event) => event.type),
      ["payment.succeeded"],
    );
    const paid = parsePayment(bought?.events[0]?.data);
    assert.equal(paid.totalAmount, creditPack(pack).chargeEurCents);
    assert.equal(paid.subscriptionId, null);
    assert.deepEqual(paid.productCart, [{ productId: probaCreditProducts[pack], quantity: 1 }]);
    assert.equal(paid.metadata.ahibizz_credit_pack, pack);
  }

  // What is not a checkout of ours is refused, and free days go with a membership alone.
  for (const body of [
    {},
    { ...membershipCheckout("startup"), product_cart: [{ product_id: "pdt_other", quantity: 1 }] },
    {
      ...membershipCheckout("startup"),
      product_cart: [{ product_id: probaProducts.startup, quantity: 2 }],
    },
    { ...membershipCheckout("startup"), return_url: "not an address" },
    { ...membershipCheckout("startup"), customer: {} },
    {
      ...membershipCheckout("startup"),
      product_cart: [{ product_id: probaCreditProducts.small, quantity: 1 }],
      subscription_data: { trial_period_days: 5 },
    },
  ])
    await assert.rejects(
      dodo.createCheckout(body),
      (error: unknown) => error instanceof DodoError && error.status === 422,
      JSON.stringify(body),
    );
});

test("cancelling, changing, undoing a change, and the renewal Dodo would make by itself", async (t) => {
  trial(t);
  const config = simulated();
  const { store, of } = memoryStore();
  let now = t0;
  const dodo = createDodoClient(config, probaDodoTransport({ store, now: () => now }));
  const subscribe = async (pkg: "basic" | "startup" | "business") => {
    const made = await dodo.createCheckout(membershipCheckout(pkg));
    const settled = await settleProbaCheckout(store, made.sessionId, "pay", now);
    return parseSubscription(settled?.events[1]?.data).subscriptionId;
  };
  const status = (status: number, code: string) => (error: unknown) =>
    error instanceof DodoError && error.status === status && error.code === code;

  // A change at the next billing date, as the app asks for it.
  const changing = await subscribe("startup");
  await dodo.changePlan(changing, changePlanBody(probaProducts.business));
  let state = await dodo.readSubscription(changing);
  assert.equal(state.productId, probaProducts.startup);
  assert.equal(state.scheduledChange?.productId, probaProducts.business);
  assert.equal(
    state.scheduledChange?.effectiveAt.toISOString(),
    state.nextBillingDate.toISOString(),
  );
  // The same membership again, or something that is not a membership, is refused.
  await assert.rejects(
    dodo.changePlan(changing, changePlanBody(probaProducts.startup)),
    status(422, "SAME_PRODUCT"),
  );
  await assert.rejects(
    dodo.changePlan(changing, changePlanBody(probaCreditProducts.small)),
    status(422, "INVALID_CHANGE"),
  );
  // Undone, and undoing what is not there is done as well.
  await dodo.cancelScheduledChange(changing);
  await dodo.cancelScheduledChange(changing);
  assert.equal((await dodo.readSubscription(changing)).scheduledChange, null);
  await dodo.changePlan(changing, changePlanBody(probaProducts.business));

  // Cancelled for the next billing date: it stays active until then.
  const leaving = await subscribe("basic");
  await dodo.patchSubscription(leaving, { cancel_at_next_billing_date: true });
  state = await dodo.readSubscription(leaving);
  assert.deepEqual([state.status, state.cancelAtNextBillingDate], ["active", true]);
  await assert.rejects(
    dodo.changePlan(leaving, changePlanBody(probaProducts.startup)),
    status(422, "SUBSCRIPTION_NOT_ACTIVE"),
  );

  const staying = await subscribe("startup");
  assert.equal(of("payment").length, 3);

  // A day after the billing date. Nothing is sent: the app's sweep reads what Dodo did.
  now = new Date("2027-01-13T10:00:00.000Z");
  state = await dodo.readSubscription(staying);
  assert.equal(state.status, "active");
  assert.equal(state.previousBillingDate?.toISOString(), "2027-01-12T10:00:00.000Z");
  assert.equal(state.nextBillingDate.toISOString(), "2027-02-12T10:00:00.000Z");
  const renewals = await dodo.listSubscriptionPayments(staying);
  assert.equal(renewals.length, 2);
  const renewal = await dodo.readPayment(renewals[0] ?? "");
  assert.deepEqual(
    [renewal.status, renewal.chargeType, renewal.totalAmount, renewal.checkoutSessionId],
    ["succeeded", "renewal", packageMonthlyChargeEurCents("startup"), null],
  );
  assert.equal(renewal.createdAt.toISOString(), "2027-01-12T10:00:00.000Z");
  // Read again the same day: the month is charged once.
  await dodo.readSubscription(staying);
  assert.equal((await dodo.listSubscriptionPayments(staying)).length, 2);

  // The scheduled membership starts with that month's payment, at its own price.
  const changed = await dodo.listSubscriptionPayments(changing);
  state = await dodo.readSubscription(changing);
  assert.deepEqual([state.productId, state.scheduledChange], [probaProducts.business, null]);
  const first = await dodo.readPayment(changed[0] ?? "");
  assert.deepEqual(
    [first.chargeType, first.totalAmount],
    ["plan_change", packageMonthlyChargeEurCents("business")],
  );

  // The cancelled one ended on its date and was not charged again.
  state = await dodo.readSubscription(leaving);
  assert.equal(state.status, "cancelled");
  assert.equal(state.cancelledAt?.toISOString(), "2027-01-12T10:00:00.000Z");
  assert.equal((await dodo.listSubscriptionPayments(leaving)).length, 1);
  await assert.rejects(
    dodo.patchSubscription(leaving, { cancel_at_next_billing_date: true }),
    status(422, "SUBSCRIPTION_NOT_ACTIVE"),
  );

  // The end of a month keeps to the calendar, as PostgreSQL's "+ 1 month" does.
  assert.equal(
    probaNextMonth(new Date("2027-01-31T08:00:00.000Z")).toISOString(),
    "2027-02-28T08:00:00.000Z",
  );
  assert.equal(
    probaNextMonth(new Date("2026-12-31T08:00:00.000Z")).toISOString(),
    "2027-01-31T08:00:00.000Z",
  );
});

test("what the simulator does not cover says so instead of making something up", async (t) => {
  trial(t);
  const config = simulated();
  const { store } = memoryStore();
  const dial = probaDodoTransport({ store, now: () => t0 });
  const dodo = createDodoClient(config, dial);
  const made = await dodo.createCheckout(membershipCheckout("startup"));
  const settled = await settleProbaCheckout(store, made.sessionId, "pay", t0);
  const payment = parsePayment(settled?.events[0]?.data);
  const subscription = parseSubscription(settled?.events[1]?.data);

  // A new card after a failed charge: the simulator never fails a renewal and has no such page.
  await assert.rejects(
    dodo.updatePaymentMethod(subscription.subscriptionId, `${origin}/naplata`),
    (error: unknown) =>
      error instanceof DodoError && error.status === 501 && error.code === "NOT_SIMULATED",
  );
  // Dodo's fees: none is invented, so the app's fee stays unknown.
  assert.deepEqual(await dodo.readLedger(payment.paymentId), []);
  // Anything else Dodo offers is not there.
  for (const [method, path] of [
    ["POST", "/refunds"],
    ["GET", "/disputes"],
    ["POST", `/subscriptions/${subscription.subscriptionId}/charge`],
    ["GET", "/customers/cus_proba_1"],
  ] as const)
    assert.equal(
      (await dial(`${probaDodoBaseUrl}${path}`, { method })).status,
      501,
      `${method} ${path}`,
    );

  // The "invoice" is a PDF that says it is none, with the amount of the trial payment.
  const pdf = Buffer.from(await dodo.readInvoicePdf(payment.paymentId)).toString("latin1");
  assert.equal(pdf.startsWith("%PDF-1.4"), true);
  assert.match(pdf, /ne stvarna faktura/);
  assert.match(pdf, /Novac nije skinut/);
  assert.match(pdf, /Iznos: 25,51 EUR/);
  assert.match(pdf, /Na \x9eivoj aplikaciji/);
  assert.equal(pdf.trimEnd().endsWith("%%EOF"), true);
  // A payment that did not go through has none.
  const other = await dodo.createCheckout(membershipCheckout("startup"));
  const refusal = await settleProbaCheckout(store, other.sessionId, "decline", t0);
  await assert.rejects(
    dodo.readInvoicePdf(parsePayment(refusal?.events[0]?.data).paymentId),
    (error: unknown) => error instanceof DodoError && error.status === 404,
  );
});

test("the page shows a session to its own account and hands the events to the app's receiver", async (t) => {
  trial(t);
  const config = simulated();
  const { store } = memoryStore();
  const dodo = createDodoClient(config, probaDodoTransport({ store, now: () => t0 }));
  const made = await dodo.createCheckout(membershipCheckout("startup"));
  // The order's row names the owner; the receiver's inbox takes each event.
  const inbox: unknown[][] = [];
  const pool = {
    async query(text: string, values: unknown[] = []) {
      if (/FROM billing_order/.test(text)) {
        assert.deepEqual(values, ["test", made.sessionId]);
        return { rows: [{ user_id: "u1" }] };
      }
      if (/INSERT INTO billing_webhook_inbox/.test(text)) inbox.push(values);
      return { rows: [] };
    },
  } as unknown as Pool;
  const deps = { config, pool, dodo, origin, store };

  const view = await probaCheckoutView(deps, made.sessionId, "u1");
  assert.deepEqual(view, {
    sessionId: made.sessionId,
    eurCents: 2551,
    status: "open",
    returnPath: "/naplata/povratak?narudzba=0b0e6a59-63a5-4c4d-9a3f-6f1a1c0f2a11",
    item: { kind: "membership", package: "startup" },
    kmPrice: 49.9,
    todayEurCents: 2551,
    backPath: "/naplata?clanarine=1",
    retryPath: "/naplata/placanje?paket=startup",
  });
  assert.deepEqual(readProbaCheckoutView(JSON.parse(JSON.stringify(view))), view);
  // Another account, another site's return address, or a name that is no session: nothing.
  assert.equal(await probaCheckoutView(deps, made.sessionId, "u2"), null);
  assert.equal(await actOnProbaCheckout(deps, made.sessionId, "u2", "pay", t0), null);
  assert.equal(
    await probaCheckoutView({ ...deps, origin: "https://other.example" }, made.sessionId, "u1"),
    null,
  );
  assert.equal(await probaCheckoutView(deps, "cks_shop_1", "u1"), null);
  assert.equal((await readProbaCheckout(store, made.sessionId))?.status, "open");
  assert.equal(inbox.length, 0);

  // Only the two outcomes are an action; nothing else is read from the request.
  assert.equal(probaCheckoutAction({ action: "pay" }), "pay");
  assert.equal(probaCheckoutAction({ action: "decline" }), "decline");
  for (const input of [null, [], {}, { action: "paid" }, { action: "pay", amount: 0 }, "pay"])
    assert.throws(() => probaCheckoutAction(input), JSON.stringify(input));

  const said: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const originals = methods.map((method) => console[method]);
  for (const method of methods)
    console[method] = (...values: unknown[]) => {
      said.push(JSON.stringify(values));
    };
  let paid: Awaited<ReturnType<typeof actOnProbaCheckout>>;
  try {
    paid = await actOnProbaCheckout(deps, made.sessionId, "u1", "pay", new Date());
    // A second press settles and sends nothing more.
    await actOnProbaCheckout(deps, made.sessionId, "u1", "decline", new Date());
  } finally {
    methods.forEach((method, index) => {
      console[method] = originals[index] as (typeof console)[typeof method];
    });
  }
  assert.equal(paid?.status, "paid");
  // The receiver stored both events, so each carried a signature it accepts.
  assert.deepEqual(
    inbox.map((values) => [values[0], values[2]]),
    [
      ["test", "payment.succeeded"],
      ["test", "subscription.active"],
    ],
  );
  for (const values of inbox) {
    assert.match(String(values[1]), /^evt_proba_[a-f0-9]{24}$/);
    const body = JSON.parse(String(values[4]));
    assert.equal(body.business_id, "bus_proba");
    assert.equal(body.data.metadata.ahibizz_package, "startup");
  }
  // The secret the simulator signs with is never written out.
  assert.equal(
    said.some((line) => line.includes(config.webhookSecret)),
    false,
  );
  // And nothing but the simulator's own secret signs: another one is refused by the receiver.
  const raw = new TextEncoder().encode("{}");
  const headers = new Headers({
    "webhook-id": "evt_proba_x",
    "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
    "webhook-signature": "v1,AAAA",
  });
  assert.equal(verifyWebhook(config.webhookSecret, headers, raw).ok, false);
});

test("the public webhook is closed while billing is simulated, and the page's interface checks the address", async () => {
  // Dodo never calls the trial app: with the simulated configuration the address is not there.
  const webhook = createWebhookHandler(() => ({ config: simulated(), pool: null }));
  const response = await webhook(
    new Request(`${origin}/api/checkout/webhook`, { method: "POST", body: "{}" }),
  );
  assert.equal(response.status, 404);

  const calls: string[] = [];
  const members = {
    async view(_headers: Headers, id: string) {
      calls.push(`view ${id}`);
      return { ok: true };
    },
    async act(_headers: Headers, id: string, input: unknown) {
      calls.push(`act ${id} ${JSON.stringify(input)}`);
      return { ok: true };
    },
  } as unknown as ProbaCheckout;
  const handlers = createProbaCheckoutHandlers(() => ({ members, origin }));
  const id = "cks_proba_0123456789abcdef01234567";
  const post = (address: string, headers: Record<string, string>, body = '{"action":"pay"}') =>
    handlers.act(new Request(address, { method: "POST", headers, body }));
  const json = { "Content-Type": "application/json", Origin: origin };
  assert.equal(
    (await handlers.view(new Request(`${origin}/api/checkout/proba/${id}`))).status,
    200,
  );
  assert.equal((await post(`${origin}/api/checkout/proba/${id}`, json)).status, 200);
  // A name that is not a session, a query, another site's origin, or a body that is not JSON.
  assert.equal(
    (await handlers.view(new Request(`${origin}/api/checkout/proba/cks_shop_1`))).status,
    404,
  );
  assert.equal(
    (await handlers.view(new Request(`${origin}/api/checkout/proba/${id}?x=1`))).status,
    404,
  );
  assert.equal(
    (await post(`${origin}/api/checkout/proba/${id}`, { ...json, Origin: "https://evil.example" }))
      .status,
    403,
  );
  assert.equal(
    (
      await post(`${origin}/api/checkout/proba/${id}`, {
        Origin: origin,
        "Content-Type": "text/plain",
      })
    ).status,
    415,
  );
  assert.equal((await handlers.act(new Request(`${origin}/api/checkout/proba/${id}`))).status, 405);
  assert.deepEqual(calls, [`view ${id}`, `act ${id} {"action":"pay"}`]);
  // Switched off, every one of them is absent.
  const off = createProbaCheckoutHandlers(() => "off");
  assert.equal((await off.view(new Request(`${origin}/api/checkout/proba/${id}`))).status, 404);
  assert.equal(
    (
      await off.act(
        new Request(`${origin}/api/checkout/proba/${id}`, {
          method: "POST",
          headers: json,
          body: '{"action":"pay"}',
        }),
      )
    ).status,
    404,
  );
});

test("the simulator keeps to its own table and grants no badge", () => {
  // Its one table is made on first use, never by a migration: the trial's migrations stay the
  // live app's.
  assert.match(probaDodoTableSql, /^CREATE TABLE IF NOT EXISTS proba_dodo \(/);
  const dodo = read("src/server/billing/proba-dodo.ts");
  const checkout = read("src/server/billing/proba-checkout.ts");
  const written = [...dodo.matchAll(/\b(?:INSERT INTO|UPDATE|DELETE FROM|ALTER TABLE)\s+(\w+)/g)]
    .map((match) => match[1])
    .filter((name) => name !== "SET");
  assert.deepEqual([...new Set(written)], ["proba_dodo"]);
  // The page's service writes nothing itself: what a payment gives is decided by the app's own
  // receiver, where a membership, credits or a placement never give a badge.
  assert.doesNotMatch(checkout, /\b(?:INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM)\b/);
  for (const source of [dodo, checkout])
    assert.doesNotMatch(source, /halal|verified|verification/i);
  // The texts say plainly that it is a trial and that nothing is charged.
  const panel = read("src/components/billing/ProbaCheckout.tsx");
  for (const text of [
    "Probno plaćanje",
    "Ništa se ne naplaćuje",
    "Plati (proba)",
    "Kartica odbijena (proba)",
    "Odustani",
  ])
    assert.equal(panel.includes(`t("${text}")`), true, text);
  // A trial payment is over before the browser lets go of the screens it kept: the note under
  // "Plaćeno" asks for them again, and stands only where the payment was simulated.
  assert.match(
    panel,
    /export function ProbaReturnNote\(\) \{[\s\S]*?useEffect\(\(\) => \{\s+router\.refresh\(\);\s+\}, \[router\]\);/,
  );
  for (const path of [
    "src/app/(public)/naplata/povratak/page.tsx",
    "src/app/(public)/naplata/krediti/povratak/page.tsx",
  ])
    assert.match(read(path), /\{service\.config\.simulated && <ProbaReturnNote \/>\}/, path);
  // The page of its own starts behind the opening gate and is absent without the service.
  const page = read("src/app/(public)/naplata/proba/[id]/page.tsx");
  assert.match(page, /await requireOpen\(\);\s+const service = probaCheckoutService\(\);/);
  assert.match(page, /if \(service === "off" \|\| !service\) notFound\(\);/);
});
