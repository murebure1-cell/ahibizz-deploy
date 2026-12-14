import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "../Icon";
import { rowStyles } from "../ui/Rows";
import screen from "./screen.module.css";

/**
 * One row of the account's lists, the shared Row (ui/Rows): an icon, a title with an optional
 * second line, a value and the chevron, a hairline between.
 */
export function ListRow(props: {
  icon?: IconName;
  title: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  end?: ReactNode;
  tone?: "danger";
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const { icon, title, sub, value, end, tone, href, onClick, disabled } = props;
  const glyph = icon ? <Icon name={icon} className={rowStyles.icon} /> : null;
  const leads = href !== undefined || onClick !== undefined;
  const inner = (
    <>
      {glyph}
      <span className={rowStyles.text}>
        <span className={rowStyles.title}>{title}</span>
        {sub && <span className={rowStyles.sub}>{sub}</span>}
      </span>
      {value !== undefined && value !== null && value !== "" && (
        <span className={rowStyles.value}>{value}</span>
      )}
      {end ?? (leads && <Icon name="chevron" className={rowStyles.chevron} />)}
    </>
  );
  const shared = { className: rowStyles.row, "data-two": sub ? "" : undefined, "data-tone": tone };
  if (href !== undefined)
    return (
      <Link {...shared} href={href} prefetch={false} onClick={onClick}>
        {inner}
      </Link>
    );
  if (onClick !== undefined)
    return (
      <button {...shared} type="button" disabled={disabled} onClick={onClick}>
        {inner}
      </button>
    );
  return <div {...shared}>{inner}</div>;
}

/** A list of rows, with the large section title above it when it has one. */
export function ListGroup({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className ?? screen.listSection} aria-label={title}>
      {title && <h2>{title}</h2>}
      <div className={rowStyles.card}>{children}</div>
    </section>
  );
}
