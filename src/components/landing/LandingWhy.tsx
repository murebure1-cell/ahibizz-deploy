import { landingAnchors } from "../../lib/landing";
import { landingWhy } from "../../lib/landing-tour";
import { getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import styles from "./landing-why.module.css";

/**
 * "Zašto AhiBizz" in the fifth version (prototype "Web i ulaz", zasto-ahibizz): the slogan as a
 * large heading in two lines, three reasons in a row (a column on a phone) and one plain sentence
 * that promises nothing. The fifth version draws no globe here; WhyGlobe stays in the code for the
 * owner's choice (he asked for it on 2026-12-03).
 */
export async function LandingWhy() {
  const t = await getLandingTranslator();
  const titleId = `${landingAnchors.why}-naslov`;
  return (
    <section className={shared.section} id={landingAnchors.why} aria-labelledby={titleId}>
      <div className={shared.wrap}>
        <h2 className={styles.slogan} id={titleId}>
          {landingWhy.slogan.map((line) => (
            <span key={line}>{t(line)}</span>
          ))}
        </h2>
        <div className={`${shared.grid3} ${styles.points}`}>
          {landingWhy.points.map((point) => (
            <div key={point.title}>
              <h3>{t(point.title)}</h3>
              <p>{t(point.text)}</p>
            </div>
          ))}
        </div>
        <p className={shared.smallNote}>{t(landingWhy.small)}</p>
      </div>
    </section>
  );
}
