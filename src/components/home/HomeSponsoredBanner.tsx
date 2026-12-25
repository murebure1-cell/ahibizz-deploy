import Image from "next/image";
import Link from "next/link";
import { type HomeBannerView, homeBannerDefaultCta } from "../../lib/home-banner";
import { bosnian, type Translate } from "../../lib/i18n/translate";
import styles from "./home-slides.module.css";

/**
 * One sponsored slide of the home, as in the Play app: the photograph, "Sponzorisano", the
 * business, the title and a pill. The banner's own words are shown as they were written.
 */
export function HomeSponsoredBanner({
  banner,
  t = bosnian,
}: {
  banner: HomeBannerView;
  t?: Translate;
}) {
  const who = [banner.businessName, banner.businessCity].filter(Boolean).join(" · ");
  const content = (
    <>
      {banner.image && (
        <Image src={banner.image.src} alt="" fill sizes="calc(100vw - 40px)" unoptimized />
      )}
      <span className={styles.tag}>{t("Sponzorisano")}</span>
      <span className={styles.words}>
        <span className={styles.text}>
          {who && (
            <span className={styles.who} dir="auto">
              {who}
            </span>
          )}
          <span className={styles.title} dir="auto">
            {banner.title}
          </span>
          {banner.subtitle && (
            <span className={styles.line} dir="auto">
              {banner.subtitle}
            </span>
          )}
        </span>
        <span className={styles.pill} dir="auto">
          {banner.ctaLabel === homeBannerDefaultCta ? t("Pošalji upit") : banner.ctaLabel}
        </span>
      </span>
    </>
  );
  return banner.external ? (
    <a
      className={styles.slide}
      data-sponsored=""
      href={banner.href}
      target="_blank"
      rel="noopener noreferrer sponsored"
    >
      {content}
    </a>
  ) : (
    <Link className={styles.slide} data-sponsored="" href={banner.href} prefetch={false}>
      {content}
    </Link>
  );
}
