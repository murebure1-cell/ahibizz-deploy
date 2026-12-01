import Image from "next/image";
import Link from "next/link";
import { type Translate, translator } from "../../lib/i18n/translate";
import { type PublicBusinessView, safeBusinessImage } from "../../lib/public-business";
import { AhiMark } from "../AhiMark";
import { BusinessRating } from "../directory/BusinessRating";
import { HomeRail } from "./HomeRail";
import home from "./home.module.css";
import styles from "./home-rows.module.css";

/**
 * One home row (Restorani, Autoservisi, Zdravlje i ljepota, Za žene, Mesnice, Sve za dom):
 * up to seven small cards and "Pogledaj sve" to the search with the same filter. An empty
 * row is not drawn at all.
 */
export function HomeCategoryRow({
  id,
  title,
  href,
  businesses,
  preview = false,
  t = translator("bs"),
}: {
  id: string;
  title: string;
  href: string;
  businesses: readonly PublicBusinessView[];
  preview?: boolean;
  t?: Translate;
}) {
  if (!businesses.length) return null;
  const heading = `home-row-${id}-heading`;
  return (
    <section
      className={`${home.container} ${home.section}`}
      aria-labelledby={heading}
      data-home-row={id}
    >
      <div className={home.sectionHeading}>
        <h2 id={heading}>{title}</h2>
        <Link href={href} className={home.subtleLink}>
          {t("Pogledaj sve")}
        </Link>
      </div>
      <HomeRail label={title} className={styles.cards}>
        {businesses.map((business) => (
          <HomeRowCard key={business.id} business={business} preview={preview} t={t} />
        ))}
      </HomeRail>
    </section>
  );
}

function HomeRowCard({
  business,
  preview,
  t,
}: {
  business: PublicBusinessView;
  preview: boolean;
  t: Translate;
}) {
  const image =
    safeBusinessImage(business.image, preview) ?? safeBusinessImage(business.logo, preview);
  const category = business.subcategoryName || business.categoryName;
  const meta = [category ? t(category) : null, business.city?.trim() || null]
    .filter(Boolean)
    .join(" · ");
  return (
    <Link
      href={`/djelatnosti/${business.id}`}
      className={styles.card}
      aria-label={t("Otvori {title}", { title: business.title })}
    >
      <span className={styles.photo}>
        {image ? (
          <Image src={image.src} alt="" fill sizes="170px" unoptimized />
        ) : (
          <AhiMark size={40} />
        )}
      </span>
      <span className={styles.body}>
        <span className={styles.name}>{business.title}</span>
        {meta && <span className={styles.meta}>{meta}</span>}
        <span className={styles.rating}>
          <BusinessRating summary={business.reviews} inline />
        </span>
      </span>
    </Link>
  );
}
