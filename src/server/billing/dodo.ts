import type { BillingConfig } from "./config";
import { probaDodoTransport } from "./proba-dodo";

/**
 * The calls the app makes to Dodo Payments, with `fetch` only (no server SDK). Every answer is
 * read field by field: a field of the wrong type is an invalid answer, never a guess. A GET is
 * repeated once after a network error or a 5xx; a call that changes something is never repeated.
 *
 * The trial app's simulated configuration (config.ts) is the one case without a network: its
 * client talks to the simulator inside this process (proba-dodo.ts) and `fetch` is never used.
 */
export class DodoError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    options?: ErrorOptions,
  ) {
    super("Dodo request could not be completed.", options);
  }
}
export type DodoTransport = (input: string, init: RequestInit) => Promise<Response>;

function wrong(): never {
  throw new DodoError(502, "DODO_INVALID_RESPONSE");
}
type Fields = Record<string, unknown>;
function record(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value)) wrong();
  return value as Fields;
}
function text(value: unknown, maximum = 2000): string {
  if (typeof value !== "string" || !value || value.length > maximum) wrong();
  return value;
}
/** An optional field that Dodo left empty is absent, whichever way it says so. */
function absent(value: unknown): boolean {
  return value === null || value === undefined || value === "";
}
function textOrNull(value: unknown, maximum = 2000): string | null {
  return absent(value) ? null : text(value, maximum);
}
function whole(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) wrong();
  return value;
}
function wholeOrNull(value: unknown): number | null {
  return value === null || value === undefined ? null : whole(value);
}
function flag(value: unknown): boolean {
  if (typeof value !== "boolean") wrong();
  return value;
}
function instant(value: unknown): Date {
  const date = new Date(text(value, 64));
  if (!Number.isFinite(date.getTime())) wrong();
  return date;
}
function instantOrNull(value: unknown): Date | null {
  return absent(value) ? null : instant(value);
}
function list(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) wrong();
  return value;
}
/** Metadata as Dodo returns it: a flat object of strings; anything else in it is left out. */
function metadata(value: unknown): Record<string, string> {
  if (value === null || value === undefined) return {};
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(record(value)))
    if (typeof entry === "string") result[key] = entry;
  return result;
}
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
function identifier(value: unknown): string {
  const id = text(value, 128);
  if (!idPattern.test(id)) wrong();
  return id;
}
function identifierOrNull(value: unknown): string | null {
  return absent(value) ? null : identifier(value);
}

export type DodoRefund = {
  refundId: string;
  paymentId: string;
  status: "succeeded" | "failed" | "pending" | "review";
  amount: number | null;
  currency: string | null;
  isPartial: boolean;
  createdAt: Date;
};
export function parseRefund(value: unknown): DodoRefund {
  const data = record(value);
  const status = text(data.status, 30);
  if (status !== "succeeded" && status !== "failed" && status !== "pending" && status !== "review")
    wrong();
  return {
    refundId: identifier(data.refund_id),
    paymentId: identifier(data.payment_id),
    status,
    amount: wholeOrNull(data.amount),
    currency: textOrNull(data.currency, 10),
    isPartial: flag(data.is_partial),
    createdAt: instant(data.created_at),
  };
}

export type DodoPayment = {
  paymentId: string;
  /** Dodo's own word; null until the payment has an outcome. */
  status: string | null;
  totalAmount: number;
  currency: string;
  tax: number | null;
  settlementAmount: number | null;
  settlementCurrency: string | null;
  settlementTax: number | null;
  subscriptionId: string | null;
  customerId: string;
  metadata: Record<string, string>;
  productCart: { productId: string; quantity: number }[] | null;
  refunds: unknown[];
  disputes: unknown[];
  checkoutSessionId: string | null;
  chargeType: string | null;
  errorCode: string | null;
  cardLastFour: string | null;
  cardNetwork: string | null;
  createdAt: Date;
};
export function parsePayment(value: unknown): DodoPayment {
  const data = record(value);
  const cart =
    data.product_cart === null || data.product_cart === undefined
      ? null
      : list(data.product_cart).map((entry) => {
          const item = record(entry);
          return { productId: text(item.product_id, 200), quantity: whole(item.quantity) };
        });
  return {
    paymentId: identifier(data.payment_id),
    status: textOrNull(data.status, 60),
    totalAmount: whole(data.total_amount),
    currency: text(data.currency, 10),
    tax: wholeOrNull(data.tax),
    settlementAmount: wholeOrNull(data.settlement_amount),
    settlementCurrency: textOrNull(data.settlement_currency, 10),
    settlementTax: wholeOrNull(data.settlement_tax),
    subscriptionId: identifierOrNull(data.subscription_id),
    customerId: identifier(record(data.customer).customer_id),
    metadata: metadata(data.metadata),
    productCart: cart,
    refunds: list(data.refunds),
    disputes: list(data.disputes),
    checkoutSessionId: textOrNull(data.checkout_session_id, 200),
    chargeType: textOrNull(data.charge_type, 60),
    errorCode: textOrNull(data.error_code, 200),
    cardLastFour: textOrNull(data.card_last_four, 20),
    cardNetwork: textOrNull(data.card_network, 60),
    createdAt: instant(data.created_at),
  };
}

