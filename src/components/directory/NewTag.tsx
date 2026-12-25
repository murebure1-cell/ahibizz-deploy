"use client";

import { msg } from "../../lib/i18n/translate";
import { useT } from "../i18n/LocaleProvider";
import styles from "./new-tag.module.css";

const months = [
  msg("Kod nas od januara"),
  msg("Kod nas od februara"),
  msg("Kod nas od marta"),
  msg("Kod nas od aprila"),
  msg("Kod nas od maja"),
  msg("Kod nas od juna"),
  msg("Kod nas od jula"),
  msg("Kod nas od augusta"),
  msg("Kod nas od septembra"),
  msg("Kod nas od oktobra"),
  msg("Kod nas od novembra"),
  msg("Kod nas od decembra"),
];
/** "Kod nas od decembra", where a rated business has its stars. */
export const sinceLabel = (since: string) => months[new Date(since).getUTCMonth()] ?? msg("Novo");

/** "Novo" as a shop's tag: it hangs on its string from the edge above it and swings lightly. */
export function NewTag({ className }: { className?: string }) {
  const t = useT();
  return (
    <svg
      className={`${styles.tag}${className ? ` ${className}` : ""}`}
      viewBox="0 0 102 72"
      role="img"
      aria-label={t("Novo")}
    >
      <g className={styles.swing}>
        <g className={styles.label}>
          <path
            fillRule="evenodd"
            d="M18 20.500H88.500a6.500 6.500 0 0 1 6.500 6.500v18a6.500 6.500 0 0 1-6.500 6.500H18a7 7 0 0 1-5.400-2.600L6.700 39.800a6 6 0 0 1 0-7.600l5.900-9.100a7 7 0 0 1 5.400-2.600zM18.500 31.800a4.200 4.200 0 1 0 0 8.400a4.200 4.200 0 0 0 0-8.400z"
          />
          <text x="60" y="42.300" textAnchor="middle">
            {t("Novo")}
          </text>
        </g>
        <path
          className={styles.string}
          d="M17.500 36C14 20 15 10 19.500 1M19.500 36C24 20 24 10 20.500 1"
        />
      </g>
    </svg>
  );
}
