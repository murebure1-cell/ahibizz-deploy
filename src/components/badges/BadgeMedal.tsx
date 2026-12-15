import type { BadgeMetal } from "../../lib/badges";
import styles from "./badges.module.css";

/** A badge as a small medal (board "Bedževi", 2026-12-07); a badge not yet earned is a dashed ring. */
export function BadgeMedal({
  metal,
  icon,
  size = "md",
  locked = false,
}: {
  metal: BadgeMetal;
  icon: string;
  size?: "sm" | "md" | "lg";
  locked?: boolean;
}) {
  return (
    <span
      className={styles.medal}
      data-metal={locked ? undefined : metal}
      data-size={size}
      data-locked={locked || undefined}
      aria-hidden="true"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={icon} />
      </svg>
    </span>
  );
}

/** A badge's mark in a rounded tile, as on the "Bedževi" screen (canvas NalogApp, 2026-12-14). */
export function BadgeMark({ icon }: { icon: string }) {
  return (
    <span className={styles.mark} aria-hidden="true">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={icon} />
      </svg>
    </span>
  );
}
