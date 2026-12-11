import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminScreen, Note } from "../../../../components/admin/AdminKit";
import { BusinessLocationBatch } from "../../../../components/admin/BusinessLocationBatch";
import { readEligibleNavigationRole } from "../../../../lib/session-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Lokacije djelatnosti");

export default async function BusinessLocationBatchPage() {
  await requireOpen();
  const login = "/prijava?nastavi=%2Fadministracija%2Flokacije";
  let profile: SafeAccountProfile | undefined;
  try {
    const service = getAccountService();
    if (service) profile = await service.read(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status)) redirect(login);
  }
  if (profile && readEligibleNavigationRole(profile) !== "owner") redirect("/nalog");
  if (!profile) {
    const t = await getTranslator();
    return (
      <AdminScreen title={t("Lokacije")} backHref="/administracija" backLabel={t("Nazad")}>
        <Note tone="error" icon="warning" role="alert">
          {t("Administracija trenutno nije dostupna.")}
        </Note>
      </AdminScreen>
    );
  }
  return <BusinessLocationBatch key={profile.id} expectedAccountId={profile.id} />;
}
