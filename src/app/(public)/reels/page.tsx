import Link from "next/link";
import { EmptyState } from "../../../components/EmptyState";
import { Icon } from "../../../components/Icon";
import { ReelCards } from "../../../components/reels/ReelShelf";
import styles from "../../../components/reels/reels.module.css";
import { rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { businessUuid } from "../../../lib/business-today";
import { homePath } from "../../../lib/front-page";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";
import { listPublicReels } from "../../../server/reels/service";
import { currentReelViewer } from "../../../server/reels/viewer";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Reels djelatnosti");
type Query = { djelatnost?: string | string[]; stranica?: string | string[] };
const pageSize = 24;

export default async function ReelsPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requireOpen();
  const t = await getTranslator();
  const query = await searchParams;
  const businessId = businessUuid(query.djelatnost) ? query.djelatnost.toLowerCase() : null;
  const page =
    typeof query.stranica === "string" && /^[1-9]\d{0,2}$/.test(query.stranica)
      ? Number(query.stranica)
      : 1;
  const results = await listPublicReels(
    businessId,
    pageSize + 1,
    (page - 1) * pageSize,
    await currentReelViewer(),
  ).catch(() => null);
  const businessTitle = businessId && results?.[0]?.businessTitle;
  const href = (n: number) =>
    `/reels?stranica=${n}${businessId ? `&djelatnost=${businessId}` : ""}`;
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <ScreenBar
        title={businessTitle ? `Reels · ${businessTitle}` : t("Reels djelatnosti")}
        backHref={businessId ? `/djelatnosti/${businessId}` : homePath}
        backLabel={businessId ? businessTitle || t("Na djelatnost") : t("Početna")}
      >
        <Link
          href="/nalog/reels"
          className={rowStyles.barAction}
          aria-label={t("Objavi Reel")}
          title={t("Objavi Reel")}
          prefetch={false}
        >
          <Icon name="plus" />
        </Link>
      </ScreenBar>
      {results?.length ? (
        <ReelCards reels={results.slice(0, pageSize)} businessScope={businessId} page={page} />
      ) : results ? (
        <EmptyState
          icon="play"
          title={t("Još ništa ovdje")}
          text={t("Trenutno nema reelsa. Reel traje 24 sata.")}
          action={{ href: "/pretraga", label: t("Pronađi djelatnost") }}
        />
      ) : (
        <p className={styles.empty}>{t("Reels trenutno nisu dostupni. Pokušaj ponovo kasnije.")}</p>
      )}
      {(page > 1 || (results && results.length > pageSize && page < 999)) && (
        <nav className={styles.pagination} aria-label={t("Stranice reelova")}>
          {page > 1 && <Link href={href(page - 1)}>{t("Prethodna")}</Link>}
          {results && results.length > pageSize && page < 999 && (
            <Link href={href(page + 1)}>{t("Sljedeća")}</Link>
          )}
        </nav>
      )}
      {results?.length ? (
        <p className={styles.caption}>{t("Svaki Reel je vidljiv najviše 24 sata od objave.")}</p>
      ) : null}
    </main>
  );
}
