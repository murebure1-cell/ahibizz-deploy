import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MenuEditor } from "../../../../components/menu-offer/MenuEditor";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { businessScreenBack } from "../../../../lib/admin-navigation";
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
  let data: Awaited<ReturnType<typeof readOwnMenu>> | null = null;
  let accountId = "";
  let role: string | undefined;
  if (auth && pool) {
    const request = await headers();
    try {
      data = await readOwnMenu(auth, pool, request, id);
      const user = (await auth.api.getSession({ headers: request }))?.user;
      accountId = user?.id ?? "";
      role = user?.role;
    } catch (error) {
      if (error instanceof AccountAccessError && error.status === 401)
        redirect(`/prijava?nastavi=${encodeURIComponent(`/nalog/jelovnik?djelatnost=${id}`)}`);
      if (error instanceof AccountAccessError && error.status === 404)
        redirect(businessScreenBack(undefined, id));
    }
  }
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Jelovnik i meso")}
        backHref={businessScreenBack(role, id)}
        backLabel={t(role === "owner" ? "Djelatnost" : "Moje djelatnosti")}
      />
      {data && accountId ? (
        <MenuEditor accountId={accountId} businessId={id} initial={data.menu} />
      ) : (
        <p style={{ padding: "16px 20px" }}>{t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}</p>
      )}
    </main>
  );
}
