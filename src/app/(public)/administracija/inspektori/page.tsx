import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { InspectorList } from "../../../../components/moderation/Inspectors";
import { moderationPaths } from "../../../../lib/moderation";
import { getAccountService } from "../../../../server/auth/accounts";
import { readAdministrationPage } from "../../../../server/moderation/pages";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inspektori" };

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
  if (!read.value) return <AdminUnavailable />;
  return <InspectorList inspectors={read.value.inspectors} operatorId={read.value.operatorId} />;
}
