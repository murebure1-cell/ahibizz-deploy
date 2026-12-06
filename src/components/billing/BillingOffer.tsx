"use client";

import { createContext, type ReactNode, useContext } from "react";
import { payAtBusinessOfferedText, payAtBusinessText } from "../../lib/billing-texts";
import { useT } from "../i18n/LocaleProvider";

/**
 * Whether web billing is offered right now (billing on, the app open, not the Play edition), as
 * the server said when it drew the frame. Outside the frame it is "no", so every text that
 * depends on it stays as it was before billing existed.
 */
const BillingOfferContext = createContext(false);

export function BillingOffer({ offered, children }: { offered: boolean; children: ReactNode }) {
  return <BillingOfferContext.Provider value={offered}>{children}</BillingOfferContext.Provider>;
}
export function useBillingOffered(): boolean {
  return useContext(BillingOfferContext);
}

/**
 * Beside a request for an appointment, a vehicle or a stay: it is paid at the business. Once a
 * membership can be paid on the web, "there is no payment in the app" would be false, so the
 * sentence then says only that this service is not paid through AhiBizz.
 */
export function PayAtBusiness() {
  const t = useT();
  return <>{t(useBillingOffered() ? payAtBusinessOfferedText : payAtBusinessText)}</>;
}
