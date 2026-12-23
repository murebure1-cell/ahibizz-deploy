import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { MapPoints } from "../../../../components/admin/MapPoints";
import { mapPointsPath } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Tačke na mapi");

/**
 * "Tačke na mapi", for the administration only: published businesses that state an exact
 * address and have no point on the map get one from that address.
 */
export default async function MapPointsPage() {
  await requireOpen();
  const profile = await administrator(mapPointsPath);
  if (!profile) return <AdminUnavailable />;
  return <MapPoints key={profile.id} operatorId={profile.id} />;
}
