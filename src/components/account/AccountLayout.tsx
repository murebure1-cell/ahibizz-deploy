import { headers } from "next/headers";
import type { ReactNode } from "react";
import { membershipPath } from "../../lib/packages";
import { creditsPath, sponsoredPath } from "../../lib/sponsored";
import { type AccountNavigationProfile, getAccountService } from "../../server/auth/accounts";
import { billingOffered, creditsOffered } from "../../server/billing/config";
import { AccountShell } from "./AccountShell";

/**
 * The layout of the member's own pages: on a computer each stands beside her side menu. Anyone
 * else, the administration's account too, gets the page alone, which turns her away itself.
 */
export async function AccountLayout({ children }: { children: ReactNode }) {
  let account: AccountNavigationProfile | undefined;
  try {
    account = await getAccountService()?.readNavigation(await headers());
  } catch {
    // The page reads the account again and answers a missing or refused one itself.
  }
  if (account?.kind !== "personal") return children;
  // The same accounts the payment pages let in; the founder only buys credits there.
  const member = account.profile.role === "member";
  const credits = member && creditsOffered();
  const membership = member && !account.founder && billingOffered();
  return (
    <AccountShell
      offered={{
        promotion: credits ? sponsoredPath : null,
        membership: membership ? membershipPath : credits ? creditsPath : null,
      }}
    >
      {children}
    </AccountShell>
  );
}
