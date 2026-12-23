import { headers } from "next/headers";
import type { ReactNode } from "react";
import { getAccountService, type SafeAccountProfile } from "../../server/auth/accounts";
import { AdminShell } from "./AdminShell";

/**
 * The layout of the administration's and the content's pages: an owner sees each one in the
 * administration's frame. Anyone else gets the page alone, which turns her away itself.
 */
export async function AdminToolLayout({ children }: { children: ReactNode }) {
  let profile: SafeAccountProfile | undefined;
  try {
    profile = await getAccountService()?.read(await headers());
  } catch {
    // The page reads the account again and answers a missing or refused one itself.
  }
  if (profile?.role !== "owner") return children;
  return (
    <AdminShell accountId={profile.id} name={profile.name}>
      {children}
    </AdminShell>
  );
}
