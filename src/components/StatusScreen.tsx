import Link from "next/link";
import type { ReactNode } from "react";
import { AhiLogo } from "./brand/AhiLogo";
import styles from "./status-screen.module.css";

/**
 * The calm full screen of the boards Greska and Greska404: the logo, an icon in a bubble, a title,
 * one sentence and two ways on. Used by the error, global error and "not found" pages; it has no
 * state, so it is drawn on the server and inside client error boundaries alike.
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
  tone?: "neutral" | "danger";
  icon: ReactNode;
  title: string;
  text: string;
  /** Where the logo leads. */
  home: string;
  homeLabel: string;
  /** The actions, drawn with statusActionClass. */
  children: ReactNode;
}) {
  return (
    <main id="glavni-sadrzaj" className={styles.screen}>
      <div className={styles.body}>
        <Link href={home} className={styles.logo} aria-label={homeLabel}>
          <AhiLogo decorative />
        </Link>
        <span
          className={tone === "danger" ? `${styles.bubble} ${styles.danger}` : styles.bubble}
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

/** The warning triangle of the board Greska (the icon set has no warning sign). */
export function WarningIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 4 3 20h18Z" />
      <path d="M12 10v5" />
      <path d="M12 17.5v.5" />
    </svg>
  );
}