export const subscriptionStatuses = [
  "pending",
  "active",
  "past_due",
  "on_hold",
  "paused",
  "cancelled",
  "failed",
  "expired",
] as const;
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];
export type DodoSubscription = {
  subscriptionId: string;
  status: SubscriptionStatus;
  productId: string;
  quantity: number;
  currency: string;
  nextBillingDate: Date;
  previousBillingDate: Date | null;
  cancelAtNextBillingDate: boolean;
  cancelledAt: Date | null;
  customerId: string;
  metadata: Record<string, string>;
  scheduledChange: { id: string; productId: string; quantity: number; effectiveAt: Date } | null;
};
export function parseSubscription(value: unknown): DodoSubscription {
  const data = record(value);
  const status = text(data.status, 30) as SubscriptionStatus;
  if (!subscriptionStatuses.includes(status)) wrong();
  let scheduledChange: DodoSubscription["scheduledChange"] = null;
  if (data.scheduled_change !== null && data.scheduled_change !== undefined) {
    const change = record(data.scheduled_change);
    instant(change.created_at);
    scheduledChange = {
      id: text(change.id, 200),
      productId: text(change.product_id, 200),
      quantity: whole(change.quantity),
      effectiveAt: instant(change.effective_at),
    };
  }
  return {
    subscriptionId: identifier(data.subscription_id),
    status,
    productId: text(data.product_id, 200),
    quantity: whole(data.quantity),
    currency: text(data.currency, 10),
    nextBillingDate: instant(data.next_billing_date),
    previousBillingDate: instantOrNull(data.previous_billing_date),
    cancelAtNextBillingDate: flag(data.cancel_at_next_billing_date),
    cancelledAt: instantOrNull(data.cancelled_at),
    customerId: identifier(record(data.customer).customer_id),
    metadata: metadata(data.metadata),
    scheduledChange,
  };
}

export type DodoCheckout = { sessionId: string; checkoutUrl: string };
export type DodoCheckoutState = {
  id: string;
  paymentId: string | null;
  paymentStatus: string | null;
};
export type DodoProduct = {
  isRecurring: boolean;
  price: {
    type: string;
    currency: string;
    price: number;
    paymentFrequencyInterval: string | null;
    paymentFrequencyCount: number | null;
    taxInclusive: boolean | null;
  };
};
export type DodoLedgerEntry = {
  id: string;
  eventType: string;
  amount: number;
  currency: string;
  isCredit: boolean;
  createdAt: Date;
};
export type DodoPaymentMethodUpdate = {
  paymentLink: string | null;
  paymentId: string | null;
  expiresOn: Date | null;
};

const invoiceLimit = 5 * 1024 * 1024;

