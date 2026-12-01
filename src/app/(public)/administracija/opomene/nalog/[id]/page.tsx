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

/** Screen 1: one account's businesses with their warnings, and suspending the whole account. */
export default async function AccountWarningsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOpen();
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) notFound();
  const read = await readAdministrationPage(accountWarningsPath(id), ({ admin }, headers) =>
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
