import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SubScreen } from "../../../../components/account/SubScreen";
import screen from "../../../../components/account/screen.module.css";
import { MenuEditor } from "../../../../components/menu-offer/MenuEditor";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
import { readOwnMenu } from "../../../../server/business-menu";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Jelovnik i meso");

/** The owner's menu and meat origin for one business (?djelatnost=<id>). */
export default async function MenuPage({
  searchParams,
}: {
  searchParams: Promise<{ djelatnost?: string }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const id = (await searchParams).djelatnost ?? "";
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  const back = "/nalog?odjeljak=djelatnosti";
  let data: Awaited<ReturnType<typeof readOwnMenu>> | null = null;
  let accountId = "";
  if (auth && pool) {
    const request = await headers();
    try {
      data = await readOwnMenu(auth, pool, request, id);
      accountId = (await auth.api.getSession({ headers: request }))?.user?.id ?? "";
    } catch (error) {
      if (error instanceof AccountAccessError && error.status === 401)
        redirect(`/prijava?nastavi=${encodeURIComponent(`/nalog/jelovnik?djelatnost=${id}`)}`);
      if (error instanceof AccountAccessError && error.status === 404) redirect(back);
    }
  }
  return (
    <main id="glavni-sadrzaj" className={screen.screen}>
      <SubScreen
        title={t("Jelovnik")}
        small={t("Jelovnik i meso")}
        intro={t("Jela i cijene u KM. Prvih pet se vidi na stranici djelatnosti.")}
        backHref={back}
      >
        {data && accountId ? (
          <MenuEditor accountId={accountId} businessId={id} initial={data.menu} />
        ) : (
          <p className={screen.muted}>{t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}</p>
        )}
      </SubScreen>
    </main>
  );
}
