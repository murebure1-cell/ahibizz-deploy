import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { BusinessCategory } from "../../../../components/admin/BusinessCategory";
import { businessCategoryPath } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Kategorije djelatnosti");

/**
 * "Kategorije djelatnosti", for the administration only: change the category or subcategory of a
 * published business.
 */
export default async function BusinessCategoryPage() {
  await requireOpen();
  const profile = await administrator(businessCategoryPath);
  if (!profile) return <AdminUnavailable />;
  return <BusinessCategory key={profile.id} operatorId={profile.id} />;
}
