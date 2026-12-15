import Link from "next/link";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { packagePrice } from "../../lib/billing-theme";
import { accountDateInSentence } from "../../lib/display-date";
import type { Translate } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import styles from "./billing.module.css";

/**
 * "Basic je uključen" (boards WebBasic / MWebBasic): the free first year, until when, what Basic
 * costs after it and how the member is reminded. Static: no card, no charge, nothing to wait for.
 */
export function BasicIncluded({ freeUntil, t }: { freeUntil: string; t: Translate }) {
  return (
    <div className={styles.result}>
      <span className={styles.mark} aria-hidden="true">
        <Icon name="check" />
      </span>
      <h1 className={styles.title}>{t("Basic je uključen")}</h1>
      <p className={styles.resultText}>{t("Prvih 12 mjeseci je besplatno.")}</p>
      <div className={styles.facts}>
        <p className={styles.fact}>
          <span className={styles.factIcon} aria-hidden="true">
            <Icon name="clock" />
          </span>
          <span>
            <strong>{t("Besplatno do {date}.", { date: accountDateInSentence(freeUntil) })}</strong>{" "}
            {t("Kartica ne treba.")}
          </span>
        </p>
        <p className={styles.fact}>
          <span className={styles.factIcon} aria-hidden="true">
            <Icon name="card" />
          </span>
          <span>
            {t("Nakon toga")} <strong>{packagePrice("basic")}</strong>{" "}
            {t("mjesečno, za 1 djelatnost.")}
          </span>
        </p>
        <p className={styles.fact}>
          <span className={styles.factIcon} aria-hidden="true">
            <Icon name="mail" />
          </span>
          <span>
            {t(
              "Podsjetnik stiže emailom 30 i 7 dana prije isteka. Ako tada ne platiš, ništa se ne briše; samo ne možeš dodati novu djelatnost, sobu ni vozilo dok ne platiš.",
            )}
          </span>
        </p>
      </div>
      <div className={styles.actions}>
        <Link className="button button-primary" href={accountShortcuts.newBusiness}>
          {t("Objavi djelatnost")}
        </Link>
        <Link className={`button ${styles.outline} ${styles.desktopOnly}`} href="/">
          {t("Otvori AhiBizz")}
        </Link>
      </div>
      <p className={styles.note}>{t("Članarina ne daje oznaku provjere ni Halal oznaku.")}</p>
    </div>
  );
}
