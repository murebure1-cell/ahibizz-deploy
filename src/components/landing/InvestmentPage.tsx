import {
  investmentPage as content,
  investmentModels,
  investmentSections,
} from "../../lib/investment";
import { visitorSignedIn } from "../../server/front-visitor";
import { getTranslator } from "../../server/i18n";
import { closedToVisitor } from "../../server/opening-gate";
import { InvestorForm } from "./InvestorForm";
import styles from "./investment.module.css";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import shared from "./landing.module.css";
import page from "./landing-hero.module.css";

/**
 * "AHI Investment" at /investment, as drawn on "Web AHI": the heading, the three steps (the
 * third opens later), the seven models and the investor's application, between the landing
 * pages' own header and footer. First phase only: the page takes an application and nothing
 * else. No money, no contract and no business plan passes through it, and it promises no
 * return. Its own buttons jump within the page, so nothing here leads into the app while the
 * app is closed.
 */
export async function InvestmentPage() {
  const [t, signedIn, closed] = await Promise.all([
    getTranslator(),
    visitorSignedIn(),
    closedToVisitor(),
  ]);
  return (
    <div className={shared.page}>
      <LandingHeader signedIn={signedIn} closed={closed} />
      <main id="glavni-sadrzaj">
        <section className={`${shared.band} ${page.hero}`}>
          <div className={`${shared.wrap} ${page.heroText}`}>
            <p className={shared.eyebrow}>{t(content.eyebrow)}</p>
            <h1 className={`${page.heading} ${styles.heading}`}>{t(content.title)}</h1>
            <p className={`${page.heroLead} ${styles.lead}`}>{t(content.lead)}</p>
            <div className={shared.actions}>
              <a
                className={`button button-primary ${shared.cta}`}
                href={`#${investmentSections.apply}`}
              >
                {t(content.applyLabel)}
              </a>
              <a
                className={`button ${shared.cta} ${shared.ghost}`}
                href={`#${investmentSections.models}`}
              >
                {t(content.modelsLabel)}
              </a>
            </div>
          </div>
        </section>

        <section className={shared.band}>
          <div className={`${shared.wrap} ${shared.stack}`}>
            <div className={shared.intro}>
              <p className={shared.eyebrow}>{t(content.stepsEyebrow)}</p>
              <h2 className={shared.title}>{t(content.stepsTitle)}</h2>
            </div>
            <ol className={`${shared.cards} ${styles.steps}`}>
              {content.steps.map((step, index) => (
                <li className={shared.card} key={step.title}>
                  <span className={styles.number} aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3>{t(step.title)}</h3>
                  <p>{t(step.text)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={`${shared.band} ${styles.target}`} id={investmentSections.models}>
          <div className={`${shared.wrap} ${shared.stack}`}>
            <div className={shared.intro}>
              <p className={shared.eyebrow}>{t(content.modelsEyebrow)}</p>
              <h2 className={shared.title}>{t(content.modelsTitle)}</h2>
              <p className={shared.lead}>{t(content.modelsLead)}</p>
            </div>
            <ul className={`${shared.cards} ${styles.models}`}>
              {investmentModels.map((model) => (
                <li className={shared.card} key={model.id}>
                  <h3>{t(model.name)}</h3>
                  <p>{t(model.text)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={`${shared.band} ${styles.target}`} id={investmentSections.apply}>
          <div className={`${shared.wrap} ${styles.apply}`}>
            <div className={shared.intro}>
              <p className={shared.eyebrow}>{t(content.formEyebrow)}</p>
              <h2 className={shared.title} id="prijava-naslov">
                {t(content.applyLabel)}
              </h2>
              <p className={shared.lead}>{t(content.notice)}</p>
            </div>
            <InvestorForm />
          </div>
        </section>
      </main>
      <LandingFooter closed={closed} />
    </div>
  );
}