export function createDodoClient(config: BillingConfig, given?: DodoTransport) {
  const transport = given ?? (config.simulated ? probaDodoTransport() : fetch);
  async function send(method: string, path: string, body?: unknown): Promise<Response> {
    const attempt = () =>
      transport(`${config.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
    let response: Response;
    try {
      response = await attempt();
      if (method === "GET" && response.status >= 500) response = await attempt();
    } catch (error) {
      if (method !== "GET") throw new DodoError(502, "DODO_UNREACHABLE", { cause: error });
      try {
        response = await attempt();
      } catch (again) {
        throw new DodoError(502, "DODO_UNREACHABLE", { cause: again });
      }
    }
    return response;
  }
  async function refuse(response: Response): Promise<never> {
    let code = "DODO_ERROR";
    try {
      const body: unknown = await response.json();
      if (body && typeof body === "object" && typeof (body as Fields).code === "string")
        code = ((body as Fields).code as string).slice(0, 80);
    } catch {
      /* An answer without a readable body keeps the general code. */
    }
    throw new DodoError(response.status, code);
  }
  async function json(method: string, path: string, body?: unknown): Promise<Fields> {
    const response = await send(method, path, body);
    if (!response.ok) await refuse(response);
    let value: unknown;
    try {
      value = await response.json();
    } catch {
      wrong();
    }
    return record(value);
  }
  /** A changing call whose answer carries nothing the app reads. */
  async function done(method: string, path: string, body?: unknown, missingIsDone = false) {
    const response = await send(method, path, body);
    if (missingIsDone && response.status === 404) return;
    if (!response.ok) await refuse(response);
  }
  const at = (value: string) => encodeURIComponent(identifierArgument(value));

  return {
    async createCheckout(body: Record<string, unknown>): Promise<DodoCheckout> {
      const data = await json("POST", "/checkouts", body);
      return { sessionId: text(data.session_id, 200), checkoutUrl: text(data.checkout_url, 2000) };
    },
    async readCheckout(id: string): Promise<DodoCheckoutState> {
      const data = await json("GET", `/checkouts/${at(id)}`);
      return {
        id: text(data.id, 200),
        paymentId: identifierOrNull(data.payment_id),
        paymentStatus: textOrNull(data.payment_status, 60),
      };
    },
    async readPayment(id: string): Promise<DodoPayment> {
      return parsePayment(await json("GET", `/payments/${at(id)}`));
    },
    async readSubscription(id: string): Promise<DodoSubscription> {
      return parseSubscription(await json("GET", `/subscriptions/${at(id)}`));
    },
    /** Only a cancellation at the next billing date is ever sent. */
    async patchSubscription(id: string, body: { cancel_at_next_billing_date: true }) {
      await done("PATCH", `/subscriptions/${at(id)}`, {
        cancel_at_next_billing_date: body.cancel_at_next_billing_date,
      });
    },
    async changePlan(id: string, body: Record<string, unknown>) {
      await done("POST", `/subscriptions/${at(id)}/change-plan`, body);
    },
    /** 204 is done; 404 means no change was scheduled, which is done as well. */
    async cancelScheduledChange(id: string) {
      await done("DELETE", `/subscriptions/${at(id)}/change-plan/scheduled`, undefined, true);
    },
    async updatePaymentMethod(id: string, returnUrl: string): Promise<DodoPaymentMethodUpdate> {
      const data = await json("POST", `/subscriptions/${at(id)}/update-payment-method`, {
        type: "new",
        return_url: returnUrl,
      });
      return {
        paymentLink: textOrNull(data.payment_link, 2000),
        paymentId: identifierOrNull(data.payment_id),
        expiresOn: instantOrNull(data.expires_on),
      };
    },
    /** The invoice of one payment as PDF bytes, at most 5 MB. */
    async readInvoicePdf(paymentId: string): Promise<Uint8Array> {
      const response = await send("GET", `/invoices/payments/${at(paymentId)}`);
      if (!response.ok) await refuse(response);
      const declared = Number(response.headers.get("content-length") ?? "0");
      if (declared > invoiceLimit) wrong();
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (
        bytes.length > invoiceLimit ||
        bytes.length < 4 ||
        bytes[0] !== 0x25 ||
        bytes[1] !== 0x50 ||
        bytes[2] !== 0x44 ||
        bytes[3] !== 0x46
      )
        wrong();
      return bytes;
    },
    async readProduct(id: string): Promise<DodoProduct> {
      const data = await json("GET", `/products/${at(id)}`);
      const price = record(data.price);
      return {
        isRecurring: flag(data.is_recurring),
        price: {
          type: text(price.type, 60),
          currency: text(price.currency, 10),
          price: whole(price.price),
          paymentFrequencyInterval: textOrNull(price.payment_frequency_interval, 30),
          paymentFrequencyCount: wholeOrNull(price.payment_frequency_count),
          taxInclusive:
            price.tax_inclusive === null || price.tax_inclusive === undefined
              ? null
              : flag(price.tax_inclusive),
        },
      };
    },
    /**
     * The ids of a subscription's succeeded payments, newest page of at most 100
     * (https://docs.dodopayments.com/api-reference/payments/get-payments: `GET /payments` with
     * `subscription_id`, `status` and `page_size`; the answer is `{ items: [{ payment_id }] }`).
     * The list's items are short; each payment is then read whole with `readPayment`.
     */
    async listSubscriptionPayments(subscriptionId: string): Promise<string[]> {
      const data = await json(
        "GET",
        `/payments?subscription_id=${at(subscriptionId)}&status=succeeded&page_size=100`,
      );
      if (!Array.isArray(data.items)) wrong();
      return data.items.map((entry) => identifier(record(entry).payment_id));
    },
    async readLedger(paymentId: string): Promise<DodoLedgerEntry[]> {
      const data = await json(
        "GET",
        `/balances/ledger?reference_object_id=${at(paymentId)}&page_size=100`,
      );
      if (!Array.isArray(data.items)) wrong();
      return data.items.map((entry) => {
        const item = record(entry);
        return {
          id: text(item.id, 200),
          eventType: text(item.event_type, 100),
          amount: whole(item.amount),
          currency: text(item.currency, 10),
          isCredit: flag(item.is_credit),
          createdAt: instant(item.created_at),
        };
      });
    },
  };
}
function identifierArgument(value: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new DodoError(400, "DODO_INVALID_ARGUMENT");
  return value;
}

export type DodoClient = ReturnType<typeof createDodoClient>;
