import type { ReactNode } from "react";
import { Spinner } from "./Spinner";
import styles from "./send-label.module.css";

/**
 * A sending button's content (AnimUspjeh u-label / u-spin): the label and the ring share one
 * place, so while it sends the label fades out over --motion-swap and the ring fades in where it
 * was, without the button changing size. Screen readers hear `busyLabel` instead of the label.
 */
export function SendLabel({
  busy,
  label,
  busyLabel,
}: {
  busy: boolean;
  label: ReactNode;
  busyLabel: string;
}) {
  return (
    <span className={styles.swap} data-busy={busy}>
      <span className={styles.label} aria-hidden={busy || undefined}>
        {label}
      </span>
      <span className={styles.ring}>
        <Spinner />
      </span>
      <span className={styles.hidden} aria-live="polite">
        {busy ? busyLabel : ""}
      </span>
    </span>
  );
}
