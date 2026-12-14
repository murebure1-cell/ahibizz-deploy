import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminScreen, Note } from "../../../../components/admin/AdminKit";
import { CategoryManager } from "../../../../components/admin/CategoryManager";
import { contentPaths } from "../../../../lib/admin-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { getTranslator } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const t = await getTranslator();
  return { title: t("Kategorije"), robots: { index: false, follow: false } };
}

/** The page authorizes the view; every category request checks the current owner again. */
export default async function ContentCategories() {
  await requireOpen();
  const loginPath = `/prijava?nastavi=${encodeURIComponent(contentPaths.categories)}`;
  let profile: SafeAccountProfile | undefined;
  try {
    const service = getAccountService();
    if (service) profile = await service.read(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(loginPath);
  }
  if (profile && profile.role !== "owner") redirect("/nalog");
  const t = await getTranslator();
  return (
    <AdminScreen title={t("Kategorije")} backHref={contentPaths.home} backLabel={t("Sadržaj")}>
      {profile ? (
        <CategoryManager key={profile.id} expectedAccountId={profile.id} />
      ) : (
        <Note tone="error" icon="warning" role="alert">
          {t("Kategorije trenutno nisu dostupne. Pokušaj ponovo kasnije.")}
        </Note>
      )}
    </AdminScreen>
  );
}
