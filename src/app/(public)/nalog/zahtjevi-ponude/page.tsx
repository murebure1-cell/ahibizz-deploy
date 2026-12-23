import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { OfferRequests } from "../../../../components/offers/OfferRequests";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { businessScreenBack } from "../../../../lib/admin-navigation";
import { getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Zahtjevi za ponudu");

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

/** "Zahtjevi za ponudu" (?djelatnost=<id>): the owner's incoming rental and stay requests. */
export default async function OfferRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ djelatnost?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const id = (await searchParams).djelatnost ?? "";
  if (!uuid.test(id)) redirect("/nalog?odjeljak=djelatnosti");
  const auth = getAuthService();
  const session = auth
    ? await auth.api.getSession({ headers: await headers() }).catch(() => null)
    : null;
  if (!session?.user?.id)
    redirect(`/prijava?nastavi=${encodeURIComponent(`/nalog/zahtjevi-ponude?djelatnost=${id}`)}`);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Zahtjevi za ponudu")}
        backHref={businessScreenBack(session.user.role, id)}
        backLabel={t("Djelatnost")}
      />
      <OfferRequests key={session.user.id} actor={session.user.id} businessId={id} />
    </main>
  );
}
