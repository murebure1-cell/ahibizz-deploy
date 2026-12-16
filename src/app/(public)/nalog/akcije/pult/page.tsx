import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AkcijaCounter } from "../../../../../components/akcije/AkcijaCounter";
import { rowStyles, ScreenBar } from "../../../../../components/ui/Rows";
import { AccountAccessError } from "../../../../../server/auth/accounts";
import { readAuthConfiguration } from "../../../../../server/auth/config";
import { getAuthDatabasePool, getAuthService } from "../../../../../server/auth/service";
import { getTranslator, titled } from "../../../../../server/i18n";
import { createOfferService } from "../../../../../server/offers/service";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Kod na pultu");

/** Kod na pultu for one offer (?akcija=<id>): the screen the business puts by the till. */
export default async function OfferCounterPage({
  searchParams,
}: {
  searchParams: Promise<{ akcija?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const id = (await searchParams).akcija ?? "";
  const auth = getAuthService(),
    pool = getAuthDatabasePool(),
    origin = readAuthConfiguration()?.baseURL;
  let data: Awaited<ReturnType<ReturnType<typeof createOfferService>["counter"]>> | null = null;
  let accountId = "";
  if (auth && pool) {
    const request = await headers();
    try {
      data = await createOfferService(auth, pool).counter(request, id);
      accountId = (await auth.api.getSession({ headers: request }))?.user?.id ?? "";
    } catch (error) {
      if (error instanceof AccountAccessError && error.status === 401)
        redirect(`/prijava?nastavi=${encodeURIComponent(`/nalog/akcije/pult?akcija=${id}`)}`);
      if (error instanceof AccountAccessError && error.status === 404)
        redirect("/nalog?odjeljak=djelatnosti");
    }
  }
  const back = data
    ? `/nalog/akcije?djelatnost=${data.offer.businessId}`
    : "/nalog?odjeljak=djelatnosti";
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Kod na pultu")}
        backHref={back}
        backLabel={t("Akcije")}
        largeTitle={false}
      />
      {data && accountId && origin ? (
        <AkcijaCounter
          accountId={accountId}
          offerId={id}
          origin={new URL(origin).origin}
          initial={data}
        />
      ) : (
        <p style={{ padding: "16px 20px" }}>{t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}</p>
      )}
    </main>
  );
}
