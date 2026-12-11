import { notFound, redirect } from "next/navigation";
import { ModerationUnavailable } from "../../../../../../components/moderation/ModerationUnavailable";
import { msg } from "../../../../../../lib/i18n/translate";
import {
  accountWarningsPath,
  moderationPaths,
  warningRedirectPath,
} from "../../../../../../lib/moderation";
import { titled } from "../../../../../../server/i18n";
import { readAdministrationPage } from "../../../../../../server/moderation/pages";
import { requireOpen } from "../../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Opomena");

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * One warning, named by the owner's "Piši podršci" in the support queue: the page finds the
 * account it was given to and opens that account's warnings (screen 1) with this one beside them.
 */
export default async function WarningPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOpen();
  const { id } = await params;
  if (!uuid.test(id)) notFound();
  const read = await readAdministrationPage(warningRedirectPath(id), ({ admin }, headers) =>
    admin.warningOwner(headers, id),
  );
  if (read.value) redirect(`${accountWarningsPath(read.value)}?opomena=${encodeURIComponent(id)}`);
  return (
    <ModerationUnavailable
      title={msg("Opomena")}
      backHref={moderationPaths.queue}
      missing={msg("Ove opomene nema.")}
      status={read.status}
    />
  );
}
