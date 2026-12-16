import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AkcijaKasa } from "../../../../../components/akcije/AkcijaKasa";
import { rowStyles, ScreenBar } from "../../../../../components/ui/Rows";
import { AccountAccessError } from "../../../../../server/auth/accounts";
import { readAuthConfiguration } from "../../../../../server/auth/config";
import { getAuthDatabasePool, getAuthService } from "../../../../../server/auth/service";
import { getTranslator, titled } from "../../../../../server/i18n";
import { createOfferService } from "../../../../../server/offers/service";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Popust na kasi");

/** Popust na kasi for one business (?djelatnost=<id>): the screen the seller shows at the till. */
export default async function CounterDiscountPage({
  searchParams,
}: {
  searchParams: Promise<{ djelatnost?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const id = (await searchParams).djelatnost ?? "";
  const auth = getAuthService(),
    pool = getAuthDatabasePool(),
    origin = readAuthConfiguration()?.baseURL;
  const back = `/nalog/akcije?djelatnost=${id}`;
  let business: { id: string; title: string; published: boolean } | null = null;
  let accountId = "";
  if (auth && pool) {
    const request = await headers();
    try {
      business = (await createOfferService(auth, pool).own(request, id)).business;
      accountId = (await auth.api.getSession({ headers: request }))?.user?.id ?? "";
    } catch (error) {
      if (error instanceof AccountAccessError && error.status === 401)
        redirect(`/prijava?nastavi=${encodeURIComponent(`/nalog/akcije/kasa?djelatnost=${id}`)}`);
      if (error instanceof AccountAccessError && error.status === 404)
        redirect("/nalog?odjeljak=djelatnosti");
    }
  }
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Popust na kasi")}
        backHref={back}
        backLabel={t("Akcije")}
        largeTitle={false}
      />
      {business && accountId && origin ? (
        business.published ? (
          <AkcijaKasa
            accountId={accountId}
            businessId={business.id}
            businessTitle={business.title}
            origin={new URL(origin).origin}
          />
        ) : (
          <p style={{ padding: "16px 20px" }}>
            {t("Popust na kasi može dati samo objavljena djelatnost.")}
          </p>
        )
      ) : (
        <p style={{ padding: "16px 20px" }}>{t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}</p>
      )}
    </main>
  );
}
