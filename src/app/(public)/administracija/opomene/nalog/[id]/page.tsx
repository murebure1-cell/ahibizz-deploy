import { notFound } from "next/navigation";
import { AccountWarnings } from "../../../../../../components/moderation/AccountWarnings";
import { ModerationUnavailable } from "../../../../../../components/moderation/ModerationUnavailable";
import { msg } from "../../../../../../lib/i18n/translate";
import { accountWarningsPath, moderationPaths } from "../../../../../../lib/moderation";
import { titled } from "../../../../../../server/i18n";
import { readAdministrationPage } from "../../../../../../server/moderation/pages";
import { requireOpen } from "../../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Opomene po djelatnostima");

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

/**
 * Screen 1: one account's businesses with their warnings, and suspending the whole account. A
 * warning named in the address (`?opomena=`) opens beside the list, also after signing in again.
 */
export default async function AccountWarningsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) notFound();
  const { opomena } = await searchParams;
  const open = typeof opomena === "string" && uuid.test(opomena) ? opomena : null;
  const back = open ? `${accountWarningsPath(id)}?opomena=${open}` : accountWarningsPath(id);
  const read = await readAdministrationPage(back, ({ admin }, headers) =>
    admin.account(headers, id),
  );
  if (!read.value)
    return (
      <ModerationUnavailable
        title={msg("Nalog")}
        backHref={moderationPaths.queue}
        missing={msg("Ovog naloga nema.")}
        status={read.status}
      />
    );
  return <AccountWarnings key={read.value.id} account={read.value} />;
}
