import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { BusinessLocationBatch } from "../../../../components/admin/BusinessLocationBatch";
import { businessLocationBatchPath } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lokacije djelatnosti" };

export default async function BusinessLocationBatchPage() {
  await requireOpen();
  const profile = await administrator(businessLocationBatchPath);
  if (!profile) return <AdminUnavailable />;
  return <BusinessLocationBatch key={profile.id} expectedAccountId={profile.id} />;
}
