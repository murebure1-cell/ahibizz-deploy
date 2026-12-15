import Link from "next/link";
import { investmentNoticeOfferedText } from "../../lib/billing-texts";
import { investmentPage, investmentPaths, investmentScreen } from "../../lib/investment";
import { billingOffered } from "../../server/billing/config";
import { getTranslator } from "../../server/i18n";
import { placeBack } from "../../server/screen-back";
import { rowStyles, ScreenBar } from "../ui/Rows";
import styles from "./investment-screen.module.css";
import { ModelList } from "./ModelList";

/**
 * The app's own "AHI Investment" screen, reached from the menu, as drawn (OstaloNovoApp,
 * 2026-12-14): what it is, the button to the application on the web page, the sentence that an
 * application is no contract and no money goes through AhiBizz, the seven models, and that
 * business plans open later. The application itself is filled in on /investment, not here.
 */
export async function InvestmentScreen() {
  const [t, back] = await Promise.all([getTranslator(), placeBack()]);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="investment-screen">
      <ScreenBar title={t(investmentPage.title)} backHref={back.href} backLabel={t(back.label)} />
      <div className={styles.intro}>
        <span className={styles.pill}>{t(investmentPage.eyebrow)}</span>
        <p>{t(investmentScreen.lead)}</p>
      </div>
      <div className={rowStyles.actions}>
        <Link className="button button-primary" href={investmentPaths.apply} prefetch={false}>
          {t(investmentPage.applyLabel)}
        </Link>
      </div>
      {/* Once a membership is paid through AhiBizz, "no money is paid in through AhiBizz"
          would be false; the sentence then speaks of this application only. */}
      <p className={rowStyles.footnote}>
        {t(billingOffered() ? investmentNoticeOfferedText : investmentPage.notice)}
      </p>
      <section className={rowStyles.group} aria-labelledby="investment-modeli">
        <h2 id="investment-modeli">{t(investmentPage.modelsTitle)}</h2>
        <ModelList t={t} />
      </section>
      <p className={rowStyles.footnote}>{t(investmentScreen.later)}</p>
    </main>
  );
}
