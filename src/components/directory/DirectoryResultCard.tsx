"use client";

import Image from "next/image";
import { badgeLook, topRated } from "../../lib/badges";
import { categoryIcon } from "../../lib/home";
import {
  type PublicBusinessView,
  safeBusinessImage,
  sizedBusinessImage,
} from "../../lib/public-business";
import { FavoriteButton } from "../favorites/FavoriteButton";
import { categoryToneClass } from "../home/category-tone";
import { HomeDistance } from "../home/HomeDistance";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { VerificationBadge } from "../VerificationBadge";
import { BusinessOpenStatus } from "./BusinessDetails";
import { BusinessLink } from "./BusinessLink";
import { BusinessRating } from "./BusinessRating";
import styles from "./directory-card.module.css";
import { businessPlaceLabel } from "./location-label";
import { SisterLedPill } from "./SisterLedPill";

/**
 * The listing card of the fifth version (prototype v5): a large photo with a 20 px corner, the
 * heart over it and at most a few white labels, then the name with the rating, the place with the
 * kind and the open hours with the distance. In search (`.vk`) the photo is 4:3 and the rating
 * stands beside the name; in a home row (`compact`, `.k4`) it is nearly square and the rating
 * joins the last line. Nothing but the name and the photo is a link; the heart stands beside them.
 */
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
  const top = topRated(business.reviews);
  const cover = safeBusinessImage(business.image, preview);
  const image = cover && cover.src !== logo?.src ? cover : undefined;
  // Without a cover the logo fills the photo, as the business's own picture.
  const picture = image ?? logo;
  const profile = `/djelatnosti/${business.id}${searchSuffix}`;
  const category = business.subcategoryName || business.categoryName;
  const place = compact
    ? business.city?.trim() || businessPlaceLabel(business, locale, t)
    : [business.addressLine?.trim(), business.city?.trim()].filter(Boolean).join(", ") ||
      businessPlaceLabel(business, locale, t);
  const hasPlace = Boolean(
    business.addressLine?.trim() || business.city?.trim() || business.countryCode?.trim(),
  );
  // The labels a card may carry: "Primjer" and "Sponzorisano" always, so neither is ever hidden;
  // "Istaknuto" (the administration's choice) and "Online termini" only on their own.
  const labels = [
    example && t("Primjer"),
    business.sponsored && t("Sponzorisano"),
    business.featured && t("Istaknuto"),
  ].filter((label): label is string => Boolean(label));
  if (!labels.length && business.bookable) labels.push(t("Online termini"));
  const rating = Boolean(business.reviews?.count) && (
    <BusinessRating summary={business.reviews} brief />
  );
  return (
    <article
      className={`${styles.card} ${categoryToneClass(business.categoryName ?? category)}`}
      data-design="directory-card"
      data-compact={compact || undefined}
      data-package={business.package}
    >
      <div className={styles.media}>
        <BusinessLink
          businessId={business.id}
          href={profile}
          className={styles.cover}
          data-photo={Boolean(picture)}
          data-vt-source={business.id}
          aria-label={t("Otvori {title}", { title: business.title })}
        >
          {picture ? (
            <Image
              src={sizedBusinessImage(picture.src, 960)}
              data-design="directory-photo"
              alt={picture.alt}
              fill
              sizes={
                compact
                  ? "(max-width: 650px) 168px, 280px"
                  : "(max-width: 650px) calc(100vw - 40px), (max-width: 1200px) 46vw, 560px"
              }
              unoptimized
            />
          ) : (
            <span className={styles.noPhoto} aria-hidden="true">
              <Icon name={categoryIcon(business.categoryName ?? category ?? "")} />
              {!compact && <span>{t("Djelatnost još nema fotografija")}</span>}
            </span>
          )}
        </BusinessLink>
        {(labels.length > 0 || top) && (
          <span className={styles.tags}>
            {labels.map((label) => (
              <span key={label} className={styles.tag}>
                {label}
              </span>
            ))}
            {top && !labels.length && (
              <span className={styles.tag}>
                <Icon name="star" />
                {t(badgeLook.top.name)}
              </span>
            )}
          </span>
        )}
        <div className={styles.favorite}>
          <FavoriteButton businessId={business.id} title={business.title} compact />
        </div>
      </div>

      <div className={styles.body}>
        <div className={styles.titleRow}>
          <h2 data-design="directory-title">
            <BusinessLink businessId={business.id} href={profile} title={business.title} dir="auto">
              {business.title}
            </BusinessLink>
            {business.verified && <VerificationBadge kind="business" />}
          </h2>
          {!compact && rating}
        </div>
        {(hasPlace || category) && (
          <p className={styles.meta}>
            {hasPlace && <bdi>{place}</bdi>}
            {hasPlace && category && " · "}
            {category && t(category)}
          </p>
        )}
        <p className={styles.meta} data-line="facts">
          {compact && rating}
          <span className={styles.open}>
            <BusinessOpenStatus details={business.details} checkedAt={checkedAt} inline />
          </span>
          {!preview && (
            <span className={styles.distance}>
              <HomeDistance latitude={business.latitude} longitude={business.longitude} prefix="" />
            </span>
          )}
        </p>
        {(business.sisterLed || business.womenOnlyService) && (
          <p className={styles.marks}>
            {business.sisterLed && <SisterLedPill className={styles.sisterMark} />}
            {business.womenOnlyService && (
              // The owner's own statement: quiet text, never where a verification goes.
              <span className={styles.womenOnly}>{t("Samo za žene")}</span>
            )}
          </p>
        )}
        {!compact && Boolean(business.otherKinds?.length) && (
          // Why the business is in a search by one of its other subcategories (0089).
          <p className={styles.womenOnly}>
            {t("Također: {names}", {
              names: (business.otherKinds ?? []).map((kind) => t(kind.name)).join(", "),
            })}
          </p>
        )}
      </div>
    </article>
  );
}
