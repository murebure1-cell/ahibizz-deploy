import type { Pool } from "pg";
import { type Locale, localeCookie, resolveLocale } from "../../lib/i18n/locales";
import { openingState } from "../../lib/opening";
import { readAuthConfiguration } from "../auth";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "../auth/service";
import { readFlatJson } from "../flat-json";
import { logUnavailable, recordFault } from "../system-log";
import { type AdminBilling, readAdminBilling, resolveHeldEvent } from "./admin";
import { type BillingConfig, billingConfiguration } from "./config";
import {
  type CreditOrderState,
  type CreditsState,
  creditOrderInput,
  placeCreditOrder,
  readCredits,
  verifyCreditOrder,
} from "./credits";
import { createDodoClient, type DodoClient, DodoError } from "./dodo";
import { listInvoices, readInvoice } from "./invoices";
import {
  cancelMembership,
  cancelScheduledMembershipChange,
  changeMembership,
  membershipCardLink,
  membershipState,
} from "./membership";
import { type OrderState, orderInput, type PlacedOrder, placeOrder, verifyOrder } from "./orders";
import { webhookBodyLimit } from "./signature";
import { receiveWebhook } from "./webhook";

/**
 * The HTTP side of billing. Every reply is uncached. With billing off (or in the Play edition)
 * every interface under /api/checkout answers 404 as if it were not there.
 */
function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

/** The raw body, or null when it is larger than the limit. */
async function rawBody(request: Request, limit: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Dodo's webhook. It is authenticated by its signature alone: no session, no origin, and it
 * stays reachable while the app is closed.
 */
export function createWebhookHandler(
  service: () => { config: BillingConfig | null; pool: Pool | null },
  now: () => Date = () => new Date(),
) {
  return async (request: Request): Promise<Response> => {
    try {
      const { config, pool } = service();
      if (!config) return reply({ code: "NOT_FOUND" }, 404);
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      const raw = await rawBody(request, webhookBodyLimit);
      if (!raw) return reply({ code: "REQUEST_TOO_LARGE" }, 413);
      if (!pool) return reply({ code: "BILLING_UNAVAILABLE" }, 503);
      const result = await receiveWebhook({ pool, config }, request.headers, raw, now());
      // A wrong key would refuse every payment without anyone hearing of it.
      if (result.status === 401) recordFault("server", "Dodo webhook", "Signature refused");
      return reply(result.body, result.status);
    } catch (error) {
      logUnavailable("Dodo webhook", error);
      return reply({ code: "BILLING_UNAVAILABLE" }, 503);
    }
  };
}

export const handleBillingWebhook = createWebhookHandler(() => {
  const config = billingConfiguration();
  // The database is not touched while billing is off.
  return { config, pool: config ? getAuthDatabasePool() : null };
});

/*
 * The member's own interfaces (specification 5.2). Each needs a session with the account named
 * in X-AhiBizz-Account-ID; a change needs the app's own origin and a JSON body.
 */
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}
/** The interface language of the request, as the pages resolve it. */
export function requestLocale(headers: Headers): Locale {
  const chosen = (headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === localeCookie)?.[1];
  // No language asked for, or "any" (what a client without a preference sends): the app's own
  // language, Bosnian, which the frame shows in Croatian. Never English by default.
  const asked = headers.get("accept-language")?.trim();
  return resolveLocale(chosen, asked && asked !== "*" && asked !== "*/*" ? asked : null);
}

export type BillingService = {
  config: BillingConfig;
  pool: Pool;
  auth: AuthService;
  dodo: DodoClient;
  /** The app's public origin (the auth base URL's). */
  origin: string;
};

/** Order creation and the member's reads, behind the session. */
export function createBillingOrders(service: BillingService, now: () => Date = () => new Date()) {
  const { config, pool, auth, dodo, origin } = service;
  const access = createAccountAccess(auth);
  async function signedIn(headers: Headers) {
    if (!headers.get("X-AhiBizz-Account-ID")) fail(401, "AUTHENTICATION_REQUIRED");
    const signed = await access.session(headers);
    if (signed.expectedAccountId !== signed.userId) fail(401, "ACCOUNT_IDENTITY_CHANGED");
    return signed;
  }
  return {
    async createOrder(headers: Headers, input: unknown): Promise<PlacedOrder> {
      const order = orderInput(input);
      const signed = await signedIn(headers);
      return placeOrder(
        { pool, config, dodo, origin },
        signed.userId,
        order,
        requestLocale(headers),
        (client) => access.authority(client, signed),
        now(),
      );
    },
    async readOrder(headers: Headers, orderId: string): Promise<OrderState> {
      if (!uuidPattern.test(orderId)) fail(400, "INVALID_INPUT");
      const signed = await signedIn(headers);
      await accountTransaction(pool, (client) => access.authority(client, signed, false, "read"));
      return verifyOrder({ pool, config, dodo }, orderId.toLowerCase(), signed.userId, now());
    },
  };
}
export type BillingOrders = ReturnType<typeof createBillingOrders>;

