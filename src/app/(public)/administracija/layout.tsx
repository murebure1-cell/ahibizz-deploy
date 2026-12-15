import type { ReactNode } from "react";
import { AdminToolLayout } from "../../../components/admin/AdminToolLayout";
import { requireOpen } from "../../../server/opening-gate";

/** On a computer the tool pages stand in the administration's sidebar (AdminToolLayout). */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireOpen();
  return <AdminToolLayout>{children}</AdminToolLayout>;
}
