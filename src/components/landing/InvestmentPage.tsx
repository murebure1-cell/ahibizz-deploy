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
import { WebIcon } from "./web-icons";

/**
 * "AHI Investment" at /investment, as the fifth version draws it (prototype "Web i ulaz",
 * investment): the chip with its live dot, the heading and the two ways down the page; the
 * three steps (the third opens later) beside their heading; the seven models; and the investor's
 * application with the plain note and the three steps again beside it. Between the landing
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
      <main id="glavni-sadrzaj" className={shared.content}>
        <div className={`${shared.wrap} ${shared.pageTop}`}>
          <span className={shared.smallChip} data-tone="accent">
            <span className={styles.ping} aria-hidden="true" />
            {t(content.eyebrow)}
          </span>
          <h1>{t(content.title)}</h1>
          <p className={shared.pageLead}>{t(content.lead)}</p>
          <div className={shared.actions}>
            <a
              className={`button button-primary ${shared.big} ${shared.press}`}
              href={`#${investmentSections.apply}`}
            >
              {t(content.applyLabel)}
            </a>
            <a
              className={`button ${shared.big} ${shared.press}`}
              href={`#${investmentSections.models}`}
            >
              {t(content.modelsLabel)}
            </a>
          </div>
        </div>

        <section className={shared.section} data-plain="" aria-labelledby="kako-naslov">
          <div className={`${shared.wrap} ${shared.split}`}>
            <div className={shared.sticky}>
              <p className={shared.label}>{t(content.stepsEyebrow)}</p>
              <h2 className={`${shared.sectionTitle} ${styles.titleGap}`} id="kako-naslov">
                {t(content.stepsTitle)}
              </h2>
            </div>
            <ol className={shared.steps}>
              {content.steps.map((step) => (
                <li key={step.title}>
                  <div>
                    <h3>{t(step.title)}</h3>
                    <p>{t(step.text)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          className={`${shared.section} ${styles.target}`}
          id={investmentSections.models}
          aria-labelledby="modeli-naslov"
        >
          <div className={shared.wrap}>
            <div className={shared.rowHead}>
              <div>
                <h2 id="modeli-naslov">{t(content.modelsTitle)}</h2>
                <p>{t(content.modelsLead)}</p>
              </div>
            </div>
            <ul className={`${shared.grid4} ${styles.models}`}>
              {investmentModels.map((model) => (
                <li className={shared.panelBox} key={model.id}>
                  <h3>{t(model.name)}</h3>
                  <p>{t(model.text)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          className={`${shared.section} ${styles.target}`}
          id={investmentSections.apply}
          aria-labelledby="prijava-naslov"
        >
          <div className={`${shared.wrap} ${styles.apply}`}>
            <div>
              <h2 className={`${shared.sectionTitle} ${styles.formTitle}`} id="prijava-naslov">
                {t(content.applyLabel)}
              </h2>
              <InvestorForm />
            </div>
            <aside className={styles.side} aria-label={t(content.formEyebrow)}>
              <p className={shared.notice}>
                <WebIcon name="info" />
                <span>{t(content.notice)}</span>
              </p>
              <ol className={styles.waiting}>
                {content.steps.map((step, index) => (
                  <li key={step.title}>
                    <span>{t(step.title)}</span>
                    {index === content.steps.length - 1 && (
                      <span className={shared.smallChip}>{t("Uskoro")}</span>
                    )}
                  </li>
                ))}
              </ol>
            </aside>
          </div>
        </section>
      </main>
      <LandingFooter closed={closed} signedIn={signedIn} />
    </div>
  );
}
