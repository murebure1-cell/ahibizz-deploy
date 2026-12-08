import { landingCategories } from "../../lib/landing";

import { getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import styles from "./landing-categories.module.css";

/** Where the index stands; no menu link leads here. */
const sectionId = "kategorije";

/**
 * "Od mesnice do hadža." (WebPocetna, approved 2026-12-02): some of the main categories set as one
 * flowing line of large words, a dot before each. The list is pulled back by one dot and its gap
 * and clipped, so no line starts or ends with a dot. The words are not links: the category pages
 * are closed until the opening. A word only changes colour under a fine pointer.
 */
export async function LandingCategories() {
  const t = await getLandingTranslator();
  const titleId = `${sectionId}-naslov`;
  return (
    <section className={styles.section} id={sectionId} aria-labelledby={titleId}>
      <div className={`${shared.wrap} ${styles.stack}`}>
        <div className={styles.intro}>
          <h2 className={shared.title} id={titleId}>
            {t(landingCategories.title)}
          </h2>
          <p className={styles.lead}>{t(landingCategories.lead)}</p>
        </div>
        <div className={styles.clip}>
          <ul className={styles.list} aria-label={t(landingCategories.label)}>
            {landingCategories.names.map((category) => (
              <li key={category.name}>
                <span className={styles.dot} aria-hidden="true" />
                {"note" in category && category.note ? (
                  <span className={styles.withDetail}>
                    <span className={styles.word}>{t(category.name)}</span>
                    <span className={styles.detail}>{t(category.note)}</span>
                  </span>
                ) : (
                  <span className={styles.word}>{t(category.name)}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
