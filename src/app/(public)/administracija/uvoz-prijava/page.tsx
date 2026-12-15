import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BusinessImport } from "../../../../components/admin/BusinessImport";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { businessImportPath } from "../../../../lib/admin-navigation";
import { readEligibleNavigationRole } from "../../../../lib/session-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { getTranslator } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { adminToolBack } from "../../../../server/screen-back";
export const dynamic = "force-dynamic";
export const metadata = { title: "Uvoz djelatnosti" };
export default async function BusinessImportPage() {
  await requireOpen();
  const back = await adminToolBack();
  const login = `/prijava?nastavi=${encodeURIComponent(businessImportPath)}`;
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
        <ScreenBar title="Uvoz djelatnosti" backHref={back.href} backLabel={t(back.label)} />
        <p className={rowStyles.lead} role="alert">
          Administracija trenutno nije dostupna. <Link href={login}>Na prijavu</Link>
        </p>
      </main>
    );
  return <BusinessImport key={profile.id} expectedAccountId={profile.id} back={back} />;
}
