import Link from "next/link";
import type { CSSProperties } from "react";
import { billingPrice } from "../../lib/billing-theme";
import type { Translate } from "../../lib/i18n/translate";
import { type PackageId, packageMonthlyPrice, packageName } from "../../lib/packages";
import { Icon } from "../Icon";
import { rowStyles } from "../ui/Rows";
import { ResultBar } from "./PayParts";
import pay from "./pay.module.css";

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
    <div className={`${rowStyles.screen} ${pay.result}`} data-success="" data-design="paid">
      <ResultBar title={t("Članarina {name} je aktivna", { name: packageName(pkg) })} />
      <div className={pay.empty}>
        <span
          className={`${pay.mark} ${pay.round} ${pay.done}`}
          data-success-ring=""
          aria-hidden="true"
        >
          <span data-success-check="">
            <Icon name="check" />
          </span>
        </span>
        <h1 data-success-part="" style={{ "--i": 0 } as CSSProperties}>
          {t("Članarina {name} je aktivna", { name: packageName(pkg) })}
        </h1>
        <p data-success-part="" style={{ "--i": 1 } as CSSProperties}>
          {paidEurCents
            ? t("Plaćeno {price}. Račun je poslan na email. Članarina se već vidi u aplikaciji.", {
                price: billingPrice(packageMonthlyPrice(pkg), paidEurCents),
              })
            : // Nothing was charged (Basic bought with free days left), so there is no invoice.
              t("Članarina se već vidi u aplikaciji.")}
        </p>
      </div>
      <div className={pay.wide} data-success-part="" style={{ "--i": 2 } as CSSProperties}>
        <Link className="button button-primary" href="/">
          {t("Otvori AhiBizz")}
        </Link>
        <Link className="button" href="/naplata">
          {t("Moja članarina")}
        </Link>
      </div>
    </div>
  );
}
