"use client";

import { localNumber } from "../../lib/number-format";
import { useI18n } from "../i18n/LocaleProvider";
import { RollingDigits } from "../ui/RollingDigits";

/**
 * A package's monthly price whose digits roll up once when the packages come into view
 * (AnimWebPaketi), started by LandingReveal. The server and assistive technology get the final
 * price; under reduced motion it simply stands there.
 */
export function PackagePrice({ amount, className }: { amount: number; className?: string }) {
  const { t, locale } = useI18n();
  return (
    <RollingDigits
      className={className}
      text={t("{amount} KM", {
        amount: localNumber(locale, amount, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
      })}
    />
  );
}
