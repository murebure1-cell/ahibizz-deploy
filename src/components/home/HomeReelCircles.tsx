import Link from "next/link";
import { businessMediaUrl } from "../../lib/business-media";
import { reelCardPath } from "../../lib/reel-navigation";
import { compactCount } from "../../lib/reels";
import { getDatabase } from "../../server/db";
import { getLocale, getTranslator } from "../../server/i18n";
import { listPublicReels } from "../../server/reels/service";
import { currentReelViewer } from "../../server/reels/viewer";
import { shareReads } from "../../server/shared-read";
import { BusinessLogo } from "../directory/BusinessLogo";
import { Icon } from "../Icon";
import home from "./home.module.css";
import styles from "./home-rows.module.css";

/** Reels on the phone home: each recent one as its business's round logo in a ring; the last opens all. */
export async function HomeReelCircles() {
  const reels = await listPublicReels(
    null,
    10,
    0,
    await currentReelViewer(),
    shareReads(getDatabase()),
  ).catch(() => []);
  if (!reels.length) return null;
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  return (
    <section className={styles.reels} aria-labelledby="home-reels-heading">
      <h2 id="home-reels-heading" className={home.srOnly}>
        Reels
      </h2>
      <ul className={styles.circles}>
        {reels.map((reel) => (
          <li key={reel.id}>
            <Link
              href={reelCardPath(reel.id, null, "pocetna")}
              prefetch={false}
              className={styles.circle}
              aria-label={`${reel.businessTitle}: ${reel.title} · ${t("Pregledi: {views}", {
                views: compactCount(locale, reel.views),
              })}`}
            >
              <span className={styles.ring} aria-hidden="true">
                <BusinessLogo
                  src={
                    reel.businessLogo
                      ? businessMediaUrl(reel.businessId, reel.businessLogo)
                      : undefined
                  }
                  alt=""
                  sizes="58px"
                />
              </span>
              <span className={styles.circleName} dir="auto" aria-hidden="true">
                {reel.businessTitle}
              </span>
            </Link>
          </li>
        ))}
        <li>
          <Link href="/reels" prefetch={false} className={styles.circle}>
            <span className={styles.ring} data-all="" aria-hidden="true">
              <Icon name="play" />
            </span>
            <span className={styles.circleName}>{t("Sve objave")}</span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
