import Link from "next/link";
import { EmptyState } from "../../../components/EmptyState";
import { Icon } from "../../../components/Icon";
import { ReelCards } from "../../../components/reels/ReelShelf";
import styles from "../../../components/reels/reels.module.css";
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
    <main id="glavni-sadrzaj" className={styles.feed}>
      {/* As drawn (prototype v5, Reels): back, the title big, the 24-hour rule under it. */}
      <header className={styles.feedHead}>
        <Link
          href={businessId ? `/djelatnosti/${businessId}` : homePath}
          className="ui-round"
          data-look="soft"
          aria-label={businessId ? t("Na djelatnost") : t("Početna")}
        >
          <Icon name="chevron" data-back="" />
        </Link>
        <h1 dir="auto">{businessTitle ? `Reels · ${businessTitle}` : t("Reels djelatnosti")}</h1>
        {results?.length ? <p>{t("Svaki Reel je vidljiv najviše 24 sata od objave.")}</p> : null}
      </header>
      {results?.length ? (
        <ReelCards reels={results.slice(0, pageSize)} businessScope={businessId} page={page} />
      ) : (
        // Empty as drawn (v5): an icon in a soft circle, one line and the one way on.
        <EmptyState
          icon="play"
          title={
            results
              ? t("Na ovoj stranici još nema reelova.")
              : t("Reels trenutno nisu dostupni. Pokušaj ponovo kasnije.")
          }
          text={t("Svaki Reel je vidljiv najviše 24 sata od objave.")}
          action={results ? { href: "/nalog/reels", label: t("Objavi Reel") } : undefined}
        />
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
        <Link href="/nalog/reels" className={`ui-pill ${styles.feedPost}`}>
          <Icon name="plus" aria-hidden="true" />
          {t("Objavi Reel")}
        </Link>
      ) : null}
    </main>
  );
}
