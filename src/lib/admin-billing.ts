import type { AdminBillingAccount } from "../server/billing/admin";
import { plainDate } from "./admin-overview";
import { accountDate } from "./display-date";
import { packageName } from "./packages";

/** How one membership stands with billing. */
export type MembershipBilling = Omit<AdminBillingAccount, "userId">;

/**
 * The administration's words for billing (specification 5.9), in Bosnian only like the rest of
 * the administration: the cell of the column "Naplata", and why an event was held.
 */
export function billingCell(account: MembershipBilling | undefined): string {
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

/** The column "Plaćena do": the day, and what stands under it when there is more to say. */
export function membershipTerm(billing: MembershipBilling): {
  until: string | null;
  note: string | null;
  tone?: "danger" | "warn";
} {
  const paid = billing.paidThrough && plainDate(billing.paidThrough);
  const free = billing.freeUntil && plainDate(billing.freeUntil);
  switch (billing.standing) {
    case "paid":
      if (billing.paymentProblem)
        return { until: paid, note: "Naplata nije uspjela", tone: "danger" };
      if (billing.cancelAtPeriodEnd) return { until: paid, note: "Otkazana", tone: "warn" };
      return {
        until: paid,
        note: billing.nextPackage && `Zatim ${packageName(billing.nextPackage)}`,
      };
    case "lapsed":
      return { until: free, note: "Besplatna godina istekla", tone: "danger" };
    case "free":
      return { until: free, note: free ? null : "Još nije počela" };
    case "manual":
      return { until: null, note: "Ručno dodijeljena" };
    default:
      return { until: null, note: null };
  }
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
