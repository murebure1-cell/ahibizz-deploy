import { notFound } from "next/navigation";
import { InspectorEditor } from "../../../../../components/moderation/Inspectors";
import { ModerationUnavailable } from "../../../../../components/moderation/ModerationUnavailable";
import { msg } from "../../../../../lib/i18n/translate";
import { inspectorPath, moderationPaths } from "../../../../../lib/moderation";
import { titled } from "../../../../../server/i18n";
import { readAdministrationPage } from "../../../../../server/moderation/pages";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Oznaka Inspektor");

/** Screen 7 for one account: the mark "Inspektor" and the areas it covers. */
export default async function InspectorPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOpen();
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) notFound();
  const read = await readAdministrationPage(inspectorPath(id), ({ admin }, headers) =>
    admin.inspectorAccount(headers, id),
  );
  if (!read.value)
    return (
      <ModerationUnavailable
        title={msg("Oznaka Inspektor")}
        backHref={moderationPaths.inspectors}
        missing={msg("Ovog naloga nema.")}
        status={read.status}
      />
    );
  return <InspectorEditor key={read.value.id} account={read.value} />;
}
