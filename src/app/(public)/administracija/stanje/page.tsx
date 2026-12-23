import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SystemStatus } from "../../../../components/admin/SystemStatus";
import { systemStatusPath } from "../../../../lib/admin-navigation";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { logUnavailable } from "../../../../server/system-log";
import { readSystemStatus } from "../../../../server/system-watch";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Stanje sistema");

/** "Stanje sistema" under Alati: the service asks for the administrator, the address grants nothing. */
export default async function SystemStatusPage() {
  await requireOpen();
  const status = await readSystemStatus(await headers()).catch((error) => {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(systemStatusPath)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
    logUnavailable("System status", error);
    return null;
  });
  return <SystemStatus status={status} now={Date.now()} />;
}
