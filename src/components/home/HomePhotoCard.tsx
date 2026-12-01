import Image from "next/image";
import Link from "next/link";
import { type Translate, translator } from "../../lib/i18n/translate";
import { type PublicBusinessView, safeBusinessImage } from "../../lib/public-business";
import { AhiMark } from "../AhiMark";
import { BusinessRating } from "../directory/BusinessRating";
import { FavoriteButton } from "../favorites/FavoriteButton";
import { VerificationBadge } from "../VerificationBadge";
import { HomeDistance } from "./HomeDistance";
import { HomeOpenPill } from "./HomeOpenPill";
import styles from "./home-cards.module.css";

/**
 * The web home's photo card, for rows where the photo is the decision (Restorani, Zdravlje i
 * ljepota, Sve za dom): a 200px photo, the name with the verification mark, kind · place ·
 * distance, the rating with its count and the open status. The name is the one link and covers
 * the card; the heart is the existing "Sačuvaj profil" control and sits above it.
 */
export function HomePhotoCard({
  business,
  preview = false,
  t = translator("bs"),
}: {
  business: PublicBusinessView;
  preview?: boolean;
  t?: Translate;
}) {
  const image =
    safeBusinessImage(business.image, preview) ?? safeBusinessImage(business.logo, preview);
  const kind = business.subcategoryName || business.categoryName;
  const facts = [kind ? t(kind) : null, business.city?.trim() || null].filter(Boolean).join(" · ");
  return (
    <article className={styles.photoCard} data-design="home-photo-card">
      <span className={styles.photoMedia}>
        {image ? (
          <Image src={image.src} alt="" fill sizes="(min-width: 1000px) 25vw, 1px" unoptimized />
        ) : (
          <AhiMark size={52} />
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
            className={styles.stretched}
            aria-label={t("Otvori {title}", { title: business.title })}
          >
            <span dir="auto">{business.title}</span>
          </Link>
          {business.verified && <VerificationBadge kind="business" />}
        </span>
        {(facts || !preview) && (
          <span className={styles.facts}>
            {facts}
            {!preview && (
              <HomeDistance
                latitude={business.latitude}
                longitude={business.longitude}
                prefix={facts ? " · " : ""}
              />
            )}
          </span>
        )}
        <span className={styles.status}>
          <span className={styles.rating}>
            <BusinessRating summary={business.reviews} inline />
          </span>
          <HomeOpenPill details={business.details} />
        </span>
      </span>
    </article>
  );
}
