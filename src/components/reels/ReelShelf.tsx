import Link from "next/link";
import { businessMediaUrl } from "../../lib/business-media";
import { translator } from "../../lib/i18n/translate-catalog";
import { reelCardPath } from "../../lib/reel-navigation";
import { compactCount, type PublicReel, reelDuration, reelMedia } from "../../lib/reels";
import { getLocale, getTranslator } from "../../server/i18n";
import { listPublicReels } from "../../server/reels/service";
import { currentReelViewer } from "../../server/reels/viewer";
import { BusinessLogo } from "../directory/BusinessLogo";
import { Icon } from "../Icon";
import styles from "./reels.module.css";

export async function ReelCards({
  reels,
  shelf = false,
  businessScope = null,
  page = 1,
}: {
  reels: PublicReel[];
  shelf?: boolean;
  businessScope?: string | null;
  page?: number;
}) {
  const locale = await getLocale();
  const t = translator(locale);
  return (
    <ul className={shelf ? styles.shelfCards : styles.cards}>
      {reels.map((reel) => {
        const views = compactCount(locale, reel.views);
        return (
          <li key={reel.id}>
            <Link
              href={reelCardPath(
                reel.id,
                businessScope,
                shelf ? (businessScope ? "profil" : "pocetna") : undefined,
                page,
              )}
              className={styles.reelCard}
              prefetch={false}
              aria-label={
                shelf
                  ? `${reel.businessTitle}: ${reel.title} · ${t("Pregledi: {views}", { views })}`
                  : undefined
              }
            >
              {reel.hasPoster && (
                // biome-ignore lint/performance/noImgElement: Already normalized and served with live publication checks.
                <img
                  className={styles.poster}
                  src={reelMedia(reel.id, "poster")}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              )}
              <span className={styles.reelBusiness}>
                <span className={styles.reelAvatar} aria-hidden="true">
                  <BusinessLogo
                    src={
                      reel.businessLogo
                        ? businessMediaUrl(reel.businessId, reel.businessLogo)
                        : undefined
                    }
                    alt=""
                    sizes="30px"
                  />
                </span>
                {!shelf && (
                  <span className={styles.businessName} dir="auto">
                    {reel.businessTitle}
                  </span>
                )}
              </span>
              <span className={styles.cardText}>
                {/* On the narrow shelf tile the business says whose reel it is; the full list
                  and the viewer show the reel's own title. */}
                <strong dir="auto">{shelf ? reel.businessTitle : reel.title}</strong>
                {/* Length and counted views share the bottom row, so the views never crowd out the
                    business name at the top; the views are a small frosted chip, for guests too. */}
                <span className={styles.cardMeta}>
                  <span className={styles.duration}>
                    <Icon name="play" />
                    {reelDuration(reel.durationMs)}
                  </span>
                  <span className={styles.viewsChip}>
                    <Icon name="eye" />
                    <span className={styles.srOnly}>{t("Pregledi:")} </span>
                    <bdi>{views}</bdi>
                  </span>
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

async function Shelf({ businessId }: { businessId: string | null }) {
  const reels = await listPublicReels(
    businessId,
    businessId ? 3 : 10,
    0,
    await currentReelViewer(),
  ).catch(() => []);
  if (!reels.length) return null;
  const t = await getTranslator();
  const listUrl = businessId ? `/reels?djelatnost=${businessId}` : "/reels";
  return (
    <section
      className={styles.shelf}
      aria-label={businessId ? t("Reels ove djelatnosti") : t("Reels djelatnosti")}
    >
      <header className={styles.sectionHeading}>
        <h2>{businessId ? "Reels" : t("Reels djelatnosti")}</h2>
        <Link href={listUrl} prefetch={false} aria-label={t("Sve Reels objave")}>
          {t("Sve objave")}
        </Link>
      </header>
      <ReelCards reels={reels} shelf businessScope={businessId} />
    </section>
  );
}

export function RecentReels() {
  return <Shelf businessId={null} />;
}
