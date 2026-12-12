import { randomBytes } from "node:crypto";
import { probaMode } from "../../../scripts/proba-mode.mjs";
import { type CreditPackId, creditPackIds } from "../../lib/credits";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { openingState } from "../../lib/opening";
import { type PackageId, packageIds } from "../../lib/packages";

/**
 * Web membership billing through Dodo Payments (migration 0079). One server-only setting,
 * `AHIBIZZ_BILLING`, is both the switch and the mode: absent, empty, `off` or anything unknown
 * keeps billing off; `test` and `live` switch it on with that mode's own values. While it is off
 * the app behaves as it did before billing existed: no route, page, sweep or lapse.
 *
 * The trial app (docs/handover/PROBA.md, part 7) is the one exception, and only there: with no
 * `test` setting of its own it pays through a built-in stand-in for Dodo (`simulated` below), so
 * the owner walks the whole flow without a key and without money. `live` is never read on the
 * trial app: nothing there may charge a card.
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
  /**
   * Only on the trial app without Dodo settings: the client of this configuration talks to the
   * simulator inside this process (proba-dodo.ts) and never to the network. Every value above
   * is then made up here; none is a key, a secret or a product of any Dodo account.
   */
  simulated?: true;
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

/** What the setting itself asks for, before the trial app's own rules. */
function selectedMode(env: Environment): BillingMode | null {
  const flag = env.AHIBIZZ_BILLING;
  return flag === "test" || flag === "live" ? flag : null;
}

/**
 * Whether this server pays through the trial app's simulator: it is the trial app (which the
 * live app's addresses never are, scripts/proba-mode.mjs), the setting asks for neither `test`
 * nor `live`, and it is not the Play edition. Real Dodo settings always come first.
 */
export function probaBillingSimulated(env: Environment = process.env): boolean {
  return probaMode(env) && selectedMode(env) === null && !IS_PLAY_EDITION;
}

export function billingMode(env: Environment = process.env): BillingMode | null {
  const mode = selectedMode(env);
  // The trial app never runs live billing, whatever its settings say.
  if (mode === "live" && probaMode(env)) return null;
  return mode ?? (probaBillingSimulated(env) ? "test" : null);
}

/** The address the simulated configuration carries. The name can never resolve; it is never dialled. */
export const probaDodoBaseUrl = "https://dodo.proba.invalid";
/** The products the simulator knows: the three memberships and the three packs of credits. */
export const probaProducts: Record<PackageId, string> = {
  basic: "pdt_proba_basic",
  startup: "pdt_proba_startup",
  business: "pdt_proba_business",
};
export const probaCreditProducts: Record<CreditPackId, string> = {
  small: "pdt_proba_credits_small",
  medium: "pdt_proba_credits_medium",
  large: "pdt_proba_credits_large",
};
// What the simulator signs its events with: made here when first needed, kept only in this
// process's memory and never written anywhere. It guards nothing of value (the webhook's public
// address is closed while billing is simulated), so it need not outlive a restart.
let probaSecret: string | undefined;
function probaBillingConfiguration(): BillingConfig {
  probaSecret ??= `whsec_${randomBytes(32).toString("base64")}`;
  return {
    mode: "test",
    baseUrl: probaDodoBaseUrl,
    apiKey: "dodo_test_proba_simulator",
    webhookSecret: probaSecret,
    products: { ...probaProducts },
    creditProducts: { ...probaCreditProducts },
    simulated: true,
  };
}
let liveReported = false;

/**
 * The billing configuration, or null when billing is off, in the Play edition, or when a value
 * of the selected mode is missing or malformed. Only the selected mode's variables are read.
 * On the trial app with no mode selected it is the simulated one; `test` there reads the real
 * test values exactly as everywhere else, and a half-filled set stays an error, not a simulation.
 */
export function billingConfiguration(env: Environment = process.env): BillingConfig | null {
  if (IS_PLAY_EDITION) return null;
  const mode = selectedMode(env);
  if (!mode) return probaMode(env) ? probaBillingConfiguration() : null;
  if (mode === "live" && probaMode(env)) {
    if (!liveReported) {
      liveReported = true;
      console.error("Live billing is not available on the trial app; billing stays off.");
    }
    return null;
  }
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
