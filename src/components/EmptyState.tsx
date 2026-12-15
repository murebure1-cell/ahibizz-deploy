import Link from "next/link";
import styles from "./empty-state.module.css";
import { Icon, type IconName } from "./Icon";

/**
 * An empty screen as drawn (canvas OstaloApp, e_poruke, e_sacuvano, e_termini): an icon in a soft
 * tile, one title, one line that says what to do, and at most one button.
 * The caller passes texts already translated.
 */
export function EmptyState({
  icon,
  title,
  text,
  action,
  heading: Heading = "h2",
}: {
  /** h1 when the empty state is the whole page (a business that is gone); h3 inside a section. */
  heading?: "h1" | "h2" | "h3";
  icon: IconName;
  title: string;
  text?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className={styles.empty}>
      <span className={styles.icon}>
        <Icon name={icon} />
      </span>
      <Heading>{title}</Heading>
      {text && <p>{text}</p>}
      {action && (
        <Link className={styles.action} href={action.href} prefetch={false}>
          {action.label}
        </Link>
      )}
    </div>
  );
}

export const emptyStateStyles = styles;
