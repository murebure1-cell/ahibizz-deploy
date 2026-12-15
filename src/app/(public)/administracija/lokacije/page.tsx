import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BusinessLocationBatch } from "../../../../components/admin/BusinessLocationBatch";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { adminSectionPath } from "../../../../lib/admin-navigation";
import { readEligibleNavigationRole } from "../../../../lib/session-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { getTranslator } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
export const dynamic = "force-dynamic";
export const metadata = { title: "Lokacije djelatnosti" };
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
  const t = await getTranslator();
  if (!profile)
    return (
      <main id="glavni-sadrzaj" className={rowStyles.screen}>
        <ScreenBar
          title="Lokacije djelatnosti"
          backHref={adminSectionPath("businesses")}
          backLabel={t("Djelatnosti")}
        />
        <p className={rowStyles.lead} role="alert">
          Administracija trenutno nije dostupna. <Link href={login}>Na prijavu</Link>
        </p>
      </main>
    );
  return <BusinessLocationBatch key={profile.id} expectedAccountId={profile.id} />;
}
