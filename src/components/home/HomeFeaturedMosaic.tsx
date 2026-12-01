import Image from "next/image";
import Link from "next/link";
import type { Translate } from "../../lib/i18n/translate";
import { type PublicBusinessView, safeBusinessImage } from "../../lib/public-business";
import { AhiMark } from "../AhiMark";
import { BusinessRating } from "../directory/BusinessRating";
import { VerificationBadge } from "../VerificationBadge";
import { HomeDistance } from "./HomeDistance";
import { HomeOpenPill } from "./HomeOpenPill";
import styles from "./home-web.module.css";

/** The kind of business as the card names it: the subcategory, else the category. */
export function businessKind(business: PublicBusinessView, t: Translate): string | null {
  const kind = business.subcategoryName || business.categoryName;
  return kind ? t(kind) : null;
}

/**
 * One photo card of the wide home: the business's cover (or logo) under a dark scrim with its
 * name, kind, place and rating. The whole card is one link to the profile.
 */
export function HomeFeaturedPhoto({
  business,
  size,
  chip,
  t,
  className,
}: {
  business: PublicBusinessView;
  size: "large" | "small";
  /** A label in the corner, such as "Istaknuto". */
  chip?: string;
  t: Translate;
  className?: string;
}) {
  const image = safeBusinessImage(business.image) ?? safeBusinessImage(business.logo);
  const kind = businessKind(business, t);
  const city = business.city?.trim() || null;
  return (
    <Link
      href={`/djelatnosti/${business.id}`}
      className={`${styles.photoCard} ${className ?? ""}`}
      data-size={size}
    >
      {image ? (
        <Image
          className={styles.photo}
          src={image.src}
          alt=""
          fill
          sizes={
            size === "large" ? "(min-width: 1000px) 50vw, 1px" : "(min-width: 1000px) 25vw, 1px"
          }
          unoptimized
        />
      ) : (
        <span className={styles.photoBlank} aria-hidden="true">
          <AhiMark size={size === "large" ? 72 : 48} />
        </span>
      )}
      <span className={styles.scrim} aria-hidden="true" />
      {chip && <span className={styles.chip}>{chip}</span>}
      <span className={styles.photoBody}>
        <span className={styles.photoName}>
          <span dir="auto">{business.title}</span>
          {business.verified && <VerificationBadge kind="business" />}
        </span>
        <span className={styles.meta}>
          {kind && <span>{kind}</span>}
          {city && <span dir="auto">{city}</span>}
          {size === "large" && business.latitude !== null && business.longitude !== null && (
            <HomeDistance latitude={business.latitude} longitude={business.longitude} />
          )}
        </span>
        <span className={styles.photoFacts}>
          <BusinessRating summary={business.reviews} inline />
          {size === "large" && <HomeOpenPill details={business.details} tone="photo" />}
        </span>
      </span>
    </Link>
  );
}

/**
 * "Istaknute djelatnosti" on the wide home: one large card over two columns and two small ones
 * stacked beside it; with two businesses the second stands tall, with one it takes the row.
 */
export function HomeFeaturedMosaic({
  businesses,
  t,
}: {
  businesses: readonly PublicBusinessView[];
  t: Translate;
}) {
  const shown = businesses.slice(0, 3);
  const [first, ...rest] = shown;
  if (!first) return null;
  return (
    <div className={styles.mosaic} data-count={shown.length}>
      <HomeFeaturedPhoto business={first} size="large" chip={t("Istaknuto")} t={t} />
      {rest.map((business) => (
        <HomeFeaturedPhoto key={business.id} business={business} size="small" t={t} />
      ))}
    </div>
  );
}
