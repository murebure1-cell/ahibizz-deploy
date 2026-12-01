import Image from "next/image";
import Link from "next/link";
import type { Translate } from "../../lib/i18n/translate";
import { type PublicBusinessView, safeBusinessImage } from "../../lib/public-business";
import { AhiMark } from "../AhiMark";
import { BusinessLogo } from "../directory/BusinessLogo";
import { VerificationBadge } from "../VerificationBadge";
import { HomeDistance } from "./HomeDistance";
import { businessKind } from "./HomeFeaturedMosaic";
import styles from "./home-web.module.css";

/** Two letters for a business without a logo: "Studio Lana" becomes "SL". */
export function businessInitials(title: string): string {
  return title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toLocaleUpperCase("bs");
}

/**
 * Beside the home's search: a business with a free appointment today, read from its own
 * booking settings. "Zakaži" opens the profile's booking; nothing is booked from here.
 */
export function HomeSlotCard({
  business,
  startsAt,
  time,
  t,
}: {
  business: PublicBusinessView;
  startsAt: string;
  time: string;
  t: Translate;
}) {
  const image = safeBusinessImage(business.image);
  const logo = safeBusinessImage(business.logo);
  const kind = businessKind(business, t);
  const city = business.city?.trim() || null;
  const profile = `/djelatnosti/${business.id}`;
  return (
    <article className={styles.slot} aria-labelledby={`home-slot-${business.id}`}>
      {image ? (
        <Image
          className={styles.photo}
          src={image.src}
          alt=""
          fill
          sizes="(min-width: 1000px) 25vw, 1px"
          unoptimized
        />
      ) : (
        <span className={styles.photoBlank} aria-hidden="true">
          <AhiMark size={64} />
        </span>
      )}
      <span className={styles.scrim} aria-hidden="true" />
      <div className={styles.slotCard}>
        <div className={styles.slotWho}>
          <span className={styles.slotLogo}>
            <BusinessLogo
              src={logo?.src}
              alt={business.title}
              monogram={businessInitials(business.title)}
              sizes="40px"
            />
          </span>
          <span className={styles.slotText}>
            <span className={styles.slotName}>
              <Link href={profile} id={`home-slot-${business.id}`} dir="auto">
                {business.title}
              </Link>
              {business.verified && <VerificationBadge kind="business" />}
            </span>
            <span className={styles.meta}>
              {kind && <span>{kind}</span>}
              {city && <span dir="auto">{city}</span>}
              {business.latitude !== null && business.longitude !== null && (
                <HomeDistance latitude={business.latitude} longitude={business.longitude} />
              )}
            </span>
          </span>
        </div>
        <div className={styles.slotTime}>
          <span className={styles.slotWhen}>
            <span>{t("Slobodan termin danas")}</span>
            <time dateTime={startsAt}>{time}</time>
          </span>
          <Link href={`${profile}#business-appointments`} className={styles.slotBook}>
            {t("Zakaži")}
          </Link>
        </div>
      </div>
    </article>
  );
}
