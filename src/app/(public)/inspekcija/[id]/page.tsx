import { notFound } from "next/navigation";
import { InspectionTask } from "../../../../components/moderation/InspectionTask";
import { InspectorBadge } from "../../../../components/moderation/InspectionTasks";
import { ModerationUnavailable } from "../../../../components/moderation/ModerationUnavailable";
import { msg } from "../../../../lib/i18n/translate";
import { inspectionTaskPath, moderationPaths } from "../../../../lib/moderation";
import { getAccountService } from "../../../../server/auth/accounts";
import { titled } from "../../../../server/i18n";
import { readModerationPage } from "../../../../server/moderation/pages";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Nenajavljena provjera");

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** One task and the inspector's finding (screen 5). Only the inspector it was given to. */
export default async function InspectionTaskPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOpen();
  const { id } = await params;
  if (!uuid.test(id)) notFound();
  const read = await readModerationPage(inspectionTaskPath(id), async ({ inspection }, headers) => {
    const task = await inspection.task(headers, id);
    const account = await getAccountService()?.read(headers);
    if (!account) throw new Error("account_unavailable");
    return { task, accountId: account.id };
  });
  if (!read.value)
    return (
      <ModerationUnavailable
        title={msg("Nenajavljena provjera")}
        backHref={moderationPaths.inspection}
        backLabel={msg("Inspekcija")}
        missing={
          read.status === 403
            ? msg("Ova stranica je samo za inspektore. Oznaku dodjeljuje administracija.")
            : msg("Ovog zadatka više nema.")
        }
        status={read.status === 403 ? 404 : read.status}
      />
    );
  return (
    <InspectionTask
      key={`${read.value.task.id}:${read.value.task.status}`}
      task={read.value.task}
      accountId={read.value.accountId}
      badge={<InspectorBadge />}
    />
  );
}
