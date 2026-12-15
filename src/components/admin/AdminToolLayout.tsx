import { headers } from "next/headers";
import type { ReactNode } from "react";
import { getAccountService, type SafeAccountProfile } from "../../server/auth/accounts";
import { AdminToolFrame } from "./AdminToolFrame";

/**
 * The layout of the administration's and the content's pages: an owner sees each tool page in
 * the administration's sidebar. Anyone else gets the page alone, which turns her away itself.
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
    <AdminToolFrame accountId={profile.id} name={profile.name}>
      {children}
    </AdminToolFrame>
  );
}