function failure(error: unknown): Response {
  if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
  if (error instanceof DodoError) return reply({ code: "CHECKOUT_UNAVAILABLE" }, 502);
  return reply({ code: "BILLING_UNAVAILABLE" }, 503);
}
type OrdersSource = () => { orders: BillingOrders; origin: string } | "off" | null;

/** `POST /api/checkout/membership`: a new order and its checkout session. */
export function createMembershipHandler(source: OrdersSource) {
  return async (request: Request): Promise<Response> => {
    try {
      const service = source();
      if (service === "off") return reply({ code: "NOT_FOUND" }, 404);
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (!service) return reply({ code: "BILLING_UNAVAILABLE" }, 503);
      if (request.headers.get("origin") !== service.origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const value = await readFlatJson(
        request,
        () => fail(400, "INVALID_INPUT"),
        () => fail(413, "REQUEST_TOO_LARGE"),
      );
      const placed = await service.orders.createOrder(request.headers, value);
      return reply(placed.body, placed.status);
    } catch (error) {
      return failure(error);
    }
  };
}

/** `GET /api/checkout/membership/orders/{id}`: the member's own order, verified with Dodo. */
export function createOrderStateHandler(source: OrdersSource) {
  return async (request: Request): Promise<Response> => {
    try {
      const service = source();
      if (service === "off") return reply({ code: "NOT_FOUND" }, 404);
      if (request.method !== "GET") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (!service) return reply({ code: "BILLING_UNAVAILABLE" }, 503);
      const url = new URL(request.url);
      const id = /^\/api\/checkout\/membership\/orders\/([^/]+)$/.exec(url.pathname)?.[1];
      if (!id || url.search) return reply({ code: "INVALID_INPUT" }, 400);
      return reply(await service.orders.readOrder(request.headers, id));
    } catch (error) {
      return failure(error);
    }
  };
}

/** The parts of the running app billing needs, or why there are none. */
export function billingService(): BillingService | "off" | null {
  const config = billingConfiguration();
  if (!config) return "off";
  try {
    const auth = getAuthService();
    const pool = getAuthDatabasePool();
    const origin = readAuthConfiguration()?.baseURL;
    if (!auth || !pool || !origin) return null;
    return { config, pool, auth, dodo: createDodoClient(config), origin: new URL(origin).origin };
  } catch {
    return null;
  }
}
const runningOrders: OrdersSource = () => {
  const service = billingService();
  return service === "off" || service === null
    ? service
    : { orders: createBillingOrders(service), origin: service.origin };
};
export const handleMembershipRequest = createMembershipHandler(runningOrders);
export const handleOrderStateRequest = createOrderStateHandler(runningOrders);

/**
 * For the routes' closed-app wrapper: the app counts as closed for billing only while billing is
 * on, so with billing off every interface here answers 404 exactly as before it existed.
 */
export function closedForBilling(): boolean {
  return (
    billingConfiguration() !== null &&
    openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed
  );
}

/*
 * "Moj paket" (specification 5.2, 5.7, 5.12): the member's state, cancelling, changing the
 * package, a new card after a failed charge, and the invoices.
 */
export function createBillingMembers(service: BillingService, now: () => Date = () => new Date()) {
  const { config, pool, auth, dodo, origin } = service;
  const access = createAccountAccess(auth);
  const deps = { pool, config, dodo, origin };
  /** The signed-in account, its session checked against the database. */
  async function member(headers: Headers, change: boolean): Promise<string> {
    if (!headers.get("X-AhiBizz-Account-ID")) fail(401, "AUTHENTICATION_REQUIRED");
    const signed = await access.session(headers);
    if (signed.expectedAccountId !== signed.userId) fail(401, "ACCOUNT_IDENTITY_CHANGED");
    await accountTransaction(pool, (client) =>
      access.authority(client, signed, false, change ? "write" : "read"),
    );
    return signed.userId;
  }
  return {
    async state(headers: Headers) {
      return membershipState(deps, await member(headers, false), now());
    },
    async cancel(headers: Headers) {
      return cancelMembership(deps, await member(headers, true), now());
    },
    async change(headers: Headers, input: unknown) {
      return changeMembership(deps, await member(headers, true), input, now());
    },
    async cancelChange(headers: Headers) {
      return cancelScheduledMembershipChange(deps, await member(headers, true), now());
    },
    async card(headers: Headers) {
      return membershipCardLink(deps, await member(headers, true), requestLocale(headers));
    },
    async invoices(headers: Headers) {
      return { invoices: await listInvoices(pool, await member(headers, false), config) };
    },
    async invoice(headers: Headers, id: string) {
      // A plain download link carries no account header; the session alone names the member.
      const signed = await access.session(headers);
      await accountTransaction(pool, (client) => access.authority(client, signed, false, "read"));
      return readInvoice(deps, signed.userId, id);
    },
  };
}
export type BillingMembers = ReturnType<typeof createBillingMembers>;
type MembersSource = () => { members: BillingMembers; origin: string } | "off" | null;

/**
 * One interface of "Moj paket". A change needs the app's own origin; one with a body needs JSON
 * (read flat, unknown keys refused by the action), one without a body reads none.
 */
function memberRoute<Members = BillingMembers>(
  source: () => { members: Members; origin: string } | "off" | null,
  method: "GET" | "POST" | "DELETE",
  body: "json" | "empty" | "none",
  run: (members: Members, request: Request, value: unknown) => Promise<Response>,
) {
  return async (request: Request): Promise<Response> => {
    try {
      const service = source();
      if (service === "off") return reply({ code: "NOT_FOUND" }, 404);
      if (request.method !== method) return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (!service) return reply({ code: "BILLING_UNAVAILABLE" }, 503);
      if (method !== "GET" && request.headers.get("origin") !== service.origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      let value: unknown;
      if (body !== "none") {
        if (
          request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
          "application/json"
        )
          return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
        value = await readFlatJson(
          request,
          () => fail(400, "INVALID_INPUT"),
          () => fail(413, "REQUEST_TOO_LARGE"),
        );
        if (
          body === "empty" &&
          (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length)
        )
          fail(400, "INVALID_INPUT");
      }
      return await run(service.members, request, value);
    } catch (error) {
      return failure(error);
    }
  };
}

export function createMemberHandlers(source: MembersSource) {
  return {
    /** `GET /api/checkout/membership` */
    state: memberRoute(source, "GET", "none", async (members, request) =>
      reply(await members.state(request.headers)),
    ),
    /** `POST /api/checkout/membership/cancel` */
    cancel: memberRoute(source, "POST", "empty", async (members, request) =>
      reply(await members.cancel(request.headers)),
    ),
    /** `POST /api/checkout/membership/change` */
    change: memberRoute(source, "POST", "json", async (members, request, value) =>
      reply(await members.change(request.headers, value)),
    ),
    /** `DELETE /api/checkout/membership/change`: the origin is checked, no body is read. */
    cancelChange: memberRoute(source, "DELETE", "none", async (members, request) =>
      reply(await members.cancelChange(request.headers)),
    ),
    /** `POST /api/checkout/membership/card` */
    card: memberRoute(source, "POST", "empty", async (members, request) =>
      reply(await members.card(request.headers)),
    ),
    /** `GET /api/checkout/membership/invoices` */
    invoices: memberRoute(source, "GET", "none", async (members, request) =>
      reply(await members.invoices(request.headers)),
    ),
    /** `GET /api/checkout/membership/invoices/{id}`: Dodo's PDF, handed on by our server. */
    invoice: memberRoute(source, "GET", "none", async (members, request) => {
      const url = new URL(request.url);
      const id = /^\/api\/checkout\/membership\/invoices\/([^/]+)$/.exec(url.pathname)?.[1];
      if (!id || url.search) return reply({ code: "INVALID_INPUT" }, 400);
      const { bytes, fileName } = await members.invoice(request.headers, id);
      return new Response(Buffer.from(bytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${fileName}"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }),
  };
}
const runningMembers: MembersSource = () => {
  const service = billingService();
  return service === "off" || service === null
    ? service
    : { members: createBillingMembers(service), origin: service.origin };
};
export const memberHandlers = createMemberHandlers(runningMembers);

/*
 * "Ahi krediti" (the owner's decision of 2026-12-07): the member's balance and history, a new
 * order of a pack, and the state of an order. The same session, origin and JSON rules as above.
 */
export function createBillingCredits(service: BillingService, now: () => Date = () => new Date()) {
  const { config, pool, auth, dodo, origin } = service;
  const access = createAccountAccess(auth);
  async function signedIn(headers: Headers) {
    if (!headers.get("X-AhiBizz-Account-ID")) fail(401, "AUTHENTICATION_REQUIRED");
    const signed = await access.session(headers);
    if (signed.expectedAccountId !== signed.userId) fail(401, "ACCOUNT_IDENTITY_CHANGED");
    return signed;
  }
  return {
    async state(headers: Headers): Promise<CreditsState> {
      const signed = await signedIn(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, signed, false, "read");
        return readCredits(client, config, signed.userId);
      });
    },
    async createOrder(headers: Headers, input: unknown): Promise<PlacedOrder> {
      const order = creditOrderInput(input);
      const signed = await signedIn(headers);
      return placeCreditOrder(
        { pool, config, dodo, origin },
        signed.userId,
        order,
        requestLocale(headers),
        (client) => access.authority(client, signed),
        now(),
      );
    },
    async readOrder(headers: Headers, orderId: string): Promise<CreditOrderState> {
      if (!uuidPattern.test(orderId)) fail(400, "INVALID_INPUT");
      const signed = await signedIn(headers);
      await accountTransaction(pool, (client) => access.authority(client, signed, false, "read"));
      return verifyCreditOrder({ pool, config, dodo }, orderId.toLowerCase(), signed.userId, now());
    },
  };
}
export type BillingCredits = ReturnType<typeof createBillingCredits>;
type CreditsSource = () => { members: BillingCredits; origin: string } | "off" | null;

export function createCreditHandlers(source: CreditsSource) {
  return {
    /** `GET /api/checkout/credits` */
    state: memberRoute(source, "GET", "none", async (credits, request) =>
      reply(await credits.state(request.headers)),
    ),
    /** `POST /api/checkout/credits`: a new order of a pack and its checkout session. */
    order: memberRoute(source, "POST", "json", async (credits, request, value) => {
      const placed = await credits.createOrder(request.headers, value);
      return reply(placed.body, placed.status);
    }),
    /** `GET /api/checkout/credits/orders/{id}`: the member's own order, verified with Dodo. */
    orderState: memberRoute(source, "GET", "none", async (credits, request) => {
      const url = new URL(request.url);
      const id = /^\/api\/checkout\/credits\/orders\/([^/]+)$/.exec(url.pathname)?.[1];
      if (!id || url.search) return reply({ code: "INVALID_INPUT" }, 400);
      return reply(await credits.readOrder(request.headers, id));
    }),
  };
}
export const creditHandlers = createCreditHandlers(() => {
  const service = billingService();
  if (service === "off" || service === null) return service;
  // Without the three credit products the interfaces are not there, as with billing off.
  if (!service.config.creditProducts) return "off";
  return { members: createBillingCredits(service), origin: service.origin };
});

/*
 * The administration's view of billing (specification 5.9). Each asks for the administrator's
 * account itself, so they stay reachable while the app is closed.
 */
export function createBillingAdmin(service: BillingService, now: () => Date = () => new Date()) {
  const { config, pool, auth } = service;
  const access = createAccountAccess(auth);
  async function signed(headers: Headers) {
    if (!headers.get("X-AhiBizz-Account-ID")) fail(401, "AUTHENTICATION_REQUIRED");
    const session = await access.session(headers);
    if (session.expectedAccountId !== session.userId) fail(401, "ACCOUNT_IDENTITY_CHANGED");
    return session;
  }
  return {
    async read(headers: Headers): Promise<AdminBilling> {
      const session = await signed(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, session, true, "read");
        return readAdminBilling(client, config, now());
      });
    },
    async resolve(headers: Headers, input: unknown): Promise<void> {
      const session = await signed(headers);
      const actor = await accountTransaction(pool, (client) =>
        access.authority(client, session, true),
      );
      await resolveHeldEvent(pool, config, actor.id, input);
    },
  };
}
export type BillingAdmin = ReturnType<typeof createBillingAdmin>;
type AdminSource = () => { admin: BillingAdmin; origin: string } | "off" | null;

export function createAdminHandlers(source: AdminSource) {
  return {
    /** `GET /api/checkout/admin` */
    read: async (request: Request): Promise<Response> => {
      try {
        const service = source();
        if (service === "off") return reply({ code: "NOT_FOUND" }, 404);
        if (request.method !== "GET") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        if (!service) return reply({ code: "BILLING_UNAVAILABLE" }, 503);
        return reply(await service.admin.read(request.headers));
      } catch (error) {
        return failure(error);
      }
    },
    /** `POST /api/checkout/admin/resolve` */
    resolve: async (request: Request): Promise<Response> => {
      try {
        const service = source();
        if (service === "off") return reply({ code: "NOT_FOUND" }, 404);
        if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        if (!service) return reply({ code: "BILLING_UNAVAILABLE" }, 503);
        if (request.headers.get("origin") !== service.origin)
          return reply({ code: "INVALID_ORIGIN" }, 403);
        if (
          request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
          "application/json"
        )
          return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
        const value = await readFlatJson(
          request,
          () => fail(400, "INVALID_INPUT"),
          () => fail(413, "REQUEST_TOO_LARGE"),
        );
        await service.admin.resolve(request.headers, value);
        return reply({});
      } catch (error) {
        return failure(error);
      }
    },
  };
}
export const adminHandlers = createAdminHandlers(() => {
  const service = billingService();
  return service === "off" || service === null
    ? service
    : { admin: createBillingAdmin(service), origin: service.origin };
});
