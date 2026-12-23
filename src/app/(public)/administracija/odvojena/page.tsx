import { headers } from "next/headers";
import { AdministrationSetup } from "../../../../components/admin/AdministrationSetup";
import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { systemBack } from "../../../../lib/admin-navigation";
import type { Administrator } from "../../../../lib/admin-system";
import { readAdministrators } from "../../../../server/admin/system";
import { sendAway } from "../../../../server/administrator";
import { getAccountService } from "../../../../server/auth/accounts";
import {
  type AdministrationState,
  readAdministration,
} from "../../../../server/auth/administration";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
import { requireOpen } from "../../../../server/opening-gate";
import { logUnavailable } from "../../../../server/system-log";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Ko vodi administraciju",
  robots: { index: false, follow: false },
};

/** Who leads the administration, and its hand-over to the separate account. */
export default async function SeparateAdministrationPage() {
  await requireOpen();
  const auth = getAuthService(),
    pool = getAuthDatabasePool(),
    service = getAccountService();
  let state: AdministrationState | null = null;
  let administrators: Administrator[] = [];
  if (auth && pool && service) {
    const given = await headers();
    try {
      state = await readAdministration(auth, pool, given);
      administrators = await service.adminRead(given, readAdministrators, false);
    } catch (error) {
      sendAway(error, "/administracija/odvojena");
      logUnavailable("Administration account", error);
      state = null;
    }
  }
  if (!state) return <AdminUnavailable title="Ko vodi administraciju" back={systemBack} />;
  return <AdministrationSetup initial={state} administrators={administrators} />;
}
