import Link from "next/link";
import { businessMediaUrl } from "../../lib/business-media";
import { translator } from "../../lib/i18n/translate-catalog";
import { reelCardPath } from "../../lib/reel-navigation";
import { compactCount, type PublicReel, reelDuration, reelMedia } from "../../lib/reels";
import { getLocale } from "../../server/i18n";
import { BusinessLogo } from "../directory/BusinessLogo";
import { Icon } from "../Icon";
import styles from "./reels.module.css";

export async function ReelCards({
  reels,
  businessScope = null,
  page = 1,
}: {
  reels: PublicReel[];
  businessScope?: string | null;
  page?: number;
}) {
  const locale = await getLocale();
  const t = translator(locale);
  return (
    <ul className={styles.cards}>
      {reels.map((reel) => {
        const views = compactCount(locale, reel.views);
        return (
          <li key={reel.id}>
            <Link
              href={reelCardPath(reel.id, businessScope, undefined, page)}
              className={styles.reelCard}
              prefetch={false}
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
                <span className={styles.businessName} dir="auto">
                  {reel.businessTitle}
                </span>
              </span>
              <span className={styles.cardText}>
                <strong dir="auto">{reel.title}</strong>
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
