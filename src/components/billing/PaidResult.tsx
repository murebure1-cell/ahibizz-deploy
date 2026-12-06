import Link from "next/link";
import { billingPrice } from "../../lib/billing-theme";
import type { Translate } from "../../lib/i18n/translate";
import { type PackageId, packageMonthlyPrice, packageName } from "../../lib/packages";
import { Icon } from "../Icon";
import styles from "./billing.module.css";

/**
 * "Plaćeno" (boards WebPlaceno / MWebPlaceno): the package is active. The price is the catalogue
 * price in marks with the euros actually charged; an order with nothing charged (Basic bought
 * with free days left) names no amount.
 */
export function PaidResult({
  package: pkg,
  paidEurCents,
  t,
}: {
  package: PackageId;
  paidEurCents: number | null;
  t: Translate;
}) {
  return (
    <div className={styles.result}>
      <span className={styles.mark} aria-hidden="true">
        <Icon name="check" />
      </span>
      <h1 className={styles.title}>{t("Paket {name} je aktivan", { name: packageName(pkg) })}</h1>
      <p className={styles.resultText}>
        {paidEurCents
          ? t("Plaćeno {price}. Račun je poslan na email. Paket se već vidi u aplikaciji.", {
              price: billingPrice(packageMonthlyPrice(pkg), paidEurCents),
            })
          : // Nothing was charged (Basic bought with free days left), so there is no invoice.
            t("Paket se već vidi u aplikaciji.")}
      </p>
      <div className={styles.actions}>
        <Link className="button button-primary" href="/">
          {t("Otvori AhiBizz")}
        </Link>
        <Link className={`button ${styles.outline}`} href="/naplata">
          {t("Moj paket")}
        </Link>
      </div>
    </div>
  );
}
