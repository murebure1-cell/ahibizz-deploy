import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { HelpTexts } from "../../../../components/content-texts/HelpTexts";
import { contentBack, contentPaths } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pitanja i odgovori" };

export default async function HelpTextsPage() {
  await requireOpen();
  const profile = await administrator(contentPaths.questions);
  if (!profile) return <AdminUnavailable title="Pitanja i odgovori" back={contentBack} />;
  return <HelpTexts key={profile.id} accountId={profile.id} />;
}
