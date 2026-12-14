import { landingSections } from "../../lib/landing";
import { landingSteps } from "../../lib/landing-tour";
import { packageName } from "../../lib/packages";
import { getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import styles from "./landing-steps.module.css";

/**
 * "Tvoja djelatnost u pet koraka." in the fifth version (prototype "Web i ulaz", za-vlasnike):
 * the heading stays in view on the start side while the five numbered steps pass on the other.
 * The steps are a real order, so they carry numbers. In step 3 the name Business is filled in
 * from lib/packages.ts so it can stand in gold; no price is written here.
 */
export async function LandingSteps() {
  const t = await getLandingTranslator();
  const titleId = `${landingSections.owners}-naslov`;
  const gold = <span className={styles.gold}>{packageName("business")}</span>;
  return (
    <section className={shared.section} id={landingSections.owners} aria-labelledby={titleId}>
      <div className={`${shared.wrap} ${shared.split}`}>
        <div className={shared.sticky}>
          <h2 className={shared.sectionTitle} id={titleId}>
            {t(landingSteps.title)}
          </h2>
        </div>
        <ol className={shared.steps}>
          {landingSteps.steps.map((step) => {
            const [before, after] = t(step.text, { business: "\u0001" }).split("\u0001");
            return (
              <li key={step.title}>
                <div>
                  <h3>{t(step.title)}</h3>
                  <p>
                    {before}
                    {after !== undefined && (
                      <>
                        {gold}
                        {after}
                      </>
                    )}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
