import type { Pool, PoolClient } from "pg";
import { kmText } from "../../lib/admin-overview";
import { creditPack, creditPackIds, isCreditPackId } from "../../lib/credits";
import {
  isPackageId,
  type PackageId,
  packageIds,
  packageMonthlyChargeEurCents,
  packageMonthlyPrice,
  packageName,
} from "../../lib/packages";
import { AccountAccessError } from "../auth/accounts";
import type { BillingConfig } from "./config";
import { liveSubscriptionStatuses } from "./free-term";
import { chargedKm } from "./invoices";

/**
 * What the administration sees of billing (specification 5.9): how each owner's membership
 * stands, and the events held for a look. Resolving a held event records who looked and what was
 * noted; it changes no package. A package is corrected by the existing manual assignment.
 */
export type AdminBillingAccount = {
  userId: string;
  standing: "exempt" | "free" | "paid" | "manual" | "lapsed";
  paidThrough: string | null;
  freeUntil: string | null;
  cancelAtPeriodEnd: boolean;
  paymentProblem: boolean;
  nextPackage: PackageId | null;
};
export type AdminHeldEvent = {
  inboxId: string;
  eventType: string;
  outcome: string | null;
  receivedAt: string;
  userName: string | null;
  amountMinor: number | null;
  currency: string | null;
};
export type AdminBilling = {
  mode: BillingConfig["mode"];
  accounts: AdminBillingAccount[];
  held: AdminHeldEvent[];
};

const iso = (value: Date | null) => (value ? value.toISOString() : null);

/**
 * Whether an account's membership stands on a subscription it pays; `mode` null means nobody pays.
 * IN, not EXISTS: the table is read once for a whole list, not once for every member of it.
 */
export const payingMemberSql = (userId: string, mode: string) =>
  `${userId} IN (SELECT s.user_id FROM billing_subscription s WHERE s.mode=${mode} AND s.granted)`;

/**
 * What `membershipStanding` asks of an account `u`; $1 the billing mode, $2 the live statuses.
 * The subscription is the live one, else one that still gives its membership.
 */
export const standingColumns = `
  (u.role<>'member' OR COALESCE(u.founder,false)) AS exempt, COALESCE(p.package,'basic') AS held,
  f.free_until, t.lapses_at, s.status, s.paid_through, s.cancel_at_period_end, s.scheduled_package`;
export const standingJoins = `
  LEFT JOIN account_package p ON p.user_id=u.id
  LEFT JOIN account_free_period f ON f.user_id=u.id
  LEFT JOIN billing_free_term t ON t.user_id=u.id
  LEFT JOIN (
    SELECT DISTINCT ON (user_id) user_id, status, paid_through, cancel_at_period_end, scheduled_package
      FROM billing_subscription WHERE mode=$1 AND (granted OR status=ANY($2::text[]))
     ORDER BY user_id, (status=ANY($2::text[])) DESC, created_at DESC) s ON s.user_id=u.id`;
export type StandingRow = {
  exempt: boolean;
  held: string;
  free_until: Date | null;
  lapses_at: Date | null;
  status: string | null;
  paid_through: Date | null;
  cancel_at_period_end: boolean | null;
  scheduled_package: string | null;
};
export function membershipStanding(
  row: StandingRow,
  now: Date,
): Omit<AdminBillingAccount, "userId"> {
  const lapsed = row.held === "basic" && row.lapses_at !== null && row.lapses_at <= now;
  return {
    standing: row.exempt
      ? "exempt"
      : row.status !== null
        ? "paid"
        : row.held !== "basic"
          ? "manual"
          : lapsed
            ? "lapsed"
            : "free",
    paidThrough: iso(row.paid_through),
    freeUntil: iso(row.free_until),
    cancelAtPeriodEnd: row.cancel_at_period_end === true,
    paymentProblem: row.status === "on_hold" || row.status === "past_due",
    nextPackage: isPackageId(row.scheduled_package) ? row.scheduled_package : null,
  };
}

