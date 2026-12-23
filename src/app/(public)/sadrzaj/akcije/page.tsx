import { AdminOffers } from "../../../../components/admin/AdminOffers";
import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { contentBack, contentPaths } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Akcije" };

export default async function OffersPage() {
  await requireOpen();
  const profile = await administrator(contentPaths.offers);
  if (!profile) return <AdminUnavailable title="Akcije" back={contentBack} />;
  return <AdminOffers key={profile.id} accountId={profile.id} />;
}
