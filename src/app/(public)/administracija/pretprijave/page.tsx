import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { PreregistrationImport } from "../../../../components/admin/PreregistrationImport";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { preregistrationsPath } from "../../../../lib/admin-navigation";
import { readEligibleNavigationRole } from "../../../../lib/session-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { getPreregistrations, type NoticeStatus } from "../../../../server/preregistration/service";
import { adminToolBack } from "../../../../server/screen-back";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Pretprijave");

/**
 * Pre-registrations, for the administration only: the import of a prepared file and the one
 * e-mail to the people it brought in. The address grants nothing; the page asks for the
 * administrator's account, and every action asks the server again.
 */
export default async function PreregistrationsPage() {
  await requireOpen();
  const back = await adminToolBack();
  const login = `/prijava?nastavi=${encodeURIComponent(preregistrationsPath)}`;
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
        <ScreenBar title={t("Pretprijave")} backHref={back.href} backLabel={t(back.label)} />
        <p className={rowStyles.lead} role="alert">
          {t(
            "Administracija trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.",
          )}
        </p>
      </main>
    );
  }
  let notices: NoticeStatus | null = null;
  try {
    // Bound to the administrator the page is drawn for, as every action of the screen is.
    const bound = new Headers(requestHeaders);
    bound.set("X-AhiBizz-Account-ID", profile.id);
    notices = (await getPreregistrations()?.notices(bound)) ?? null;
  } catch {
    // The screen still opens; it says the numbers are not available.
  }
  return (
    <PreregistrationImport key={profile.id} operatorId={profile.id} notices={notices} back={back} />
  );
}
