import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "../Icon";
import { BackLink } from "./BackLink";
import styles from "./rows.module.css";

/** The bar that opens a list screen: a way back, then the screen's name large under it. */
export function ScreenBar({
  title,
  backHref,
  backLabel,
  largeTitle = true,
  children,
}: {
  title: string;
  backHref: string;
  backLabel: string;
  /** False where the screen's own content carries the page's heading (an article). */
  largeTitle?: boolean;
  /** A control at the end of the bar. */
  children?: ReactNode;
}) {
  // iPhone look (2026-12-14): the bar stays on top, clear over the large title and frosted with
  // the small title once the large one has scrolled under it.
  return (
    <>
      <header className={styles.bar} data-screen-bar="">
        <BackLink href={backHref} className={styles.back}>
          <Icon name="chevron" />
          <span className={styles.backText}>{backLabel}</span>
        </BackLink>
        <span className={styles.small} aria-hidden="true">
          {title}
        </span>
        {children}
      </header>
      {largeTitle && <h1 className={styles.large}>{title}</h1>}
    </>
  );
}

/** A named group of rows in one card. */
export function RowGroup({
  title,
  children,
  stagger = false,
}: {
  title?: string;
  children: ReactNode;
  /** Rows of a list that loads rise one after another (motion.css [data-stagger]). */
  stagger?: boolean;
}) {
  return (
    <section className={styles.group} aria-label={title}>
      {title && <h2>{title}</h2>}
      <div className={styles.card} data-stagger={stagger ? "" : undefined}>
        {children}
      </div>
    </section>
  );
}

type RowLook = {
  icon?: IconName;
  title: ReactNode;
  /** A second, quieter line under the title. */
  sub?: ReactNode;
  /** Short text at the end, before the chevron. */
  value?: ReactNode;
  /** Replaces the chevron: a pill, a count, a switch. */
  end?: ReactNode;
  tone?: "danger";
};
type RowTarget =
  | { href: string; onClick?: () => void; current?: boolean }
  | { onClick: () => void; disabled?: boolean; href?: undefined }
  | { href?: undefined; onClick?: undefined };

/** One line of a list card: a link, a button, or plain text when it leads nowhere. */
export function Row(props: RowLook & RowTarget) {
  const { icon, title, sub, value, end, tone } = props;
  const leads = props.href !== undefined || props.onClick !== undefined;
  const inner = (
    <>
      {icon && <Icon name={icon} className={styles.icon} />}
      <span className={styles.text}>
        <span className={styles.title}>{title}</span>
        {sub && <span className={styles.sub}>{sub}</span>}
      </span>
      {value && <span className={styles.value}>{value}</span>}
      {end ?? (leads && <Icon name="chevron" className={styles.chevron} />)}
    </>
  );
  const shared = { className: styles.row, "data-two": sub ? "" : undefined, "data-tone": tone };
  if (props.href !== undefined)
    return (
      <Link
        {...shared}
        href={props.href}
        prefetch={false}
        aria-current={props.current ? "page" : undefined}
        onClick={props.onClick}
        data-vt-step="in"
      >
        {inner}
      </Link>
    );
  if (props.onClick !== undefined)
    return (
      <button {...shared} type="button" disabled={props.disabled} onClick={props.onClick}>
        {inner}
      </button>
    );
  return <div {...shared}>{inner}</div>;
}

/** A small mark at the end of a row: done, waiting, or not available yet. */
export function RowPill({ kind, children }: { kind: "ok" | "wait" | "off"; children: ReactNode }) {
  return (
    <span className={styles.pill} data-kind={kind}>
      {children}
    </span>
  );
}

export const rowStyles = styles;

/** A business-only screen for a member without a business: why it is empty, and the way to one. */
export function NoBusiness({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action: string;
}) {
  return (
    <>
      <div className={styles.infoCard}>
        <h2>{title}</h2>
        <span>{text}</span>
      </div>
      <div className={styles.actions}>
        <Link
          className="button button-primary"
          href="/nalog?odjeljak=djelatnosti&novo=1"
          prefetch={false}
        >
          {action}
        </Link>
      </div>
    </>
  );
}
