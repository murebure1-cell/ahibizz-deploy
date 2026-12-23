import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AkcijaEditor } from "../../../../components/akcije/AkcijaEditor";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { businessScreenBack } from "../../../../lib/admin-navigation";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { createOfferService } from "../../../../server/offers/service";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Akcije");

/** Sarajevo's date as YYYY-MM-DD (a fixed numeric format, no language data needed). */
function sarajevoToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sarajevo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** The owner's offers of one business (?djelatnost=<id>) and a new one. */
export default async function OffersPage({
  searchParams,
}: {
  searchParams: Promise<{ djelatnost?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const id = (await searchParams).djelatnost ?? "";
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  let data: Awaited<ReturnType<ReturnType<typeof createOfferService>["own"]>> | null = null;
  let accountId = "";
  let role: string | undefined;
  if (auth && pool) {
    const request = await headers();
    try {
      data = await createOfferService(auth, pool).own(request, id);
      const user = (await auth.api.getSession({ headers: request }))?.user;
      accountId = user?.id ?? "";
      role = user?.role;
    } catch (error) {
      if (error instanceof AccountAccessError && error.status === 401)
        redirect(`/prijava?nastavi=${encodeURIComponent(`/nalog/akcije?djelatnost=${id}`)}`);
      if (error instanceof AccountAccessError && error.status === 404)
        redirect(businessScreenBack(undefined, id));
    }
  }
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Akcije")}
        backHref={businessScreenBack(role, id)}
        backLabel={t(role === "owner" ? "Djelatnost" : "Moje djelatnosti")}
      />
      {data && accountId ? (
        <AkcijaEditor
          accountId={accountId}
          businessId={data.business.id}
          businessTitle={data.business.title}
          published={data.business.published}
          offers={data.offers}
          limit={data.limit}
          today={sarajevoToday()}
        />
      ) : (
        <p style={{ padding: "16px 20px" }}>{t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}</p>
      )}
    </main>
  );
}
