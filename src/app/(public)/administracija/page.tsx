import { redirect } from "next/navigation";
import { AdminDashboard } from "../../../components/admin/AdminDashboard";
import { AdminUnavailable } from "../../../components/admin/AdminScreen";
import { adminSection, adminSectionPath, reportsPath } from "../../../lib/admin-navigation";
import { administrator } from "../../../server/administrator";
import { billingConfiguration } from "../../../server/billing/config";
import { requireOpen } from "../../../server/opening-gate";
export const dynamic = "force-dynamic";
export const metadata = { title: "Administracija" };
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const section = adminSection((await searchParams).odjeljak);
  const profile = await administrator(adminSectionPath(section));
  if (section === "rules") redirect(reportsPath);
  if (!profile) return <AdminUnavailable />;
  return <AdminDashboard accountId={profile.id} billing={billingConfiguration()?.mode ?? null} />;
}
