import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { profileInitials } from "../../lib/people";
import { type PhIconData, phCaretLeft, phCaretRight, phMagnifyingGlass } from "../ph-icons";
import styles from "./panel.module.css";

/**
 * The pieces of the administration and of the account's pages on the web, exactly as on the
 * drawings approved on 2026-12-23. They hold no words of their own and no state, so both the
 * server's pages and the browser's screens use them; buttons, tables and fields are the classes
 * of `panel`.
 */
export const panel = styles;

/** A plain duotone icon: a soft fill under the line, in the text's own colour, no tile behind. */
export function Ph({
  icon,
  size = 22,
  className,
}: {
  icon: PhIconData;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={className ? `${styles.ph} ${className}` : styles.ph}
    >
      {icon.soft && <path d={icon.soft} opacity="0.2" />}
      <path d={icon.line} />
    </svg>
  );
}

/** The screen's name, a line under it, and its controls at the end. */
export function PanelHead({
  title,
  lead,
  size = "lg",
  children,
}: {
  title: ReactNode;
  lead?: ReactNode;
  size?: "lg" | "md";
  children?: ReactNode;
}) {
  return (
    <header className={styles.head}>
      <div className={styles.headText}>
        <h1 className={styles.title} data-size={size}>
          {title}
        </h1>
        {lead && <p className={styles.lead}>{lead}</p>}
      </div>
      {children && <div className={styles.tools}>{children}</div>}
    </header>
  );
}

export function PanelCrumb({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} prefetch={false} className={styles.crumb}>
      <Ph icon={phCaretLeft} size={16} />
      {children}
    </Link>
  );
}

export type SegmentPart = { label: string; count?: number | null } & (
  | { href: string; current: boolean }
  | { onSelect: () => void; current: boolean }
);
/** The parts of one screen: links where each has its own address, buttons where it has not. */
export function PanelSegment({
  label,
  parts,
  ref,
}: {
  label: string;
  parts: readonly SegmentPart[];
  ref?: Ref<HTMLElement>;
}) {
  return (
    <nav ref={ref} className={styles.segment} aria-label={label}>
      {parts.map((part) => {
        const inside = (
          <>
            {part.label}
            {part.count ? <span>{part.count}</span> : null}
          </>
        );
        return "href" in part ? (
          <Link
            key={part.label}
            href={part.href}
            prefetch={false}
            aria-current={part.current ? "page" : undefined}
          >
            {inside}
          </Link>
        ) : (
          <button
            key={part.label}
            type="button"
            aria-pressed={part.current}
            onClick={part.onSelect}
          >
            {inside}
          </button>
        );
      })}
    </nav>
  );
}

/** Filters over one list; the chosen one is filled. */
export function PanelChips<Id extends string>({
  label,
  chips,
  value,
  onChange,
}: {
  label: string;
  chips: readonly { id: Id; label: string; count?: number | null }[];
  value: Id | undefined;
  onChange: (id: Id) => void;
}) {
  return (
    <fieldset className={styles.chips}>
      <legend className={styles.srOnly}>{label}</legend>
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          aria-pressed={chip.id === value}
          onClick={() => onChange(chip.id)}
        >
          {chip.label}
          {typeof chip.count === "number" && <span>{chip.count}</span>}
        </button>
      ))}
    </fieldset>
  );
}

