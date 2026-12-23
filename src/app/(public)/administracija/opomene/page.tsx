import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { ModerationQueue } from "../../../../components/moderation/ModerationQueue";
import { moderationPaths } from "../../../../lib/moderation";
import { readAdministrationPage } from "../../../../server/moderation/pages";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Opomene" };

/** Screen 4: reports, inspectors sent and their findings. The administration only. */
export default async function ModerationQueuePage() {
  await requireOpen();
  const read = await readAdministrationPage(moderationPaths.queue, ({ admin }, headers) =>
    admin.queue(headers, "open", 0),
  );
  if (!read.value) return <AdminUnavailable />;
  return <ModerationQueue initial={read.value} />;
}
