import Image from "next/image";
import Link from "next/link";
import { type HomeBannerView, homeBannerDefaultCta } from "../../lib/home-banner";
import { bosnian, type Translate } from "../../lib/i18n/translate";
import styles from "./home-sponsored.module.css";

/**
 * The home's one sponsored banner, as drawn ("Sponzorisano · Selidbe Brzi Kombi"): a photo with
 * a dark scrim, the label, the business and its place, the title and one button. The
 * administration alone sets it; it is never charged and names no price. Nothing when there is
 * no banner. The banner's own words are the administration's and are shown as written.
 * From 1000px it is the web card of the canvas: text on the card's own surface, the photo on
 * the inline-end 58% fading into it.
 */
export function HomeSponsoredBanner({
  banner,
  t = bosnian,
}: {
  banner: HomeBannerView | null;
  t?: Translate;
}) {
  if (!banner) return null;
  const place = [banner.businessName, banner.businessCity].filter(Boolean).join(" · ");
  const cta = banner.ctaLabel === homeBannerDefaultCta ? t("Pošalji upit") : banner.ctaLabel;
  const content = (
    <>
      {banner.image ? (
        <span className={styles.media}>
          <Image
            className={styles.photo}
            src={banner.image.src}
            alt=""
            fill
            sizes="(min-width: 1000px) 60vw, calc(100vw - 32px)"
            unoptimized
          />
        </span>
      ) : null}
      <span className={styles.scrim} aria-hidden="true" />
      <span className={styles.label}>{t("Sponzorisano")}</span>
      <span className={styles.text}>
        {place && (
          <span className={styles.place} dir="auto">
            {place}
          </span>
        )}
        <span className={styles.title} dir="auto">
          {banner.title}
        </span>
        {banner.subtitle && (
          <span className={styles.subtitle} dir="auto">
            {banner.subtitle}
          </span>
        )}
      </span>
      <span className={styles.cta} dir="auto">
        {cta}
      </span>
    </>
  );
  return (
    <section
      className={styles.banner}
      aria-label={t("Sponzorisano")}
      data-design="home-sponsored"
      data-sponsored=""
    >
      {banner.external ? (
        <a
          className={styles.link}
          href={banner.href}
          target="_blank"
          rel="noopener noreferrer sponsored"
        >
          {content}
        </a>
      ) : (
        <Link className={styles.link} href={banner.href} prefetch={false}>
          {content}
        </Link>
      )}
    </section>
  );
}
