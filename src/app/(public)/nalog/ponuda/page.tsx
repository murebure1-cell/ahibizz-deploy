import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { OfferEditor } from "../../../../components/offers/OfferEditor";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Uredi ponudu");

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

/** "Uredi ponudu" (?djelatnost=<id>&vrsta=vozila|smjestaj[&stavka=<id>]): one vehicle or room. */
export default async function OfferEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ djelatnost?: string; vrsta?: string; stavka?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const query = await searchParams;
  const id = query.djelatnost ?? "";
  if (!uuid.test(id)) redirect("/nalog?odjeljak=djelatnosti");
  const stays = query.vrsta === "smjestaj";
  const item = query.stavka && uuid.test(query.stavka) ? query.stavka : undefined;
  const self = `/nalog/ponuda?djelatnost=${id}&vrsta=${stays ? "smjestaj" : "vozila"}`;
  const auth = getAuthService();
  const session = auth
    ? await auth.api.getSession({ headers: await headers() }).catch(() => null)
    : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent(self)}`);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("U ponudi")}
        backHref={`/nalog/zahtjevi-ponude?djelatnost=${id}`}
        backLabel={t("Djelatnost")}
      />
      <OfferEditor
        key={`${session.user.id}:${item ?? "novo"}`}
        actor={session.user.id}
        businessId={id}
        kind={stays ? "stay" : "rental"}
        item={item}
      />
    </main>
  );
}
