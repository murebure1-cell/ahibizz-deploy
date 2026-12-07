import type { AdminBillingAccount } from "../server/billing/admin";
import { accountDate } from "./display-date";
import { packageName } from "./packages";

/**
 * The administration's words for billing (specification 5.9), in Bosnian only like the rest of
 * the administration: the cell of the column "Naplata", and why an event was held.
 */
export function billingCell(account: AdminBillingAccount | undefined): string {
  if (!account || account.standing === "exempt") return "—";
  if (account.paymentProblem) return "Naplata nije uspjela";
  if (account.standing === "paid" && account.paidThrough) {
    const until = accountDate(account.paidThrough);
    if (account.cancelAtPeriodEnd) return `Otkazano, važi do ${until}`;
    if (account.nextPackage)
      return `Plaćeno do ${until}, zatim ${packageName(account.nextPackage)}`;
    return `Plaćeno do ${until}`;
  }
  if (account.standing === "lapsed") return "Besplatna godina istekla";
  if (account.standing === "manual") return "Ručno";
  if (account.standing === "free" && account.freeUntil)
    return `Besplatno do ${accountDate(account.freeUntil)}`;
  return "—";
}

export const heldReasons: Record<string, string> = {
  amount_mismatch: "iznos se ne slaže",
  currency_mismatch: "valuta se ne slaže",
  product_mismatch: "proizvod se ne slaže",
  unknown_reference: "nepoznata narudžba",
  second_subscription: "druga pretplata istog naloga",
  second_payment: "druga uplata za istu narudžbu kredita",
  dispute: "osporena uplata",
  refund_amount_unknown: "iznos povrata nije poznat",
  invalid_event: "događaj nije čitljiv",
  processing_error: "obrada ne uspijeva",
};
