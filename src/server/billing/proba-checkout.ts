import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { probaMode } from "../../../scripts/proba-mode.mjs";
import { creditPack } from "../../lib/credits";
import { membershipPath, packageMonthlyPrice } from "../../lib/packages";
import { isProbaCheckoutId, type ProbaCheckoutView } from "../../lib/proba-checkout";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import type { BillingConfig } from "./config";
import { type BillingService, billingService, memberRoute, reply } from "./http";
import {
  type ProbaDodoEvent,
  type ProbaDodoStore,
  probaDodoStore,
  readProbaCheckout,
  settleProbaCheckout,
} from "./proba-dodo";
import { webhookSignature } from "./signature";
import { type PaymentReader, receiveWebhook } from "./webhook";

/**
 * The trial app's checkout (docs/handover/PROBA.md, part 7): what the simulator's page shows of
 * one session and its two outcomes, "Plati (proba)" and "Kartica odbijena (proba)".
 *
 * Neither outcome marks anything paid by itself. The simulator settles its own session
 * (proba-dodo.ts) and then tells the app exactly as Dodo would: with the same signed events,
 * handed to the same receiver the webhook route uses. What the member then holds is decided by
 * that code, as on the live app.
 *
 * All of it exists only on the trial app with the simulated configuration. Everywhere else the
 * service is "off": the page and the interface answer 404 and nothing is read or written.
 */
export type ProbaCheckoutDeps = {
  config: BillingConfig;
  pool: Pool;
  dodo: PaymentReader;
  /** The app's public origin: the return address must be on it. */
  origin: string;
  store: ProbaDodoStore;
};
export type ProbaCheckoutService = BillingService & { store: ProbaDodoStore };

/** The parts the trial checkout needs; "off" unless this is the trial app paying by simulator. */
export function probaCheckoutService(): ProbaCheckoutService | "off" | null {
  if (!probaMode()) return "off";
  const service = billingService();
  if (service === "off" || service === null) return service;
  if (service.config.simulated !== true) return "off";
  return { ...service, store: probaDodoStore(service.pool) };
}

/** Whose order a session belongs to: the simulator's page is shown to that account alone. */
async function sessionOwner(deps: ProbaCheckoutDeps, sessionId: string): Promise<string | null> {
  const result = await deps.pool.query<{ user_id: string | null }>(
    `SELECT user_id FROM billing_order WHERE mode=$1 AND dodo_session_id=$2
     UNION ALL SELECT user_id FROM credit_order WHERE mode=$1 AND dodo_session_id=$2`,
    [deps.config.mode, sessionId],
  );
  return result.rows[0]?.user_id ?? null;
}

/** What the page shows of a session; null when there is none for this account. */
export async function probaCheckoutView(
  deps: ProbaCheckoutDeps,
  sessionId: string,
  userId: string,
): Promise<ProbaCheckoutView | null> {
  if (!probaMode() || deps.config.simulated !== true || !isProbaCheckoutId(sessionId)) return null;
  if ((await sessionOwner(deps, sessionId)) !== userId) return null;
  const checkout = await readProbaCheckout(deps.store, sessionId);
  if (!checkout) return null;
  // Where Dodo would send the person afterwards: the app's own return page, and nowhere else.
  let returnPath: string;
  try {
    const url = new URL(checkout.returnUrl);
    if (url.origin !== deps.origin) return null;
    returnPath = `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
  const { product } = checkout;
  const view = { sessionId, eurCents: product.price, status: checkout.status, returnPath };
  if (product.kind === "membership")
    return {
      ...view,
      item: { kind: "membership", package: product.package },
      kmPrice: packageMonthlyPrice(product.package),
      todayEurCents: checkout.trialDays > 0 ? 0 : product.price,
      backPath: `${membershipPath}?clanarine=1`,
      retryPath: `/naplata/placanje?paket=${product.package}`,
    };
  const pack = creditPack(product.pack);
  return {
    ...view,
    item: { kind: "credits", credits: pack.credits },
    kmPrice: pack.price,
    todayEurCents: product.price,
    backPath: "/naplata/krediti",
    retryPath: "/naplata/krediti",
  };
}

/**
 * Hands one event to the app as Dodo's webhook would: the same envelope, signed with the
 * simulated configuration's secret, through the same receiver. The secret is never written out.
 */
export async function deliverProbaEvent(
  deps: Pick<ProbaCheckoutDeps, "config" | "pool" | "dodo">,
  event: ProbaDodoEvent,
  now: Date,
): Promise<void> {
  if (!probaMode() || deps.config.simulated !== true) return;
  const id = `evt_proba_${randomBytes(12).toString("hex")}`;
  const raw = new TextEncoder().encode(
    JSON.stringify({
      business_id: "bus_proba",
      type: event.type,
      timestamp: now.toISOString(),
      data: {
        payload_type: event.type.startsWith("subscription.") ? "Subscription" : "Payment",
        ...event.data,
      },
    }),
  );
  const timestamp = String(Math.floor(now.getTime() / 1000));
  const signature = webhookSignature(deps.config.webhookSecret, id, timestamp, raw);
  await receiveWebhook(
    deps,
    new Headers({
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${signature.toString("base64")}`,
    }),
    raw,
    now,
  );
}

