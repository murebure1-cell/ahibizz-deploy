import Link from "next/link";
import { businessInitials, homeCardActions } from "../../lib/home-cards";
import { bosnian, type Translate } from "../../lib/i18n/translate";
import { type PublicBusinessView, safeBusinessImage } from "../../lib/public-business";
import { BusinessLogo } from "../directory/BusinessLogo";
import { BusinessRating } from "../directory/BusinessRating";
import { Icon } from "../Icon";
import { VerificationBadge } from "../VerificationBadge";
import { HomeDistance } from "./HomeDistance";
import { HomeOpenPill } from "./HomeOpenPill";
import styles from "./home-cards.module.css";

/**
 * The web home's compact card, for trades and shops (Autoservisi, Mesnice, Za žene): the logo
 * or initials, the name with the verification mark, kind · place, the rating, the distance and
 * the open status, then "Poruka" and "Zakaži" (only when the business takes bookings) or
 * "Pošalji upit". The name's link covers the card; the two buttons sit above it, so no link is
 * inside another.
 */
export function HomeCompactCard({
  business,
  preview = false,
  t = bosnian,
}: {
  business: PublicBusinessView;
  preview?: boolean;
  t?: Translate;
}) {
  const logo = safeBusinessImage(business.logo, preview);
  const kind = business.subcategoryName || business.categoryName;
  // A paid place always says so (Sponzorisano rule, 2026-12-07).
  const facts = [
    business.sponsored ? t("Sponzorisano") : null,
    kind ? t(kind) : null,
    business.city?.trim() || null,
  ]
    .filter(Boolean)
    .join(" · ");
  const [message, second] = homeCardActions(business);
  return (
    <article className={styles.compactCard} data-design="home-compact-card">
      <span className={styles.compactHead}>
        <span className={styles.compactLogo}>
          {logo ? (
            <BusinessLogo src={logo.src} alt="" sizes="52px" />
          ) : (
            <span className={styles.initials} aria-hidden="true">
              {businessInitials(business.title)}
            </span>
          )}
        </span>
        <span className={styles.compactText}>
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
        </span>
      </span>
      <span className={styles.compactStatus}>
        <span className={styles.rating}>
          <BusinessRating summary={business.reviews} inline />
        </span>
        {!preview && (
          <span className={styles.distance}>
            <HomeDistance latitude={business.latitude} longitude={business.longitude} />
          </span>
        )}
        <span className={styles.spacer} />
        <HomeOpenPill details={business.details} />
      </span>
      <span className={styles.actions}>
        <Link
          href={message.href}
          className={styles.action}
          data-kind={message.kind}
          prefetch={false}
          aria-label={`${t(message.label)} — ${business.title}`}
        >
          <Icon name="message" aria-hidden="true" />
          {t(message.label)}
        </Link>
        <Link
          href={second.href}
          className={styles.action}
          data-kind={second.kind}
          prefetch={false}
          aria-label={`${t(second.label)} — ${business.title}`}
        >
          {t(second.label)}
        </Link>
      </span>
    </article>
  );
}
