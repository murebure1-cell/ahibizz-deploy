import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { ContentTexts } from "../../../../components/content-texts/ContentTexts";
import { contentBack, contentPaths } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Prijevodi" };

export default async function ContentTextsPage() {
  await requireOpen();
  const profile = await administrator(contentPaths.translations);
  if (!profile) return <AdminUnavailable title="Prijevodi" back={contentBack} />;
  return <ContentTexts key={profile.id} accountId={profile.id} />;
}
