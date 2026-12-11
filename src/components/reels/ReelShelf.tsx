import Link from "next/link";
import { businessMediaUrl } from "../../lib/business-media";
import { homeLine, reelAge } from "../../lib/home-web";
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
        const age = reelAge(reel.publishedAt, new Date());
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
              data-look={shelf ? undefined : "tile"}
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
              {shelf ? (
                <>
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
                  </span>
                  <span className={styles.cardText}>
                    {/* On the narrow shelf tile the business says whose reel it is. */}
                    <strong dir="auto">{reel.businessTitle}</strong>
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
                </>
              ) : (
                <>
                  {/* As drawn (prototype v5, Reels): the business's ring at the top, its name and
                      the Reel with its age at the foot of the tile. */}
                  <span className={styles.tileRing} aria-hidden="true">
                    <span className={styles.tileFace}>
                      <BusinessLogo
                        src={
                          reel.businessLogo
                            ? businessMediaUrl(reel.businessId, reel.businessLogo)
                            : undefined
                        }
                        alt=""
                        sizes="34px"
                      />
                    </span>
                  </span>
                  <span className={styles.viewsChip} data-place="corner">
                    <Icon name="eye" />
                    <span className={styles.srOnly}>{t("Pregledi:")} </span>
                    <bdi>{views}</bdi>
                  </span>
                  <span className={styles.tileFoot}>
                    <strong dir="auto">{reel.businessTitle}</strong>
                    <small>
                      <span dir="auto">{reel.title}</span>
                      {age && ` · ${homeLine([age], t)}`}
                      {` · ${reelDuration(reel.durationMs)}`}
                    </small>
                  </span>
                </>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * "Reels danas" on Istraži (prototype v5, .storyji): one ring for each business with live Reels,
 * newest first, its logo inside and its name under it; a tap opens the business's story and
 * closing it comes back here. Without live Reels the row is left out.
 */
export async function RecentReels() {
  const reels = await listPublicReels(null, 24, 0, await currentReelViewer()).catch(() => []);
  const businesses = [...new Map(reels.map((reel) => [reel.businessId, reel])).values()].slice(
    0,
    12,
  );
  if (!businesses.length) return null;
  const t = await getTranslator();
  return (
    <section className={styles.today} aria-labelledby="reels-today-heading">
      <h2 id="reels-today-heading">{t("Reels danas")}</h2>
      <ul className={styles.circles}>
        {businesses.map((reel) => (
          <li key={reel.businessId}>
            <Link
              href={`/story/${reel.businessId}?iz=pocetna`}
              className={styles.circle}
              prefetch={false}
              aria-label={t("Reels: {name}", { name: reel.businessTitle })}
            >
              <span className={styles.ring}>
                <span className={styles.ringFace}>
                  <BusinessLogo
                    src={
                      reel.businessLogo
                        ? businessMediaUrl(reel.businessId, reel.businessLogo)
                        : undefined
                    }
                    alt=""
                    sizes="60px"
                  />
                </span>
              </span>
              <span className={styles.circleName} dir="auto">
                {reel.businessTitle}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
