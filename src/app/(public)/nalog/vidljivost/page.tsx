import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ProfileVisibilityScreen } from "../../../../components/account/PrivacyScreens";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Vidljivost profila", {
  robots: { index: false, follow: false },
});

/** Vidljivost profila, reached from Postavke. */
export default async function Page() {
  await requireOpen();
  const t = await getTranslator();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent("/nalog/vidljivost")}`);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Vidljivost profila")}
        backHref="/nalog?odjeljak=postavke"
        backLabel={t("Postavke")}
      />
      <ProfileVisibilityScreen accountId={session.user.id} />
    </main>
  );
}
