import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminScreen, Note } from "../../../../components/admin/AdminKit";
import { BusinessCategory } from "../../../../components/admin/BusinessCategory";
import { businessCategoryPath } from "../../../../lib/admin-navigation";
import { readEligibleNavigationRole } from "../../../../lib/session-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Kategorije djelatnosti");

/**
 * "Kategorije djelatnosti", for the administration only: change the category or subcategory of a
 * published business. The address grants nothing; the page asks for the administrator's
 * account, and every action asks the server again.
 */
export default async function BusinessCategoryPage() {
  await requireOpen();
  const login = `/prijava?nastavi=${encodeURIComponent(businessCategoryPath)}`;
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
      <AdminScreen
        title={t("Kategorije djelatnosti")}
        backHref="/administracija"
        backLabel={t("Nazad")}
      >
        <Note tone="error" icon="warning" role="alert">
          {t("Administracija trenutno nije dostupna.")}
        </Note>
      </AdminScreen>
    );
  }
  return <BusinessCategory key={profile.id} operatorId={profile.id} />;
}
