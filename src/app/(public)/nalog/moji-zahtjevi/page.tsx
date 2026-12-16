import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MyOfferRequests } from "../../../../components/offers/MyOfferRequests";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Moji zahtjevi");

/** "Moji zahtjevi" (DodatnoApp, 2026-12-16): the signed-in person's rental and stay requests. */
export default async function MyRequestsPage() {
  await requireOpen();
  const t = await getTranslator();
  const auth = getAuthService();
  const session = auth
    ? await auth.api.getSession({ headers: await headers() }).catch(() => null)
    : null;
  if (!session?.user?.id) redirect("/prijava?nastavi=%2Fnalog%2Fmoji-zahtjevi");
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar title={t("Najam i smještaj")} backHref="/nalog" backLabel={t("Moj profil")} />
      <MyOfferRequests key={session.user.id} actor={session.user.id} />
    </main>
  );
}