export function PanelSearch({
  label,
  placeholder,
  value,
  onChange,
  width = 300,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  width?: number;
}) {
  return (
    <label className={styles.search} style={{ width }}>
      <Ph icon={phMagnifyingGlass} size={20} />
      <span className={styles.srOnly}>{label}</span>
      <input
        type="search"
        placeholder={placeholder}
        value={value}
        maxLength={100}
        autoComplete="off"
        enterKeyHint="search"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/** The figures of a screen in one card, a hairline between them. */
export function PanelFigures({
  label,
  figures,
}: {
  label: string;
  figures: readonly { id: string; label: ReactNode; value: ReactNode; note?: ReactNode }[];
}) {
  return (
    <dl className={styles.figures} aria-label={label}>
      {figures.map((figure) => (
        <div key={figure.id}>
          <dt>{figure.label}</dt>
          <dd>
            <strong>{figure.value}</strong>
            {figure.note && <span>{figure.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A section with its own heading and, beside it, how many it holds. */
export function PanelSection({
  title,
  count,
  end,
  children,
}: {
  title: string;
  count?: number | null;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.section} aria-label={title}>
      <div className={styles.sectionHead}>
        <h2>
          {title}
          {count ? <span>{count}</span> : null}
        </h2>
        {end}
      </div>
      {children}
    </section>
  );
}

/** A grouped list under a small caption, as on the iPhone. */
export function PanelGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className={styles.group} aria-label={title}>
      {title && <h2>{title}</h2>}
      <PanelList>{children}</PanelList>
    </section>
  );
}

/**
 * One card whose rows are parted by hairlines that start under the text. `short`: a phone shows
 * the first four and the last one, which opens the rest; a computer has room for all of them.
 */
export function PanelList({ short, children }: { short?: boolean; children: ReactNode }) {
  return (
    <div className={styles.list} data-short={short || undefined}>
      {children}
    </div>
  );
}

export type PanelTone = "danger" | "warn" | "accent";
type ItemLook = {
  icon?: PhIconData;
  tone?: PanelTone;
  title: ReactNode;
  sub?: ReactNode;
  end?: ReactNode;
  /** A quieter title: the last row of a list that leads to the rest of it. */
  plain?: boolean;
  chevron?: boolean;
  current?: boolean;
};
type ItemTarget =
  | { href?: string; onClick?: undefined }
  | { onClick: () => void; href?: undefined };

/** What a row shows; on its own inside a control that brings its own button (AccountSwitch). */
export function PanelItemBody({
  icon,
  tone,
  title,
  sub,
  end,
  plain,
  chevron,
}: Omit<ItemLook, "current">) {
  return (
    <>
      {icon && (
        <span className={styles.itemIcon} data-tone={tone}>
          <Ph icon={icon} size={24} />
        </span>
      )}
      <span className={styles.itemText}>
        <span className={styles.itemTitle} data-plain={plain || undefined}>
          {title}
        </span>
        {sub && <span className={styles.itemSub}>{sub}</span>}
      </span>
      {end !== undefined && end !== null && end !== "" && end !== false && (
        <span className={styles.itemEnd}>{end}</span>
      )}
      {chevron && <Ph icon={phCaretRight} size={16} className={styles.chevron} />}
    </>
  );
}

/** One row: a link, a button, or plain text when it leads nowhere. */
export function PanelItem({ current, href, onClick, ...look }: ItemLook & ItemTarget) {
  const inside = <PanelItemBody chevron={href !== undefined || onClick !== undefined} {...look} />;
  const shared = { className: styles.item, "data-icon": look.icon ? "" : undefined };
  if (href !== undefined)
    return (
      <Link {...shared} href={href} prefetch={false} aria-current={current ? "true" : undefined}>
        {inside}
      </Link>
    );
  if (onClick !== undefined)
    return (
      <button {...shared} type="button" onClick={onClick} aria-current={current || undefined}>
        {inside}
      </button>
    );
  return <div {...shared}>{inside}</div>;
}

/** A named fact at the end of its row. */
export function PanelFact({
  label,
  tone,
  children,
}: {
  label: string;
  tone?: PanelTone | "gold";
  children: ReactNode;
}) {
  return (
    <div className={styles.fact}>
      <span>{label}</span>
      <strong data-tone={tone}>{children}</strong>
    </div>
  );
}

/** Works or does not: a dot beside the words, never the colour alone. */
export function PanelLight({
  tone = "accent",
  first,
  children,
}: {
  tone?: PanelTone;
  /** The dot before the words, where the words end the line. */
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={styles.light} data-first={first || undefined}>
      {children}
      <i data-tone={tone} aria-hidden="true" />
    </span>
  );
}

/** The initials of a name in a circle; decorative, the name always stands beside it. */
export function PanelFace({ name, size = 38 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className={styles.face}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {profileInitials(name)}
    </span>
  );
}
