import type { Pool } from "pg";
import { type CreditPackId, creditPack } from "../../lib/credits";
import {
  isPackageId,
  type PackageId,
  packageMonthlyChargeEurCents,
  packageMonthlyPrice,
} from "../../lib/packages";
import { AccountAccessError } from "../auth/accounts";
import type { BillingConfig } from "./config";
import type { DodoClient } from "./dodo";

/**
 * The member's invoices (specification 5.12): the list is our own payments ledger, the PDF is
 * Dodo's, fetched by our server with the API key and handed on. The browser never gets a Dodo
 * address, the key or a signed link, and no invoice is stored here.
 */
export type Invoice = {
  /** The payment's own id here. */
  id: string;
  paidAt: string;
  package: PackageId;
  /** The price in convertible marks at which this payment was charged. */
  kmPrice: number;
  /** What was charged, in euro cents. */
  eurMinor: number;
};
// Earlier prices (2026-11-30 and 2026-12-09) by the euro cents charged, so a past invoice keeps
// the price it was paid at after the catalogue changes (migrations 0091, 0100).
const pastKmByCharge: Record<number, number> = { 1529: 29.9, 2551: 49.9, 4597: 89.9, 5108: 99.9 };
const kmFromEur = (eurMinor: number) => Math.round(eurMinor * 1.95583) / 100;
/** The price in KM a charge of so many euro cents stood for. */
export function chargedKm(id: PackageId, eurMinor: number): number {
  if (eurMinor === packageMonthlyChargeEurCents(id)) return packageMonthlyPrice(id);
  return pastKmByCharge[eurMinor] ?? kmFromEur(eurMinor);
}
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function listInvoices(
  pool: Pick<Pool, "query">,
  userId: string,
  config: Pick<BillingConfig, "mode">,
): Promise<Invoice[]> {
  const result = await pool.query<{
    id: string;
    paid_at: Date;
    package: string;
    gross_minor: number;
  }>(
    `SELECT id, paid_at, package, gross_minor FROM billing_payment
      WHERE user_id=$1 AND mode=$2 AND status='succeeded' AND gross_minor>0
        AND paid_at IS NOT NULL AND package IS NOT NULL
      ORDER BY paid_at DESC, id LIMIT 24`,
    [userId, config.mode],
  );
  return result.rows.flatMap((row) =>
    isPackageId(row.package)
      ? [
          {
            id: row.id,
            paidAt: row.paid_at.toISOString(),
            package: row.package,
            kmPrice: chargedKm(row.package, row.gross_minor),
            eurMinor: row.gross_minor,
          },
        ]
      : [],
  );
}

/** A pack of Ahi credits the member paid for; only a membership has an invoice here. */
export type CreditPurchase = { id: string; paidAt: string; credits: number; kmPrice: number };

/** The newest packs of this mode that stay paid; one that was refunded is in the credits' history. */
export async function listCreditPurchases(
  pool: Pick<Pool, "query">,
  userId: string,
  config: Pick<BillingConfig, "mode">,
): Promise<CreditPurchase[]> {
  const result = await pool.query<{
    id: string;
    paid_at: Date;
    pack: CreditPackId;
    credits: number;
    amount_minor: number;
  }>(
    `SELECT o.id, l.created_at AS paid_at, o.pack, o.credits, o.amount_minor
       FROM credit_ledger l JOIN credit_order o ON o.id=l.order_id
      WHERE l.user_id=$1 AND l.mode=$2 AND l.kind='purchase' AND o.status='paid'
      ORDER BY l.id DESC LIMIT 5`,
    [userId, config.mode],
  );
  return result.rows.map((row) => {
    const pack = creditPack(row.pack);
    return {
      id: row.id,
      paidAt: row.paid_at.toISOString(),
      credits: row.credits,
      kmPrice: row.amount_minor === pack.chargeEurCents ? pack.price : kmFromEur(row.amount_minor),
    };
  });
}

/** The PDF of one of the member's own payments; another member's is as absent as a missing one. */
export async function readInvoice(
  deps: {
    pool: Pick<Pool, "query">;
    config: BillingConfig;
    dodo: Pick<DodoClient, "readInvoicePdf">;
  },
  userId: string,
  id: string,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  if (!uuidPattern.test(id)) throw new AccountAccessError(400, "INVALID_INPUT");
  const row = (
    await deps.pool.query<{ dodo_payment_id: string; day: string }>(
      `SELECT dodo_payment_id, to_char(paid_at AT TIME ZONE 'Europe/Sarajevo', 'YYYY-MM-DD') AS day
         FROM billing_payment
        WHERE id=$1 AND user_id=$2 AND mode=$3 AND status='succeeded' AND paid_at IS NOT NULL`,
      [id, userId, deps.config.mode],
    )
  ).rows[0];
  if (!row) throw new AccountAccessError(404, "NOT_FOUND");
  const bytes = await deps.dodo.readInvoicePdf(row.dodo_payment_id);
  return { bytes, fileName: `AhiBizz-racun-${row.day}.pdf` };
}
