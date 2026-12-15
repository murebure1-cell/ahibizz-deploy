import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { OpeningMail } from "../../../../components/admin/OpeningMail";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { adminSectionPath, openingMailPath } from "../../../../lib/admin-navigation";
import type { OpeningMailStatus } from "../../../../lib/opening-mail";
import { readEligibleNavigationRole } from "../../../../lib/session-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { getOpeningMail } from "../../../../server/opening-mail/service";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Email o otvaranju");

/**
 * "AhiBizz je otvoren", for the administration only: who would get which form of the message,
 * and the one action that sends it once the app is open. The address grants nothing; the page
 * asks for the administrator's account, and the action asks the server again.
 */
export default async function OpeningMailPage() {
  await requireOpen();
  const login = `/prijava?nastavi=${encodeURIComponent(openingMailPath)}`;
  const requestHeaders = await headers();
  let profile: SafeAccountProfile | undefined;
  try {
    const service = getAccountService();
    if (service) profile = await service.read(requestHeaders);
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status)) redirect(login);
  }
  if (profile && readEligibleNavigationRole(profile) !== "owner") redirect("/nalog");
  if (!profile) {
    const t = await getTranslator();
    return (
      <main id="glavni-sadrzaj" className={rowStyles.screen}>
        <ScreenBar
          title={t("Email o otvaranju")}
          backHref={adminSectionPath("system")}
          backLabel={t("Alati")}
        />
        <p className={rowStyles.lead} role="alert">
          {t(
            "Administracija trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.",
          )}
        </p>
      </main>
    );
  }
  let status: OpeningMailStatus | null = null;
  try {
    // Bound to the administrator the page is drawn for, as the action of the screen is.
    const bound = new Headers(requestHeaders);
    bound.set("X-AhiBizz-Account-ID", profile.id);
    status = (await getOpeningMail()?.status(bound)) ?? null;
  } catch {
    // The screen still opens; it says the numbers are not available.
  }
  return <OpeningMail key={profile.id} operatorId={profile.id} status={status} />;
}
