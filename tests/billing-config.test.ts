import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import {
  packageMonthlyChargeEurCents,
  packageMonthlyPrice,
  packageRank,
} from "../src/lib/packages";
import {
  billingConfiguration,
  billingOffered,
  creditsMode,
  packageOfProduct,
} from "../src/server/billing/config";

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

// What the configuration reports, across the whole file: it speaks once per process.
const messages: unknown[][] = [];
function listening<T>(body: () => T): T {
  const error = console.error;
  console.error = (...values: unknown[]) => {
    messages.push(values);
  };
  try {
    return body();
  } finally {
    console.error = error;
  }
}

test("billing is off by default and for every value but test and live", () => {
  const all = { ...testValues, ...liveValues };
  for (const flag of [undefined, "", "off", "on", "true", "TEST", "Live", " test"])
    assert.equal(billingConfiguration({ ...all, AHIBIZZ_BILLING: flag }), null, String(flag));
  // This process has no flag, so nothing is offered either.
  assert.equal(billingOffered(), false);
});

test("test and live each read only their own names", () => {
  const test = billingConfiguration({ ...testValues, AHIBIZZ_BILLING: "test" });
  assert.deepEqual(test, {
    mode: "test",
    baseUrl: "https://test.dodopayments.com",
    apiKey: "dodo_test_fixture",
    webhookSecret: testValues.DODO_TEST_WEBHOOK_SECRET,
    products: {
      basic: "pdt_test_basic",
      startup: "pdt_test_startup",
      business: "pdt_test_business",
    },
  });
  const live = billingConfiguration({ ...liveValues, AHIBIZZ_BILLING: "live" });
  assert.equal(live?.mode, "live");
  assert.equal(live?.baseUrl, "https://live.dodopayments.com");
  assert.equal(live?.products.business, "pdt_live_business");
  // The other mode's values do not stand in, and a broken value of the other mode is not read.
  listening(() => {
    assert.equal(billingConfiguration({ ...liveValues, AHIBIZZ_BILLING: "test" }), null);
    assert.equal(billingConfiguration({ ...testValues, AHIBIZZ_BILLING: "live" }), null);
  });
  const other = new Proxy(
    { ...testValues, AHIBIZZ_BILLING: "test" } as Record<string, string | undefined>,
    {
      get(target, name: string) {
        assert.ok(!name.startsWith("DODO_LIVE_"), `${name} was read in test mode`);
        return target[name];
      },
    },
  );
  assert.equal(billingConfiguration(other)?.mode, "test");
});

test("a missing or malformed value gives null and is reported without any value", () => {
  listening(() => {
    const cases: Record<string, string | undefined>[] = [
      { DODO_TEST_API_KEY: "dodo_live_fixture" },
      { DODO_TEST_API_KEY: undefined },
      { DODO_TEST_API_KEY: "dodo_test_with space" },
      { DODO_TEST_WEBHOOK_SECRET: "secret" },
      { DODO_TEST_WEBHOOK_SECRET: "whsec_" },
      { DODO_TEST_PRODUCT_BASIC: "prod_basic" },
      { DODO_TEST_PRODUCT_STARTUP: "" },
      { DODO_TEST_PRODUCT_BUSINESS: "pdt_bad id" },
      { DODO_TEST_PRODUCT_BUSINESS: "pdt_test_startup" },
    ];
    for (const change of cases)
      assert.equal(
        billingConfiguration({ ...testValues, AHIBIZZ_BILLING: "test", ...change }),
        null,
        JSON.stringify(change),
      );
  });
  // Once per process, a fixed sentence.
  assert.deepEqual(messages, [["Billing is switched on but its configuration is incomplete."]]);
});

test("a product maps back to its package, an unknown one to none", () => {
  const config = billingConfiguration({ ...testValues, AHIBIZZ_BILLING: "test" });
  assert.ok(config);
  assert.equal(packageOfProduct(config, "pdt_test_basic"), "basic");
  assert.equal(packageOfProduct(config, "pdt_test_startup"), "startup");
  assert.equal(packageOfProduct(config, "pdt_test_business"), "business");
  assert.equal(packageOfProduct(config, "pdt_live_business"), null);
  assert.equal(packageOfProduct(config, null), null);
});

const creditValues = {
  DODO_TEST_PRODUCT_CREDITS_SMALL: "pdt_test_credits_small",
  DODO_TEST_PRODUCT_CREDITS_MEDIUM: "pdt_test_credits_medium",
  DODO_TEST_PRODUCT_CREDITS_LARGE: "pdt_test_credits_large",
};

test("credits have a mode only where all three packs are set, as on the web", () => {
  const on = { ...testValues, ...creditValues, AHIBIZZ_BILLING: "test" };
  assert.equal(creditsMode(on), "test");
  assert.equal(creditsMode({ ...on, AHIBIZZ_BILLING: "off" }), null);
  assert.equal(creditsMode({ ...testValues, AHIBIZZ_BILLING: "test" }), null);
  assert.equal(creditsMode({ ...on, DODO_TEST_PRODUCT_CREDITS_LARGE: "" }), null);
  // The Play edition has no billing, but the same credits are still there to show and spend.
  assert.equal(billingConfiguration(on, true), null);
});

test("the Play edition has no billing whatever the flag says", () => {
  const script = `
    const { billingConfiguration, creditsMode } = await import("./src/server/billing/config.ts");
    const env = JSON.parse(process.env.FIXTURE);
    process.stdout.write(JSON.stringify(billingConfiguration(env)));
    process.stderr.write(String(creditsMode(env)));
  `;
  const run = (distribution: string) =>
    spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
      cwd: `${import.meta.dirname}/..`,
      encoding: "utf8",
      env: {
        ...process.env,
        NEXT_PUBLIC_AHIBIZZ_DISTRIBUTION: distribution,
        FIXTURE: JSON.stringify({ ...testValues, ...creditValues, AHIBIZZ_BILLING: "test" }),
      },
    });
  const play = run("google-play");
  assert.equal(play.status, 0, play.stderr);
  assert.equal(play.stdout, "null");
  // Credits stay: the Play edition shows and spends them (never buys).
  assert.equal(play.stderr, "test");
  const web = run("");
  assert.equal(web.status, 0, web.stderr);
  assert.equal(JSON.parse(web.stdout).mode, "test");
});

test("the price list: fixed euro cents beside the unchanged KM prices, and the rank", () => {
  assert.deepEqual(
    (["basic", "startup", "business"] as const).map((id) => [
      packageMonthlyPrice(id),
      packageMonthlyChargeEurCents(id),
      packageRank(id),
    ]),
    [
      [50, 2556, 0],
      [80, 4090, 1],
      [120, 6136, 2],
    ],
  );
});
