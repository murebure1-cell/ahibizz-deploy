import { type ListView, listViewQuery, readListView } from "./admin-list";
import { adminSectionPath } from "./admin-navigation";
import { numbers } from "./admin-today";

/** "Krediti i uplate": what members paid, spent and got back (src/server/admin/payments.ts). */
export const paymentFilters = {
  sve: "Sve",
  provjera: "Čeka provjeru",
  clanarine: "Članarine",
  krediti: "Krediti",
  vraceno: "Vraćeno",
} as const;
export type PaymentFilter = keyof typeof paymentFilters;
export const paymentFilterIds = Object.keys(paymentFilters) as PaymentFilter[];

export const paymentStates = {
  held: "Čeka provjeru",
  resolved: "Riješeno",
  paid: "Plaćeno",
  refunded: "Vraćeno",
  failed: "Nije prošlo",
  manual: "Ručno",
} as const;
export type PaymentState = keyof typeof paymentStates;

export const paymentsPerPage = 30;
/** `member` shows the payments of one member; words search through everybody again. */
export type PaymentView = ListView<PaymentFilter> & { member: string | null };
export function readPaymentView(params: URLSearchParams): PaymentView {
  const view = readListView(params, paymentFilters, "sve");
  const member = params.get("clan") ?? "";
  return { ...view, member: !view.q && /^[A-Za-z0-9_-]{1,128}$/.test(member) ? member : null };
}
export function paymentViewQuery(view: PaymentView): string {
  const query = new URLSearchParams(listViewQuery(view, "sve"));
  if (view.member && !view.q) query.set("clan", view.member);
  return query.toString();
}
export function paymentListPath(view: PaymentView): string {
  const query = paymentViewQuery(view);
  return `${adminSectionPath("payments")}${query ? `&${query}` : ""}`;
}
/** Where the button "Riješi" of a membership leads: what of this member's waits for a look. */
export const heldPaymentsPath = (member: string) =>
  paymentListPath({ show: "provjera", q: "", page: 1, member });

export type PaymentRow = {
  id: string;
  at: string;
  /** Null when the event names nobody; an erased account has no card to open. */
  member: { id: string | null; name: string } | null;
  what: string;
  /** Under it: the business of a paid place, or how much of a payment went back. */
  detail: string | null;
  amount: string;
  state: PaymentState;
  /** Under the state: why it waits, or what was written when it was resolved. */
  reason: string | null;
  /** Only while it waits: what came, and what of ours it was for. */
  held: { inboxId: string; came: string; ordered: string | null } | null;
};
export type PaymentPage = {
  rows: PaymentRow[];
  counts: Record<PaymentFilter, number>;
  /** The one member asked for. */
  member: { id: string; name: string } | null;
};
export function readPaymentPage(value: unknown): PaymentPage {
  const page = (value ?? {}) as PaymentPage;
  numbers(page.counts, paymentFilterIds);
  if (
    !Array.isArray(page.rows) ||
    !page.rows.every((row) => Object.hasOwn(paymentStates, row.state))
  )
    throw new Error("Invalid payments");
  return page;
}
