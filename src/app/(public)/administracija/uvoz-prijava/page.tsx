import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { BusinessImport } from "../../../../components/admin/BusinessImport";
import { businessImportPath } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Uvoz djelatnosti" };

export default async function BusinessImportPage() {
  await requireOpen();
  const profile = await administrator(businessImportPath);
  if (!profile) return <AdminUnavailable />;
  return <BusinessImport key={profile.id} expectedAccountId={profile.id} />;
}
