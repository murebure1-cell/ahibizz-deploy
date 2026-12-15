import Link from "next/link";
import { businessMediaUrl } from "../../lib/business-media";
import { businessInitials } from "../../lib/home-cards";
import { reelCardPath } from "../../lib/reel-navigation";
import { compactCount } from "../../lib/reels";
import { getLocale, getTranslator } from "../../server/i18n";
import { listPublicReels } from "../../server/reels/service";
import { currentReelViewer } from "../../server/reels/viewer";
import { BusinessLogo } from "../directory/BusinessLogo";
import styles from "./home-rows.module.css";

/** "Reels" on the phone home, as drawn: each recent reel as its business's round logo in a ring. */
export async function HomeReelCircles() {
  const reels = await listPublicReels(null, 10, 0, await currentReelViewer()).catch(() => []);
  if (!reels.length) return null;
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  return (
    <section className={styles.group} aria-labelledby="home-reels-heading">
      <div className={styles.groupHead}>
        <h2 id="home-reels-heading" className={styles.groupTitle}>
          Reels
        </h2>
        <Link href="/reels" prefetch={false} className={styles.groupLink}>
          {t("Sve objave")}
        </Link>
      </div>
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
                  monogram={businessInitials(reel.businessTitle)}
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
      </ul>
    </section>
  );
}
