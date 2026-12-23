import type { Pool, PoolClient } from "pg";
import { creditPack, isCreditPackId } from "../../lib/credits";
import { isPackageId, type PackageId } from "../../lib/packages";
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

/** Whether an account's membership stands on a subscription it pays; `mode` null means nobody pays. */
export const payingMemberSql = (userId: string, mode: string) =>
  `EXISTS (SELECT 1 FROM billing_subscription s
            WHERE s.user_id=${userId} AND s.mode=${mode} AND s.granted)`;

export async function readAdminBilling(
  client: Pick<PoolClient, "query">,
  config: BillingConfig,
  now: Date = new Date(),
): Promise<AdminBilling> {
  // The same accounts the membership table lists: those that keep at least one business.
  const accounts = await client.query<{
    user_id: string;
    exempt: boolean;
    held: string;
    free_until: Date | null;
    lapses_at: Date | null;
    status: string | null;
    paid_through: Date | null;
    cancel_at_period_end: boolean | null;
    scheduled_package: string | null;
  }>(
    `SELECT u.id AS user_id,
            (u.role<>'member' OR COALESCE(u.founder,false)) AS exempt,
            COALESCE(p.package,'basic') AS held, f.free_until, t.lapses_at,
            s.status, s.paid_through, s.cancel_at_period_end, s.scheduled_package
       FROM auth_user u
       LEFT JOIN account_package p ON p.user_id=u.id
       LEFT JOIN account_free_period f ON f.user_id=u.id
       LEFT JOIN billing_free_term t ON t.user_id=u.id
       LEFT JOIN LATERAL (
         SELECT status, paid_through, cancel_at_period_end, scheduled_package
           FROM billing_subscription b
          WHERE b.user_id=u.id AND b.mode=$1 AND (b.granted OR b.status=ANY($2::text[]))
          ORDER BY (b.status=ANY($2::text[])) DESC, b.created_at DESC LIMIT 1
       ) s ON true
      WHERE u.erased_at IS NULL AND EXISTS (
        SELECT 1 FROM directory_business d
         WHERE d.owner_user_id=u.id AND d.deleted_at IS NULL AND d.status<>'archived')
      ORDER BY u.id LIMIT 2000`,
    [config.mode, liveSubscriptionStatuses],
  );
  return {
    mode: config.mode,
    accounts: accounts.rows.map((row) => {
      const subscribed = row.status !== null;
      const lapsed =
        !subscribed &&
        row.held === "basic" &&
        row.lapses_at !== null &&
        row.lapses_at.getTime() <= now.getTime();
      return {
        userId: row.user_id,
        standing: row.exempt
          ? "exempt"
          : subscribed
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
    }),
    held: await readHeldEvents(client, config.mode),
  };
}

/** The amount and currency of a held payment, when its event carries them. */
export function heldAmount(body: string): { amountMinor: number | null; currency: string | null } {
  let amountMinor: number | null = null;
  let currency: string | null = null;
  try {
    const data = (JSON.parse(body) as { data?: Record<string, unknown> }).data ?? {};
    if (typeof data.total_amount === "number" && Number.isSafeInteger(data.total_amount))
      amountMinor = data.total_amount;
    if (typeof data.currency === "string" && /^[A-Z]{3}$/.test(data.currency))
      currency = data.currency;
  } catch {
    /* An emptied body carries neither. */
  }
  return { amountMinor, currency };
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
    const { amountMinor, currency } = heldAmount(row.body);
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
     SELECT o.pack, o.amount_minor, 0, count(*)::int
       FROM credit_ledger l JOIN credit_order o ON o.id=l.order_id, month
      WHERE l.mode=$1 AND l.kind='purchase' AND o.status='paid' AND l.created_at >= month.start
      GROUP BY 1, 2`,
    [mode],
  );
  const km = rows.reduce((sum, { item, gross, refunded, n }) => {
    const price = isCreditPackId(item)
      ? creditPack(item).price
      : isPackageId(item)
        ? chargedKm(item, gross)
        : 0;
    return sum + n * price * (1 - Math.min(refunded, gross) / gross);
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
