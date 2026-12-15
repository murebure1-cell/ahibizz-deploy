import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CategoryManager } from "../../../../components/admin/CategoryManager";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { adminSectionPath, contentPaths } from "../../../../lib/admin-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { getTranslator } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kategorije", robots: { index: false, follow: false } };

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
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Kategorije")}
        backHref={adminSectionPath("content")}
        backLabel={t("Sadržaj")}
      />
      {profile ? (
        <CategoryManager key={profile.id} expectedAccountId={profile.id} />
      ) : (
        <p className={rowStyles.lead} role="alert">
          Kategorije trenutno nisu dostupne. Pokušaj ponovo kasnije.
        </p>
      )}
    </main>
  );
}
