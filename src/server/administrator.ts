import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { readEligibleNavigationRole } from "../lib/session-navigation";
import { AccountAccessError, getAccountService, type SafeAccountProfile } from "./auth/accounts";

/** A refused read of an administration page: to sign in and come back, or to her own account. */
export function sendAway(error: unknown, returnPath: string): void {
  if (!(error instanceof AccountAccessError)) return;
  if (error.status === 401) redirect(`/prijava?nastavi=${encodeURIComponent(returnPath)}`);
  if (error.status === 403) redirect("/nalog");
}

/**
 * The administrator a page is drawn for; anyone else is sent away. Null when the server cannot
 * say who asks (the database, most likely): the page then says it is unavailable. The address
 * grants nothing, and every action of the page asks the server again.
 */
export async function administrator(returnPath: string): Promise<SafeAccountProfile | null> {
  let profile: SafeAccountProfile | undefined;
  try {
    profile = await getAccountService()?.read(await headers());
  } catch (error) {
    // An account that may not sign in (suspended, not confirmed) is told so at the sign-in.
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(`/prijava?nastavi=${encodeURIComponent(returnPath)}`);
  }
  if (profile && readEligibleNavigationRole(profile) !== "owner") redirect("/nalog");
  return profile ?? null;
}
