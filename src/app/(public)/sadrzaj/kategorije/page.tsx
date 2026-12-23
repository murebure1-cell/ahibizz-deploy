import { AdminScreen, AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { CategoryManager } from "../../../../components/admin/CategoryManager";
import { categoryBack, contentPaths } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kategorije", robots: { index: false, follow: false } };

/** The page authorizes the view; every category request checks the current owner again. */
export default async function ContentCategories() {
  await requireOpen();
  const profile = await administrator(contentPaths.categories);
  if (!profile) return <AdminUnavailable title="Uredi kategorije" back={categoryBack} />;
  return (
    <AdminScreen title="Uredi kategorije" back={categoryBack}>
      <CategoryManager key={profile.id} expectedAccountId={profile.id} />
    </AdminScreen>
  );
}
