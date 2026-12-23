"use client";

import Image from "next/image";
import { topRated, topRatedLook } from "../../lib/badges";
import {
  type PublicBusinessView,
  safeBusinessImage,
  sizedBusinessImage,
} from "../../lib/public-business";
import { FavoriteButton } from "../favorites/FavoriteButton";
import { HomeDistance } from "../home/HomeDistance";
import { useT } from "../i18n/LocaleProvider";
import { VerificationBadge } from "../VerificationBadge";
import { BusinessOpenStatus } from "./BusinessDetails";
import { BusinessLink } from "./BusinessLink";
import { BusinessLogo } from "./BusinessLogo";
import { BusinessRating } from "./BusinessRating";
import { CategoryMark } from "./CategoryMark";
import styles from "./public-search.module.css";
import { SisterLedPill } from "./SisterLedPill";

/**
 * One result of the search as drawn (iPhone look, "search"): a photo tile, the name, kind and
 * place, whether it is open, and the way in. The marks a card carries stay, quietly, on a line.
 */
export function DirectoryResultRow({
  business,
  searchSuffix = "",
  checkedAt,
}: {
  business: PublicBusinessView;
  searchSuffix?: string;
  checkedAt?: string;
}) {
  const t = useT();
  const logo = safeBusinessImage(business.logo, false);
  const cover = safeBusinessImage(business.image, false);
  const image = cover && cover.src !== logo?.src ? cover : undefined;
  const profile = `/djelatnosti/${business.id}${searchSuffix}`;
  const kind = business.subcategoryName || business.categoryName;
  const where = [kind ? t(kind) : "", business.city?.trim()].filter(Boolean).join(" · ");
  const top = topRated(business.reviews);
  return (
    <article
      className={styles.result}
      data-design="directory-card"
      data-package={business.package}
      data-sponsored={business.sponsored || undefined}
    >
      <BusinessLink
        businessId={business.id}
        href={profile}
        className={styles.resultLink}
        aria-label={t("Otvori {title}", { title: business.title })}
      >
        <span className={styles.thumb} data-vt-source={business.id}>
          {image ? (
            <Image src={sizedBusinessImage(image.src, 160)} alt="" fill sizes="64px" unoptimized />
          ) : (
            <BusinessLogo src={logo?.src} alt="" sizes="64px" />
          )}
        </span>
        <span className={styles.resultText}>
          <span className={styles.resultTitle} dir="auto">
            {business.title}
            {business.verified && <VerificationBadge kind="business" />}
          </span>
          {where && (
            <span className={styles.resultSub}>
              <CategoryMark name={business.categoryName} size="sm" />
              {where}
            </span>
          )}
          <span className={styles.resultOpen}>
            <BusinessOpenStatus details={business.details} checkedAt={checkedAt} inline />
            {Boolean(business.reviews?.count) && (
              <BusinessRating summary={business.reviews} inline />
            )}
            <HomeDistance
              latitude={business.latitude}
              longitude={business.longitude}
              chip={styles.resultDistance}
            />
          </span>
          {(business.sponsored ||
            business.featured ||
            top ||
            business.package ||
            business.sisterLed ||
            business.womenOnlyService) && (
            <span className={styles.resultMarks}>
              {business.sponsored && <span data-mark="sponsored">{t("Sponzorisano")}</span>}
              {business.featured && <span>{t("Istaknuto")}</span>}
              {top && <span>{t(topRatedLook.name)}</span>}
              {business.package && (
                <span data-package={business.package}>
                  {t("Članarina")}{" "}
                  <strong>{business.package === "business" ? "Business" : "Startup"}</strong>
                </span>
              )}
              {business.sisterLed && <SisterLedPill />}
              {business.womenOnlyService && <span>{t("Samo za žene")}</span>}
            </span>
          )}
        </span>
      </BusinessLink>
      <span className={styles.resultFavorite}>
        <FavoriteButton businessId={business.id} title={business.title} compact />
      </span>
    </article>
  );
}
