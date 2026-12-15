import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MapPoints } from "../../../../components/admin/MapPoints";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { adminSectionPath, mapPointsPath } from "../../../../lib/admin-navigation";
import { readEligibleNavigationRole } from "../../../../lib/session-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Tačke na mapi");

/**
 * "Tačke na mapi", for the administration only: published businesses that state an exact
 * address and have no point on the map get one from that address. The address grants nothing;
 * the page asks for the administrator's account, and every action asks the server again.
 */
export default async function MapPointsPage() {
  await requireOpen();
  const login = `/prijava?nastavi=${encodeURIComponent(mapPointsPath)}`;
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
      <main id="glavni-sadrzaj" className={rowStyles.screen}>
        <ScreenBar
          title={t("Tačke na mapi")}
          backHref={adminSectionPath("businesses")}
          backLabel={t("Djelatnosti")}
        />
        <p className={rowStyles.lead} role="alert">
          {t(
            "Administracija trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.",
          )}
        </p>
      </main>
    );
  }
  return <MapPoints key={profile.id} operatorId={profile.id} />;
}
