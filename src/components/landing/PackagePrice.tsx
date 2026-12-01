"use client";

import { localNumber } from "../../lib/number-format";
import { useI18n } from "../i18n/LocaleProvider";
import { CountUp } from "../ui/CountUp";

/**
 * A package's monthly price that counts up once when the packages come into view (WebPocetna
 * "cijene se zarolaju"). The server and assistive technology get the final price; under reduced
 * motion it simply stands there.
 */
export function PackagePrice({ amount, className }: { amount: number; className?: string }) {
  const { t, locale } = useI18n();
  return (
    <CountUp
      className={className}
      value={amount}
      duration={900}
      format={(value) =>
        t("{amount} KM", {
          amount: localNumber(locale, value, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
        })
      }
    />
  );
}
