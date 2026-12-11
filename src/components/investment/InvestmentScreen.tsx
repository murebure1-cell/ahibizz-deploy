import Link from "next/link";
import { menuPath } from "../../lib/app-menu";
import { investmentNoticeOfferedText } from "../../lib/billing-texts";
import { investmentPage, investmentPaths, investmentScreen } from "../../lib/investment";
import { billingOffered } from "../../server/billing/config";
import { getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import { rowStyles } from "../ui/Rows";
import styles from "./investment-screen.module.css";
import { ModelList } from "./ModelList";

/**
 * The app's own "AHI Investment" screen, reached from the menu, as drawn on the phone board:
 * what it is, the button to the application on the web page, the sentence that an application
 * is no contract and no money goes through AhiBizz, the seven models, and that business plans
 * open later. The application itself is filled in on /investment, not here.
 */
export async function InvestmentScreen() {
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="investment-screen">
      {/* As drawn (prototype v5): the way back alone, the pill above the big title, the lead. */}
      <div className={styles.intro}>
        <Link className={`ui-round ${styles.back}`} href={menuPath} aria-label={t("Nazad")}>
          <Icon name="chevron" data-back="" />
        </Link>
        <span className={styles.pill}>
          <Icon name="check" aria-hidden="true" />
          {t(investmentPage.eyebrow)}
        </span>
        <h1>{t(investmentPage.title)}</h1>
        <p>{t(investmentScreen.lead)}</p>
      </div>
      <div className={styles.action}>
        <Link className="button button-primary" href={investmentPaths.apply} prefetch={false}>
          {t(investmentPage.applyLabel)}
        </Link>
        {/* Once a membership is paid through AhiBizz, "no money is paid in through AhiBizz"
            would be false; the sentence then speaks of this application only. */}
        <p className={styles.notice}>
          <Icon name="info" aria-hidden="true" />
          <span>{t(billingOffered() ? investmentNoticeOfferedText : investmentPage.notice)}</span>
        </p>
      </div>
      <section className={styles.models} aria-labelledby="investment-modeli">
        <h2 id="investment-modeli">{t(investmentPage.modelsTitle)}</h2>
        <ModelList t={t} />
      </section>
      <p className={styles.later}>{t(investmentScreen.later)}</p>
    </main>
  );
}
