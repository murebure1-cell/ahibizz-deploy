import { headers } from "next/headers";
import { PeopleHub } from "../../../components/connections/PeopleHub";
import { rowStyles } from "../../../components/ui/Rows";
import { getAuthService } from "../../../server/auth/service";
import { titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const generateMetadata = titled("Ljudi");

export default async function PeoplePage() {
  await requireOpen();
  // Only which parts to show; every read behind them checks the session again.
  const accountId = await headers()
    .then((list) => getAuthService()?.api.getSession({ headers: list }))
    .then((session) => session?.user.id ?? null)
    .catch(() => null);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <PeopleHub accountId={accountId} />
    </main>
  );
}