export type ProbaCheckoutAction = "pay" | "decline";
export function probaCheckoutAction(input: unknown): ProbaCheckoutAction {
  const value =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const { action } = value;
  if (Object.keys(value).length !== 1 || (action !== "pay" && action !== "decline"))
    throw new AccountAccessError(400, "INVALID_INPUT");
  return action;
}

/**
 * One of the page's two outcomes for the account's own session. A session is settled once: a
 * second call changes nothing and sends nothing. Null when the account has no such session.
 */
export async function actOnProbaCheckout(
  deps: ProbaCheckoutDeps,
  sessionId: string,
  userId: string,
  action: ProbaCheckoutAction,
  now: Date = new Date(),
): Promise<ProbaCheckoutView | null> {
  if (!(await probaCheckoutView(deps, sessionId, userId))) return null;
  const settled = await settleProbaCheckout(deps.store, sessionId, action, now);
  if (!settled) return null;
  for (const [index, event] of settled.events.entries())
    try {
      // In the order Dodo sends them, a moment apart.
      await deliverProbaEvent(deps, event, new Date(now.getTime() + index));
    } catch {
      // As when a delivery of Dodo's is lost: the order's own check reads the session and its
      // payment from the simulator, and the sweep does the rest.
    }
  return probaCheckoutView(deps, sessionId, userId);
}

/** The page's interface behind the session: the member's own sessions only. */
export function createProbaCheckout(
  service: ProbaCheckoutService,
  now: () => Date = () => new Date(),
) {
  const access = createAccountAccess(service.auth);
  async function member(headers: Headers, change: boolean): Promise<string> {
    const signed = await access.session(headers);
    await accountTransaction(service.pool, (client) =>
      access.authority(client, signed, false, change ? "write" : "read"),
    );
    return signed.userId;
  }
  const found = (view: ProbaCheckoutView | null): ProbaCheckoutView => {
    if (!view) throw new AccountAccessError(404, "NOT_FOUND");
    return view;
  };
  return {
    async view(headers: Headers, sessionId: string) {
      return found(await probaCheckoutView(service, sessionId, await member(headers, false)));
    },
    async act(headers: Headers, sessionId: string, input: unknown) {
      const action = probaCheckoutAction(input);
      const userId = await member(headers, true);
      return found(await actOnProbaCheckout(service, sessionId, userId, action, now()));
    },
  };
}
export type ProbaCheckout = ReturnType<typeof createProbaCheckout>;

function sessionOf(request: Request): string | null {
  const url = new URL(request.url);
  const id = /^\/api\/checkout\/proba\/([^/]+)$/.exec(url.pathname)?.[1];
  return id && !url.search && isProbaCheckoutId(id) ? id : null;
}

export function createProbaCheckoutHandlers(
  source: () => { members: ProbaCheckout; origin: string } | "off" | null,
) {
  return {
    /** `GET /api/checkout/proba/{session}`: what the trial panel shows. */
    view: memberRoute(source, "GET", "none", async (checkout, request) => {
      const id = sessionOf(request);
      if (!id) return reply({ code: "NOT_FOUND" }, 404);
      return reply(await checkout.view(request.headers, id));
    }),
    /** `POST /api/checkout/proba/{session}`: `{ "action": "pay" | "decline" }`. */
    act: memberRoute(source, "POST", "json", async (checkout, request, value) => {
      const id = sessionOf(request);
      if (!id) return reply({ code: "NOT_FOUND" }, 404);
      return reply(await checkout.act(request.headers, id, value));
    }),
  };
}
export const probaCheckoutHandlers = createProbaCheckoutHandlers(() => {
  const service = probaCheckoutService();
  return service === "off" || service === null
    ? service
    : { members: createProbaCheckout(service), origin: service.origin };
});