export async function readAdminBilling(
  client: Pick<PoolClient, "query">,
  config: BillingConfig,
  now: Date = new Date(),
): Promise<AdminBilling> {
  // Those that keep at least one business.
  const accounts = await client.query<StandingRow & { user_id: string }>(
    `SELECT u.id AS user_id, ${standingColumns}
       FROM auth_user u ${standingJoins}
      WHERE u.erased_at IS NULL AND EXISTS (
        SELECT 1 FROM directory_business d
         WHERE d.owner_user_id=u.id AND d.deleted_at IS NULL AND d.status<>'archived')
      ORDER BY u.id LIMIT 2000`,
    [config.mode, liveSubscriptionStatuses],
  );
  return {
    mode: config.mode,
    accounts: accounts.rows.map((row) => ({
      userId: row.user_id,
      ...membershipStanding(row, now),
    })),
    held: await readHeldEvents(client, config.mode),
  };
}

/** What a held event says of itself, as far as it can be read. */
export type HeldPayment = {
  amountMinor: number | null;
  currency: string | null;
  /** Our order of Ahi credits, or of a membership, that its checkout carried. */
  creditOrderId: string | null;
  orderId: string | null;
  /** Dodo's own id of the payment: a refund and a dispute name only that one. */
  paymentId: string | null;
};
export function heldPayment(body: string): HeldPayment {
  let data: Record<string, unknown> = {};
  try {
    data = (JSON.parse(body) as { data?: Record<string, unknown> }).data ?? {};
  } catch {
    /* An emptied or unreadable body says nothing. */
  }
  const text = (value: unknown, form: RegExp) =>
    typeof value === "string" && form.test(value) ? value : null;
  const metadata = (data.metadata ?? {}) as Record<string, unknown>;
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  return {
    amountMinor: Number.isSafeInteger(data.total_amount) ? (data.total_amount as number) : null,
    currency: text(data.currency, /^[A-Z]{3}$/),
    creditOrderId: text(metadata.ahibizz_credit_order_id, uuid),
    orderId: text(metadata.ahibizz_order_id, uuid),
    paymentId: text(data.payment_id, /^[A-Za-z0-9_-]{1,128}$/),
  };
}

/** Our own price an amount equals and what it buys; null when it is no price of ours. */
export function pricedAs(held: HeldPayment): { what: string; km: number } | null {
  if (held.currency !== "EUR") return null;
  const membership = packageIds.find((id) => packageMonthlyChargeEurCents(id) === held.amountMinor);
  const pack = creditPackIds.find((id) => creditPack(id).chargeEurCents === held.amountMinor);
  // Basic and the pack of 550 credits cost the same: the order the payment names decides.
  if (membership && !(pack && held.creditOrderId))
    return { what: packageName(membership), km: packageMonthlyPrice(membership) };
  return pack ? { what: `${creditPack(pack).credits} kredita`, km: creditPack(pack).price } : null;
}
/** The amount as it came, "30,00 EUR". */
export const chargedText = ({
  amountMinor,
  currency,
}: Pick<HeldPayment, "amountMinor" | "currency">) =>
  amountMinor === null
    ? ""
    : `${(amountMinor / 100).toFixed(2).replace(".", ",")} ${currency ?? ""}`.trim();
/** "Startup, 80,00 KM": what a held payment would have paid for, else only its amount. */
export function chargeText(held: HeldPayment): string {
  const price = pricedAs(held);
  return price ? `${price.what}, ${kmText(price.km, true)}` : chargedText(held);
}

