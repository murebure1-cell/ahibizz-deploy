import Link from "next/link";
import type { ReactNode } from "react";
import { emptyStateStyles } from "./EmptyState";
import { Icon } from "./Icon";
import styles from "./status-screen.module.css";
import { rowStyles as rows } from "./ui/Rows";

/**
 * A fault or a missing page in the iPhone look (canvas OstaloApp, e_greska and e_404): the bar
 * with the way home, then the quiet AhiBizz sign as on an
 * empty screen, a title, one sentence and the ways on. Used
 * by the error, global error and "not found" pages; it has no state, so it is drawn on the
 * server and inside client error boundaries alike.
 */
export function StatusScreen({
  tone = "neutral",
  icon,
  title,
  text,
  home,
  homeLabel,
  children,
}: {
  /** "danger": a fault, drawn in the warning colours. */
  tone?: "neutral" | "danger";
  icon: ReactNode;
  title: string;
  text: string;
  /** Where the way back leads. */
  home: string;
  /** The way back's visible name. */
  homeLabel: string;
  /** The actions, drawn with statusActionClass. */
  children: ReactNode;
}) {
  return (
    <main id="glavni-sadrzaj" className={styles.screen}>
      <header className={rows.bar}>
        <Link href={home} className={rows.back}>
          <Icon name="chevron" />
          <span className={rows.backText}>{homeLabel}</span>
        </Link>
      </header>
      <div className={styles.body}>
        <span
          className={
            tone === "danger" ? `${emptyStateStyles.icon} ${styles.danger}` : emptyStateStyles.icon
          }
          aria-hidden="true"
        >
          {icon}
        </span>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.text}>{text}</p>
        <div className={styles.actions}>{children}</div>
      </div>
    </main>
  );
}

export const statusActionClass = { primary: styles.primary, secondary: styles.secondary };

/** The warning triangle of e_greska (the icon set has no warning sign). */
export function WarningIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3 22 21H2Z" />
      <path d="M12 10v5" />
      <path d="M12 18h.01" />
    </svg>
  );
}

/** The compass of e_404 (the icon set has none). */
export function CompassIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5Z" />
    </svg>
  );
}
