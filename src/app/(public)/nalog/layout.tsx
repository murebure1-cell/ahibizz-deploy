import type { ReactNode } from "react";
import { AccountLayout } from "../../../components/account/AccountLayout";
import { requireOpen } from "../../../server/opening-gate";

/** On a computer the member's own pages stand beside her side menu (AccountLayout). */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireOpen();
  return <AccountLayout>{children}</AccountLayout>;
}
