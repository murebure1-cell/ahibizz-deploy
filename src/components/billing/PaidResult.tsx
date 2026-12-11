import Link from "next/link";
import type { CSSProperties } from "react";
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
    // The success motion as drawn (AnimUspjeh, motion.css): ring, the check drawn, words in order.
    <div className={styles.result} data-success="" data-screen-bar="">
      <span className={styles.mark} data-success-ring="" aria-hidden="true">
        <span data-success-check="">
          <Icon name="check" />
        </span>
      </span>
      <h1 className={styles.title} data-success-part="" style={{ "--i": 0 } as CSSProperties}>
        {t("Članarina {name} je aktivna", { name: packageName(pkg) })}
      </h1>
      <p className={styles.resultText} data-success-part="" style={{ "--i": 1 } as CSSProperties}>
        {paidEurCents
          ? t("Plaćeno {price}. Račun je poslan na email. Članarina se već vidi u aplikaciji.", {
              price: billingPrice(packageMonthlyPrice(pkg), paidEurCents),
            })
          : // Nothing was charged (Basic bought with free days left), so there is no invoice.
            t("Članarina se već vidi u aplikaciji.")}
      </p>
      <p className={styles.resultFine} data-success-part="" style={{ "--i": 2 } as CSSProperties}>
        {t("Članarina ne daje oznaku provjere ni Halal oznaku.")}
      </p>
      {/* "Moja članarina" is the way on, as drawn; the app itself stays a step away. */}
      <div className={styles.actions} data-success-part="" style={{ "--i": 3 } as CSSProperties}>
        <Link className="button button-primary" href="/naplata">
          {t("Moja članarina")}
        </Link>
        <Link className={`button ${styles.outline}`} href="/">
          {t("Otvori AhiBizz")}
        </Link>
      </div>
    </div>
  );
}
