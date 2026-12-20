import { type CreditPackId, creditPackIds } from "../../lib/credits";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { openingState } from "../../lib/opening";
import { type PackageId, packageIds } from "../../lib/packages";

/**
 * Web membership billing through Dodo Payments (migration 0079). One server-only setting,
 * `AHIBIZZ_BILLING`, is both the switch and the mode: absent, empty, `off` or anything unknown
 * keeps billing off; `test` and `live` switch it on with that mode's own values. While it is off
 * the app behaves as it did before billing existed: no route, page, sweep or lapse.
 */
export type BillingMode = "test" | "live";
export type BillingConfig = {
  mode: BillingMode;
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
  products: Record<PackageId, string>;
  /**
   * The one-time products of the Ahi credit packs (src/lib/credits.ts). Absent while they are
   * not all set: credits are then not offered at all, and memberships work as they did.
   */
  creditProducts?: Record<CreditPackId, string>;
};
type Environment = Readonly<Record<string, string | undefined>>;

const baseUrls: Record<BillingMode, string> = {
  test: "https://test.dodopayments.com",
  live: "https://live.dodopayments.com",
};
const productPattern = /^pdt_[A-Za-z0-9_-]{1,100}$/;
const keyPattern = /^[A-Za-z0-9._-]{1,300}$/;
const secretPattern = /^whsec_[A-Za-z0-9+/]{1,400}={0,2}$/;

let reported = false;
function incomplete(): null {
  if (!reported) {
    reported = true;
    console.error("Billing is switched on but its configuration is incomplete.");
  }
  return null;
}

export function billingMode(env: Environment = process.env): BillingMode | null {
  const flag = env.AHIBIZZ_BILLING;
  return flag === "test" || flag === "live" ? flag : null;
}

/**
 * The billing configuration, or null when billing is off, in the Play edition, or when a value
 * of the selected mode is missing or malformed. Only the selected mode's variables are read.
 */
export function billingConfiguration(
  env: Environment = process.env,
  play = IS_PLAY_EDITION,
): BillingConfig | null {
  const mode = billingMode(env);
  if (!mode || play) return null;
  const prefix = mode === "test" ? "DODO_TEST_" : "DODO_LIVE_";
  const apiKey = env[`${prefix}API_KEY`] ?? "";
  const webhookSecret = env[`${prefix}WEBHOOK_SECRET`] ?? "";
  if (
    !apiKey.startsWith(mode === "test" ? "dodo_test_" : "dodo_live_") ||
    !keyPattern.test(apiKey) ||
    !secretPattern.test(webhookSecret)
  )
    return incomplete();
  const products = {} as Record<PackageId, string>;
  for (const id of packageIds) {
    const product = env[`${prefix}PRODUCT_${id.toUpperCase()}`] ?? "";
    if (!productPattern.test(product)) return incomplete();
    products[id] = product;
  }
  if (new Set(Object.values(products)).size !== packageIds.length) return incomplete();
  const config: BillingConfig = { mode, baseUrl: baseUrls[mode], apiKey, webhookSecret, products };
  // Ahi credits: all three products, each a different one and none a package's. Anything less
  // leaves the membership configuration as it is, without credits.
  const credits = creditPackIds.map(
    (id) => env[`${prefix}PRODUCT_CREDITS_${id.toUpperCase()}`] ?? "",
  );
  if (
    credits.every((product) => productPattern.test(product)) &&
    new Set([...credits, ...Object.values(products)]).size ===
      creditPackIds.length + packageIds.length
  )
    config.creditProducts = Object.fromEntries(
      creditPackIds.map((id, index) => [id, credits[index]]),
    ) as Record<CreditPackId, string>;
  return config;
}

/** The package a Dodo product stands for in this configuration. */
export function packageOfProduct(config: BillingConfig, productId: unknown): PackageId | null {
  return packageIds.find((id) => config.products[id] === productId) ?? null;
}

/** Whether a member can be offered a paid package now: billing is on and the app is open. */
export function billingOffered(): boolean {
  return (
    billingConfiguration() !== null &&
    !openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed
  );
}

/** Whether Ahi credits can be bought now: billing is offered and the three packs have products. */
export function creditsOffered(): boolean {
  return billingOffered() && billingConfiguration()?.creditProducts !== undefined;
}

/**
 * The billing mode Ahi credits are kept in wherever they exist, the Play edition included: there
 * they are shown and spent on "Sponzorisano", never bought (the owner's decision of 2026-12-19).
 * Null while billing is off or the three credit packs are not all set, exactly as on the web.
 */
export function creditsMode(env: Environment = process.env): BillingMode | null {
  return billingConfiguration(env, false)?.creditProducts ? billingMode(env) : null;
}
