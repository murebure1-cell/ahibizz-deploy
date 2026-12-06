import type { Pool } from "pg";
import { isPackageId, type PackageId, packageMonthlyPrice } from "../../lib/packages";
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
  /** The catalogue price of that package in convertible marks. */
  kmPrice: number;
  /** What was charged, in euro cents. */
  eurMinor: number;
};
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
            kmPrice: packageMonthlyPrice(row.package),
            eurMinor: row.gross_minor,
          },
        ]
      : [],
  );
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
