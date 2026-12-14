import { homeRowSubtitle } from "../../lib/home-cards";
import { bosnian, type Translate } from "../../lib/i18n/translate";
import type { PublicBusinessView } from "../../lib/public-business";
import { DirectoryResultCard } from "../directory/DirectoryResultCard";
import { Icon } from "../Icon";
import { HomeCompactCard } from "./HomeCompactCard";
import { HomePhotoCard } from "./HomePhotoCard";
import { HomeRail } from "./HomeRail";
import { HomeSeeAll } from "./HomeSeeAll";
import { HomeRowArrow } from "./HomeSurface";
import home from "./home.module.css";
import styles from "./home-rows.module.css";

/** Rows where the photo is the decision get photo cards on the web; the rest compact cards. */
const photoRows = new Set(["restaurants", "health", "forHome"]);

/**
 * One home row (Restorani, Autoservisi, Ljepota i njega, Za žene, Mesnice, Sve za dom):
 * up to seven small cards and "Pogledaj sve" to the search with the same filter. An empty
 * row is not drawn at all. From 1000px the web layout of the canvas (Početna web, 2026-12-01)
 * takes over: four photo or compact cards, and "Za žene" as a tinted band with three.
 */
export function HomeCategoryRow({
  id,
  title,
  href,
  businesses,
  preview = false,
  t = bosnian,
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
      {/* The phone (prototype v5, .red-v4): the heading with a round arrow, then the row's
          cards (.k4), the same card as in search, nearly square. */}
      <div className={styles.phoneOnly}>
        <div className={home.sectionHeading}>
          <h2 id={heading}>{title}</h2>
          <HomeRowArrow href={href} label={t("Pogledaj sve: {naslov}", { naslov: title })} />
        </div>
        <HomeRail label={title} className={styles.cards}>
          {businesses.map((business) => (
            <DirectoryResultCard key={business.id} business={business} preview={preview} compact />
          ))}
        </HomeRail>
      </div>
      <div className={styles.webOnly}>
        {id === "women" ? (
          <HomeWomenBand
            title={title}
            href={href}
            businesses={businesses}
            preview={preview}
            t={t}
          />
        ) : (
          <HomeWebRow
            id={id}
            title={title}
            href={href}
            businesses={businesses}
            preview={preview}
            t={t}
          />
        )}
      </div>
    </section>
  );
}

function HomeWebRow({
  id,
  title,
  href,
  businesses,
  preview,
  t,
}: {
  id: string;
  title: string;
  href: string;
  businesses: readonly PublicBusinessView[];
  preview: boolean;
  t: Translate;
}) {
  const subtitle = homeRowSubtitle(id, href);
  const Card = photoRows.has(id) ? HomePhotoCard : HomeCompactCard;
  return (
    <>
      <div className={styles.webHeading}>
        <div className={styles.webTitle}>
          <h2 id={`home-row-${id}-heading-web`}>{title}</h2>
          {subtitle && <p>{t(subtitle.text, { place: subtitle.place })}</p>}
        </div>
        <HomeSeeAll href={href} t={t} />
      </div>
      <ul className={styles.webGrid} aria-labelledby={`home-row-${id}-heading-web`}>
        {businesses.slice(0, 4).map((business) => (
          <li key={business.id}>
            <Card business={business} preview={preview} t={t} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** "Za žene" on the web: a tinted band with the owner's own statement and three cards. */
function HomeWomenBand({
  title,
  href,
  businesses,
  preview,
  t,
}: {
  title: string;
  href: string;
  businesses: readonly PublicBusinessView[];
  preview: boolean;
  t: Translate;
}) {
  return (
    <div className={styles.band}>
      <div className={styles.bandText}>
        <span className={styles.bandIcon} aria-hidden="true">
          <Icon name="heart" />
        </span>
        <h2 id="home-row-women-heading-web">{title}</h2>
        <p>
          {t(
            "Usluge koje primaju samo žene, sa ženskim osobljem. Oznaku postavlja vlasnik djelatnosti.",
          )}
        </p>
        <HomeSeeAll href={href} t={t} strong />
      </div>
      <ul className={styles.bandCards} aria-labelledby="home-row-women-heading-web">
        {businesses.slice(0, 3).map((business) => (
          <li key={business.id}>
            <HomeCompactCard business={business} preview={preview} t={t} />
          </li>
        ))}
      </ul>
    </div>
  );
}
