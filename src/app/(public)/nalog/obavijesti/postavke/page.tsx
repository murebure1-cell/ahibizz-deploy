import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NotificationChoicesScreen } from "../../../../../components/account/PrivacyScreens";
import { rowStyles, ScreenBar } from "../../../../../components/ui/Rows";
import { getAuthService } from "../../../../../server/auth/service";
import { getTranslator, titled } from "../../../../../server/i18n";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Vrste obavijesti", {
  robots: { index: false, follow: false },
});

/** Obavijesti, reached from Postavke. */
export default async function Page() {
  await requireOpen();
  const t = await getTranslator();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id)
    redirect(`/prijava?nastavi=${encodeURIComponent("/nalog/obavijesti/postavke")}`);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Vrste obavijesti")}
        backHref="/nalog?odjeljak=postavke"
        backLabel={t("Postavke")}
      />
      <NotificationChoicesScreen accountId={session.user.id} />
    </main>
  );
}
