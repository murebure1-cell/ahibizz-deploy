import styles from "./loading-skeleton.module.css";

const rowKeys = ["first", "second", "third", "fourth", "fifth"] as const;

/**
 * Placeholder rows shaped like the content that is loading. The label is hidden text inside the
 * status, so screen readers announce it (a live region reads content, not its aria-label).
 */
export function LoadingSkeleton({ label, rows = 3 }: { label: string; rows?: 1 | 2 | 3 | 4 | 5 }) {
  return (
    <div className={styles.skeleton} role="status">
      <span className={styles.label}>{label}</span>
      {rowKeys.slice(0, rows).map((key) => (
        <div key={key} className={styles.row} aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}
