"use client";

import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./sister-led.module.css";

/**
 * The "Vlasnica je sestra" mark on a card and on a business page. It is the owner's own statement:
 * never drawn as the verification badge or the package mark, and never granted by either.
 */
export function SisterLedPill({ className }: { className?: string }) {
  const t = useT();
  return (
    <span
      className={className ? `${styles.pill} ${className}` : styles.pill}
      data-design="sister-led"
    >
      <Icon name="sister" />
      {t("Vlasnica je sestra")}
    </span>
  );
}
