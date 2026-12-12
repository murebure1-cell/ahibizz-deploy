import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SubScreen } from "../../../../components/account/SubScreen";
import screen from "../../../../components/account/screen.module.css";
import { MembershipTitle } from "../../../../components/membership/MembershipTitle";
import { ReelManager } from "../../../../components/reels/ReelManager";
import styles from "../../../../components/reels/reels.module.css";
import { businessUuid } from "../../../../lib/business-today";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { manageReels } from "../../../../server/reels/service";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Moji reels");
type Query = { djelatnost?: string | string[]; stranica?: string | string[] };

export default async function ManageReelsPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requireOpen();
  const t = await getTranslator();
  const query = await searchParams;
  const selected = businessUuid(query.djelatnost) ? query.djelatnost.toLowerCase() : undefined;
  const page =
    typeof query.stranica === "string" && /^[1-9]\d{0,2}$/.test(query.stranica)
      ? Number(query.stranica)
      : 1;
  const list = await manageReels(await headers(), false, (page - 1) * 30).catch(
    (error: unknown) => {
      if (error instanceof AccountAccessError && [401, 403].includes(error.status)) {
        const here = selected ? `/nalog/reels?djelatnost=${selected}` : "/nalog/reels";
        redirect(`/prijava?nastavi=${encodeURIComponent(here)}`);
      }
      return null;
    },
  );
  const href = (n: number) =>
    `/nalog/reels?stranica=${n}${selected ? `&djelatnost=${selected}` : ""}`;
  return (
    <main id="glavni-sadrzaj" className={screen.screen}>
      {/* The fifth version's frame (prototype "reels"): the way back, the large title and the
          membership under it; the list itself is the reels' own. */}
      <SubScreen
        title={t("Moji reels")}
        intro={list?.allowance ? <MembershipTitle pack={list.allowance.package} /> : undefined}
        backHref="/nalog"
        hidesTabBar={false}
      >
        {list ? (
          <ReelManager
            key={list.accountId}
            accountId={list.accountId}
            businesses={list.businesses}
            businessId={selected}
            reels={list.reels}
            admin={false}
            allowance={list.allowance}
          />
        ) : (
          <p className={styles.empty}>{t("Moji reels trenutno nisu dostupni.")}</p>
        )}
        {(page > 1 || (list?.hasMore && page < 999)) && (
          <nav className={styles.pagination} aria-label={t("Stranice mojih reelova")}>
            {page > 1 && <Link href={href(page - 1)}>{t("Prethodna")}</Link>}
            {list?.hasMore && page < 999 && <Link href={href(page + 1)}>{t("Sljedeća")}</Link>}
          </nav>
        )}
      </SubScreen>
    </main>
  );
}
