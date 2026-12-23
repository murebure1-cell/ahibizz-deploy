"use client";

import Image from "next/image";
import Link from "next/link";
import { topRated, topRatedLook } from "../../lib/badges";
import { categoryIcon } from "../../lib/home";
import { messageLink } from "../../lib/messaging";
import {
  businessLocationLabel,
  type PublicBusinessView,
  publicBusinessPoint,
  safeBusinessImage,
  sizedBusinessImage,
} from "../../lib/public-business";
import { AhiMark } from "../AhiMark";
import { BadgeMedal } from "../badges/BadgeMedal";
import { FavoriteButton } from "../favorites/FavoriteButton";
import { HomeDistance } from "../home/HomeDistance";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { VerificationBadge } from "../VerificationBadge";
import { BusinessAmenities, BusinessOpenStatus } from "./BusinessDetails";
import { BusinessLink } from "./BusinessLink";
import { BusinessLogo } from "./BusinessLogo";
import { BusinessRating } from "./BusinessRating";
import styles from "./directory-card.module.css";
import { SisterLedPill } from "./SisterLedPill";

export function DirectoryResultCard({
  business,
  preview = false,
  searchSuffix = "",
  checkedAt,
  compact = false,
  example = false,
}: {
  business: PublicBusinessView;
  preview?: boolean;
  searchSuffix?: string;
  checkedAt?: string;
  compact?: boolean;
  example?: boolean;
}) {
  const { t, locale } = useI18n();
  const logo = safeBusinessImage(business.logo, preview);
  // The designer's preview has no network (its page policy): its sample cards never prefetch.
  const prefetch = preview ? false : undefined;
  const top = topRated(business.reviews);
  const cover = safeBusinessImage(business.image, preview);
  const image = cover && cover.src !== logo?.src ? cover : undefined;
  const profile = `/djelatnosti/${business.id}${searchSuffix}`;
  const hasLocation = Boolean(
    business.addressLine?.trim() || business.city?.trim() || business.countryCode?.trim(),
  );
  const hasMap = Boolean(publicBusinessPoint(business));
  const category = business.subcategoryName || business.categoryName;
  return (
    <article
      className={styles.card}
      data-design="directory-card"
      data-compact={compact || undefined}
      data-package={business.package}
      data-sponsored={business.sponsored || undefined}
    >
      <div className={styles.media}>
        <div className={styles.favorite}>
          <FavoriteButton businessId={business.id} title={business.title} compact />
        </div>
        <BusinessLink
          businessId={business.id}
          href={profile}
          prefetch={prefetch}
          className={styles.cover}
          data-photo={Boolean(image)}
          data-vt-source={business.id}
          aria-label={t("Otvori {title}", { title: business.title })}
        >
          {image ? (
            <Image
              src={sizedBusinessImage(image.src, 960)}
              data-design="directory-photo"
              alt={image.alt}
              fill
              sizes="(max-width: 650px) calc(100vw - 36px), (max-width: 1200px) 46vw, 560px"
              unoptimized
            />
          ) : (
            <AhiMark size={52} className={styles.coverMark} />
          )}
        </BusinessLink>
        <span className={styles.openStatus}>
          <BusinessOpenStatus details={business.details} checkedAt={checkedAt} />
        </span>
        {(business.featured || business.sponsored || example || top) && (
          <span className={styles.tags}>
            {business.sponsored && (
              <span className={`${styles.tag} ${styles.sponsoredTag}`}>{t("Sponzorisano")}</span>
            )}
            {business.featured && <span className={styles.tag}>{t("Istaknuto")}</span>}
            {example && <span className={styles.tag}>{t("Primjer")}</span>}
            {top && (
              <span className={`${styles.tag} ${styles.topTag}`}>
                <BadgeMedal metal="gold" icon={topRatedLook.icon} size="sm" />
                {t(topRatedLook.name)}
              </span>
            )}
          </span>
        )}
        {Boolean(business.reviews?.count) && (
          <span className={styles.rating}>
            <BusinessRating summary={business.reviews} />
          </span>
        )}
        {!preview && (
          <HomeDistance
            latitude={business.latitude}
            longitude={business.longitude}
            chip={styles.distance}
          />
        )}
      </div>

      <div className={styles.logo} aria-hidden="true">
        <BusinessLogo src={logo?.src} alt="" sizes="56px" />
      </div>

      <div className={styles.body}>
        <header className={styles.identity}>
          <h2 data-design="directory-title">
            <BusinessLink
              businessId={business.id}
              href={profile}
              prefetch={prefetch}
              title={business.title}
              dir="auto"
            >
              {business.title}
            </BusinessLink>
            {business.verified && <VerificationBadge kind="business" />}
          </h2>
          {business.package && (
            <span className={styles.packageMark} data-package={business.package}>
              {t("Članarina")}{" "}
              <strong>{business.package === "business" ? "Business" : "Startup"}</strong>
            </span>
          )}
          {business.sisterLed && <SisterLedPill className={styles.sisterMark} />}
          {business.womenOnlyService && (
            // The owner's own statement: quiet text, never where a verification or package goes.
            <p className={styles.womenOnly}>{t("Samo za žene")}</p>
          )}
          {!compact && Boolean(business.otherKinds?.length) && (
            // Why the business is in a search by one of its other subcategories (0089).
            <p className={styles.womenOnly}>
              {t("Također: {names}", {
                names: (business.otherKinds ?? []).map((kind) => t(kind.name)).join(", "),
              })}
            </p>
          )}
          {hasLocation && (
            <p className={styles.location}>
              <Icon name="pin" />
              <span>
                {(compact && business.city?.trim()) || businessLocationLabel(business, locale, t)}
              </span>
            </p>
          )}
        </header>
        {!compact && business.description?.trim() && (
          <p className={styles.description} dir="auto">
            {business.description}
          </p>
        )}
        {!compact && Boolean(business.details?.amenities.length) && (
          <div className={styles.amenities}>
            <span>{t("Sadržaji")}</span>
            <BusinessAmenities details={business.details} compact />
          </div>
        )}
      </div>

      <footer className={styles.footer}>
        {category && (
          <span
            className={styles.category}
            title={[business.categoryName, business.subcategoryName]
              .filter((name): name is string => Boolean(name))
              .map((name) => t(name))
              .join(" · ")}
          >
            <span className={styles.categoryIcon}>
              <Icon name={categoryIcon(business.categoryName ?? category)} />
            </span>
            <span>{t(category)}</span>
          </span>
        )}
        <div className={styles.actions} data-design="directory-actions">
          <Link
            href={messageLink({ kind: "business", targetId: business.id })}
            prefetch={prefetch}
            aria-label={`${t("Pošalji poruku")} — ${business.title}`}
            title={t("Pošalji poruku")}
          >
            <Icon name="message" />
          </Link>
          {hasMap && (
            <Link
              href={`${profile}#business-location`}
              prefetch={prefetch}
              aria-label={`${t("Prikaži lokaciju")} — ${business.title}`}
              title={t("Prikaži lokaciju")}
            >
              <Icon name="pin" />
            </Link>
          )}
          <BusinessLink
            businessId={business.id}
            href={profile}
            prefetch={prefetch}
            aria-label={`${t("Pogledaj profil")} — ${business.title}`}
            title={t("Pogledaj profil")}
          >
            <Icon name="arrow" />
          </BusinessLink>
        </div>
      </footer>
    </article>
  );
}
