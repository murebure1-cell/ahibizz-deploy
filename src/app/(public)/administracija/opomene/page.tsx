import { ModerationQueue } from "../../../../components/moderation/ModerationQueue";
import { ModerationUnavailable } from "../../../../components/moderation/ModerationUnavailable";
import { adminSectionPath } from "../../../../lib/admin-navigation";
import { msg } from "../../../../lib/i18n/translate";
import { moderationPaths } from "../../../../lib/moderation";
import { titled } from "../../../../server/i18n";
import { readAdministrationPage } from "../../../../server/moderation/pages";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Nalazi i prijave");

/** Screen 4: reports, inspectors sent and their findings. The administration only. */
export default async function ModerationQueuePage() {
  await requireOpen();
  const read = await readAdministrationPage(moderationPaths.queue, ({ admin }, headers) =>
    admin.queue(headers, "open", 0),
  );
  if (!read.value)
    return (
      <ModerationUnavailable
        title={msg("Nalazi i prijave")}
        backHref={adminSectionPath("rules")}
        backLabel="Prijave i pravila"
        missing={msg(
          "Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.",
        )}
        status={read.status}
      />
    );
  return <ModerationQueue initial={read.value} />;
}
