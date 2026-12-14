import { landingCategories } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import styles from "./landing-categories.module.css";
import { ShowMore } from "./ShowMore";

/** Where the index stands; no menu link leads here. */
const sectionId = "kategorije";

/**
 * "Od mesnice do hadža." in the fifth version (prototype "Web i ulaz", kategorije): some of the
 * main categories as a grid of words, six across, three on a tablet and two on a phone, where
 * the first eight show until "Prikaži više". The words are not links: the category pages are
 * closed until the opening.
 */
export async function LandingCategories() {
  const t = await getLandingTranslator();
  const titleId = `${sectionId}-naslov`;
  const listId = `${sectionId}-popis`;
  return (
    <section className={shared.section} id={sectionId} aria-labelledby={titleId}>
      <div className={shared.wrap}>
        <div className={shared.rowHead}>
          <div>
            <h2 id={titleId}>{t(landingCategories.title)}</h2>
            <p>{t(landingCategories.lead)}</p>
          </div>
        </div>
        <ul className={styles.list} id={listId} aria-label={t(landingCategories.label)}>
          {landingCategories.names.map((category) => (
            <li key={category.name}>
              {t(category.name)}
              {"note" in category && category.note && <small>{t(category.note)}</small>}
            </li>
          ))}
        </ul>
        <ShowMore target={listId} className={styles.more} />
      </div>
    </section>
  );
}
