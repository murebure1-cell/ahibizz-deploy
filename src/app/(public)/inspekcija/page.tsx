import { InspectionTasks } from "../../../components/moderation/InspectionTasks";
import { ModerationUnavailable } from "../../../components/moderation/ModerationUnavailable";
import { msg } from "../../../lib/i18n/translate";
import { moderationPaths } from "../../../lib/moderation";
import { titled } from "../../../server/i18n";
import { readModerationPage } from "../../../server/moderation/pages";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Inspekcija");

/** The inspector's tasks (screen 5). Only an account the administration marked "Inspektor". */
export default async function InspectionPage() {
  await requireOpen();
  const read = await readModerationPage(moderationPaths.inspection, ({ inspection }, headers) =>
    inspection.tasks(headers),
  );
  if (!read.value)
    return (
      <ModerationUnavailable
        title={msg("Inspekcija")}
        backHref="/nalog"
        backLabel={msg("Moj profil")}
        missing={msg("Ova stranica je samo za inspektore. Oznaku dodjeljuje administracija.")}
        status={read.status === 403 ? 404 : read.status}
      />
    );
  return <InspectionTasks tasks={read.value.items} />;
}
