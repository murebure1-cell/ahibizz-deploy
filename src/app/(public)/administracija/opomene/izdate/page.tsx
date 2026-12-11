import { IssuedWarnings } from "../../../../../components/moderation/IssuedWarnings";
import { ModerationUnavailable } from "../../../../../components/moderation/ModerationUnavailable";
import { issuedWarningsPath } from "../../../../../lib/admin-tabs";
import { msg } from "../../../../../lib/i18n/translate";
import { moderationPaths } from "../../../../../lib/moderation";
import { titled } from "../../../../../server/i18n";
import { readAdministrationPage } from "../../../../../server/moderation/pages";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Izdate opomene");

type Search = { trazi?: string | string[]; stranica?: string | string[] };

/** Izdate opomene (owner, 2026-12-11): every warning given. The administration only. */
export default async function IssuedWarningsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  await requireOpen();
  const search = await searchParams;
  const asked = typeof search.stranica === "string" ? Number(search.stranica) : 1;
  const page = Number.isSafeInteger(asked) && asked >= 1 && asked <= 10000 ? asked - 1 : 0;
  const query = typeof search.trazi === "string" ? search.trazi.slice(0, 80) : null;
  const read = await readAdministrationPage(issuedWarningsPath, ({ admin }, headers) =>
    admin.issued(headers, page, query),
  );
  if (!read.value)
    return (
      <ModerationUnavailable
        title={msg("Izdate opomene")}
        backHref={moderationPaths.queue}
        missing={msg("Podaci trenutno nisu dostupni.")}
        status={read.status}
      />
    );
  return <IssuedWarnings initial={read.value} />;
}
