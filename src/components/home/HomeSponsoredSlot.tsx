import Image from "next/image";
import Link from "next/link";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import type { PublicBusinessView } from "../../lib/public-business";
import { advertisingPath } from "../../lib/sponsored";
import { readHomeBanner } from "../../server/home-banner";
import { getTranslator } from "../../server/i18n";
import { readSponsoredBanners } from "../../server/promotions/home-banner";
import { currentReelViewer } from "../../server/reels/viewer";
import { HomeBusinessSlide } from "./HomeBusinessSlide";
import { HomeSlides } from "./HomeSlides";
import { HomeSponsoredBanner } from "./HomeSponsoredBanner";
import styles from "./home-slides.module.css";

/**
 * The sliding banner under the home's search, in the Play app's order: the banners bought with Ahi
 * credits for the city (without one, the administration's own), the businesses the administration
 * chose for "Istaknuto", then AhiBizz's own "Istakni se". The Play edition sells nothing, so its
 * last slide is left out. Wrap it in its own Suspense.
 */
export async function HomeSponsoredSlot({
  city,
  featured,
}: {
  city: Promise<string>;
  featured: Promise<PublicBusinessView[]>;
}) {
  const [viewer, place, chosen, t] = await Promise.all([
    currentReelViewer(),
    city,
    featured,
    getTranslator(),
  ]);
  const paid = await readSponsoredBanners(place, viewer);
  const own = paid.length ? null : await readHomeBanner(viewer);
  const banners = own ? [own] : paid;
  if (!banners.length && !chosen.length && IS_PLAY_EDITION) return null;
  return (
    <section className={styles.banner} aria-label={t("Istaknuto")} data-design="home-sponsored">
      <HomeSlides>
        {banners.map((banner) => (
          <HomeSponsoredBanner key={banner.id} banner={banner} t={t} />
        ))}
        {chosen.map((business) => (
          <HomeBusinessSlide key={business.id} business={business} tag={t("Istaknuto")} t={t} />
        ))}
        {!IS_PLAY_EDITION && (
          <Link
            key="istakni-se"
            className={`${styles.slide} ${styles.promo}`}
            href={advertisingPath}
            prefetch={false}
          >
            <Image src="/images/pocetna/istakni-se.webp" alt="" fill unoptimized />
            <span className={styles.promoWords}>
              <strong>{t("Istakni se među ostalima.")}</strong>
              <span>{t("Budi prvi koga vide u tvom gradu.")}</span>
              <span className={styles.cta}>{t("Izaberi mjesto")}</span>
            </span>
          </Link>
        )}
      </HomeSlides>
    </section>
  );
}