/** The payment events nobody has looked at yet, the oldest first. */
export async function readHeldEvents(
  client: Pick<PoolClient, "query">,
  mode: BillingConfig["mode"],
): Promise<AdminHeldEvent[]> {
  const { rows } = await client.query<{
    id: string;
    event_type: string;
    outcome: string | null;
    received_at: Date;
    body: string;
    name: string | null;
  }>(
    `SELECT i.id, i.event_type, i.outcome, i.received_at, i.body, u.name
       FROM billing_webhook_inbox i LEFT JOIN auth_user u ON u.id=i.user_id AND u.erased_at IS NULL
      WHERE i.status='held' AND i.resolved_at IS NULL AND i.mode=$1
      ORDER BY i.received_at, i.id LIMIT 100`,
    [mode],
  );
  return rows.map((row) => {
    const { amountMinor, currency } = heldPayment(row.body);
    return {
      inboxId: row.id,
      eventType: row.event_type,
      outcome: row.outcome,
      receivedAt: row.received_at.toISOString(),
      userName: row.name,
      amountMinor,
      currency,
    };
  });
}

/** How much of a price in KM a refund took back. */
export const refundedKm = (km: number, gross: number, refunded: number) =>
  Math.round(((km * Math.min(refunded, gross)) / gross) * 100) / 100;

/** What members paid since the first of the month on Sarajevo's calendar, in KM, less refunds. */
export async function readPaidThisMonth(
  client: Pick<PoolClient, "query">,
  mode: BillingConfig["mode"],
): Promise<number> {
  const { rows } = await client.query<{ item: string; gross: number; refunded: number; n: number }>(
    `WITH month AS (SELECT date_trunc('month', now() AT TIME ZONE 'Europe/Sarajevo')
                             AT TIME ZONE 'Europe/Sarajevo' AS start)
     SELECT p.package AS item, p.gross_minor AS gross, p.refunded_minor AS refunded, count(*)::int AS n
       FROM billing_payment p, month
      WHERE p.mode=$1 AND p.status='succeeded' AND p.gross_minor>0 AND p.package IS NOT NULL
        AND p.paid_at >= month.start
      GROUP BY 1, 2, 3
     UNION ALL
     -- A pack is counted in credits: a refund is written as the credits it took back.
     SELECT o.pack, o.credits, back.credits, count(*)::int
       FROM month, credit_ledger l JOIN credit_order o ON o.id=l.order_id,
            LATERAL (SELECT COALESCE(-sum(r.delta),0)::int AS credits FROM credit_ledger r
                      WHERE r.order_id=o.id AND r.kind='refund') back
      WHERE l.mode=$1 AND l.kind='purchase' AND l.created_at >= month.start
      GROUP BY 1, 2, 3`,
    [mode],
  );
  const km = rows.reduce((sum, { item, gross, refunded, n }) => {
    const price = isCreditPackId(item)
      ? creditPack(item).price
      : isPackageId(item)
        ? chargedKm(item, gross)
        : 0;
    return sum + n * (price - refundedKm(price, gross, refunded));
  }, 0);
  return Math.round(km * 100) / 100;
}

/** Marks a held event as looked at. Nothing else changes. */
export async function resolveHeldEvent(
  pool: Pick<Pool, "query">,
  config: BillingConfig,
  actorId: string,
  input: unknown,
): Promise<void> {
  const invalid = () => new AccountAccessError(400, "INVALID_INPUT");
  if (!input || typeof input !== "object" || Array.isArray(input)) throw invalid();
  const value = input as Record<string, unknown>;
  const note = typeof value.note === "string" ? value.note.trim() : "";
  if (
    Object.keys(value).some((key) => key !== "inboxId" && key !== "note") ||
    typeof value.inboxId !== "string" ||
    !/^[0-9]{1,18}$/.test(value.inboxId) ||
    note.length < 1 ||
    note.length > 500
  )
    throw invalid();
  const done = await pool.query(
    `UPDATE billing_webhook_inbox SET resolved_at=now(), resolved_by=$2, resolution_note=$3
      WHERE id=$1 AND mode=$4 AND status='held' AND resolved_at IS NULL`,
    [value.inboxId, actorId, note, config.mode],
  );
  if (!done.rowCount) throw new AccountAccessError(404, "NOT_FOUND");
}
