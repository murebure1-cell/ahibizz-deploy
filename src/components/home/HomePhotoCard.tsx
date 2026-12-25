import Image from "next/image";
import Link from "next/link";
import { bosnian, type Translate } from "../../lib/i18n/translate";
import {
  type PublicBusinessView,
  safeBusinessImage,
  sizedBusinessImage,
} from "../../lib/public-business";
import { BusinessRating } from "../directory/BusinessRating";
import { CategoryMark } from "../directory/CategoryMark";
import { FavoriteButton } from "../favorites/FavoriteButton";
import { VerificationBadge } from "../VerificationBadge";
import { HomeDistance } from "./HomeDistance";
import { HomeOpenPill } from "./HomeOpenPill";
import styles from "./home-cards.module.css";

/**
 * The home's card of a business, as the Play app's HomeCard: the photo with the open status, the
 * heart and the distance over it, the name with the verification mark, kind · place, the rating
 * and "Sponzorisano". The name is the one link and covers the card; the heart sits above it.
 */
export function HomePhotoCard({
  business,
  preview = false,
  example = false,
  t = bosnian,
}: {
  business: PublicBusinessView;
  preview?: boolean;
  /** The sample business says so. */
  example?: boolean;
  t?: Translate;
}) {
  const image =
    safeBusinessImage(business.image, preview) ?? safeBusinessImage(business.logo, preview);
  const kind = business.subcategoryName || business.categoryName;
  const facts = [
    example ? t("Primjer") : null,
    kind ? t(kind) : null,
    business.city?.trim() || null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <article className={styles.photoCard} data-design="home-photo-card">
      <span className={styles.photoMedia}>
        {image ? (
          <Image src={sizedBusinessImage(image.src, 480)} alt="" fill sizes="262px" unoptimized />
        ) : (
          <CategoryMark name={business.categoryName} className={styles.photoEmpty} />
        )}
        <span className={styles.photoOpen}>
          <HomeOpenPill details={business.details} tone="photo" />
        </span>
        {!preview && (
          <HomeDistance
            latitude={business.latitude}
            longitude={business.longitude}
            chip={styles.photoDistance}
          />
        )}
      </span>
      {!preview && (
        <span className={styles.photoFavorite}>
          <FavoriteButton businessId={business.id} title={business.title} compact />
        </span>
      )}
      <span className={styles.photoBody}>
        <span className={styles.name}>
          <Link
            href={`/djelatnosti/${business.id}`}
            data-sponsored={business.sponsored || undefined}
            className={styles.stretched}
            aria-label={t("Otvori {title}", { title: business.title })}
          >
            <span dir="auto">{business.title}</span>
          </Link>
          {business.verified && <VerificationBadge kind="business" />}
        </span>
        {facts && <span className={styles.facts}>{facts}</span>}
        <span className={styles.status}>
          <span className={styles.rating}>
            <BusinessRating summary={business.reviews} inline />
          </span>
          {/* A paid place always says so (Sponzorisano rule, 2026-12-07). */}
          {business.sponsored && <span className={styles.sponsored}>{t("Sponzorisano")}</span>}
        </span>
      </span>
    </article>
  );
}
