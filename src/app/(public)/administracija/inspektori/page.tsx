import { InspectorList } from "../../../../components/moderation/Inspectors";
import { ModerationUnavailable } from "../../../../components/moderation/ModerationUnavailable";
import { adminSectionPath } from "../../../../lib/admin-navigation";
import { msg } from "../../../../lib/i18n/translate";
import { moderationPaths } from "../../../../lib/moderation";
import { getAccountService } from "../../../../server/auth/accounts";
import { titled } from "../../../../server/i18n";
import { readAdministrationPage } from "../../../../server/moderation/pages";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Inspektori");

/** Screen 7, the list: the accounts marked "Inspektor". The administration only. */
export default async function InspectorsPage() {
  await requireOpen();
  const read = await readAdministrationPage(
    moderationPaths.inspectors,
    async ({ admin }, headers) => {
      const inspectors = await admin.inspectorList(headers);
      const operator = await getAccountService()?.read(headers);
      if (!operator) throw new Error("account_unavailable");
      return { inspectors, operatorId: operator.id };
    },
  );
  if (!read.value)
    return (
      <ModerationUnavailable
        title={msg("Inspektori")}
        backHref={adminSectionPath("rules")}
        backLabel="Prijave i pravila"
        missing={msg(
          "Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.",
        )}
        status={read.status}
      />
    );
  return <InspectorList inspectors={read.value.inspectors} operatorId={read.value.operatorId} />;
}
