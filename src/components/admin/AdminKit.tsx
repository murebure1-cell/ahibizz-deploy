"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  type AdminGroup,
  adminCountsShown,
  adminGroupOf,
  noAdminCounts,
  subscribeAdminCounts,
} from "../../lib/admin-tabs";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import kit from "./kit.module.css";

/**
 * The administration's parts in the fifth redesign (prototype v5/administracija.html): the page,
 * its head, the group's sub-tabs, filter pills, search, notes, chips, empty and error states and
 * the side panel. Every screen of the administration and the content is built from these.
 */
export { kit };

export type Tone = "ok" | "wait" | "error";

export function AdminPage({
  children,
  label,
  className,
  design,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
  /** data-design, which the design checks look for. */
  design?: string;
}) {
  return (
    <main
      id="glavni-sadrzaj"
      className={className ? `${kit.page} ${className}` : kit.page}
      aria-label={label}
      data-design={design}
    >
      <div className={kit.enter}>{children}</div>
    </main>
  );
}

/** The page's head (Airbnb: a big title, one line under it, actions on the right). */
export function AdminHead({
  title,
  description,
  kicker,
  backHref,
  backLabel,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  kicker?: ReactNode;
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
}) {
  const t = useT();
  return (
    <div className={kit.head}>
      {backHref && (
        <Link
          href={backHref}
          prefetch={false}
          className={kit.back}
          aria-label={backLabel ?? t("Nazad")}
        >
          <Icon name="arrow" />
        </Link>
      )}
      <div className={kit.headText}>
        {kicker && <span className={kit.kicker}>{kicker}</span>}
        <h1 id="naslov-stranice" tabIndex={-1} data-design="admin-heading">
          {title}
        </h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className={kit.headActions}>{actions}</div>}
    </div>
  );
}

// Where the line under the sub-tabs stood on the last page of each group, so it slides from there.
const lastLine = new Map<string, { left: number; width: number }>();

/**
 * The sub-tabs of one group (Airbnb „Rezervacije”): the line slides to the chosen one. A group of
 * one page (Članovi) has none; Odluke and Upozorenja show their counts while Danas knows them.
 */
export function AdminSubTabs({ group, current }: { group: AdminGroup; current: string | null }) {
  const t = useT();
  const counts = useSyncExternalStore(subscribeAdminCounts, adminCountsShown, () => noAdminCounts);
  const nav = useRef<HTMLElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the line moves when the chosen tab changes.
  useLayoutEffect(() => {
    const bar = nav.current;
    const mark = line.current;
    if (!bar || !mark) return;
    const place = (animate: boolean) => {
      const chosen = bar.querySelector<HTMLElement>('[aria-current="page"]');
      if (!chosen) {
        mark.style.width = "0";
        return;
      }
      const to = { left: chosen.offsetLeft, width: chosen.offsetWidth };
      const from = animate ? lastLine.get(group.id) : undefined;
      mark.style.transition = "none";
      if (from) {
        mark.style.width = `${from.width}px`;
        mark.style.transform = `translateX(${from.left}px)`;
        void mark.offsetWidth;
        mark.style.transition = "";
      }
      mark.style.width = `${to.width}px`;
      mark.style.transform = `translateX(${to.left}px)`;
      if (!from) {
        void mark.offsetWidth;
        mark.style.transition = "";
      }
      lastLine.set(group.id, to);
      const start = to.left - 16;
      const end = to.left + to.width + 16;
      if (start < bar.scrollLeft) bar.scrollLeft = start;
      else if (end > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = end - bar.clientWidth;
    };
    place(true);
    const resized = () => place(false);
    window.addEventListener("resize", resized);
    document.fonts?.ready.then(resized).catch(() => undefined);
    return () => window.removeEventListener("resize", resized);
  }, [group.id, current]);
  if (group.items.length < 2) return null;
  return (
    <nav ref={nav} className={kit.subtabs} aria-label={t(group.title)}>
      {group.items.map((item) => {
        const count = item.count ? counts[item.count] : null;
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            aria-current={item.href === current ? "page" : undefined}
          >
            {t(item.label)}
            {count ? <b className={kit.subtabsCount}>{count > 99 ? "99+" : count}</b> : null}
          </Link>
        );
      })}
      <span ref={line} className={kit.subtabsLine} aria-hidden="true" />
    </nav>
  );
}

/** The head of the group this address belongs to, with its sub-tabs (nothing outside a group). */
export function AdminGroupHead({ actions }: { actions?: ReactNode }) {
  const t = useT();
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const found = adminGroupOf(pathname, new URLSearchParams(params?.toString() ?? ""));
  if (!found) return null;
  return (
    <>
      <AdminHead
        title={t(found.group.title)}
        description={t(found.group.description)}
        actions={actions}
      />
      <AdminSubTabs group={found.group} current={found.current} />
    </>
  );
}

/**
 * One screen of the administration or the content: a list screen carries its group's head and
 * sub-tabs (prototype "glava" and "podkartice"); a detail screen its own title, the group above it
 * and a way back. A screen in no group has its own head.
 */
export function AdminScreen({
  title,
  description,
  backHref,
  backLabel,
  actions,
  detail = false,
  design,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
  detail?: boolean;
  design?: string;
  children: ReactNode;
}) {
  const t = useT();
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const found = adminGroupOf(pathname, new URLSearchParams(params?.toString() ?? ""));
  return (
    <AdminPage design={design}>
      {found && !detail ? (
        <>
          <AdminHead
            title={t(found.group.title)}
            description={t(found.group.description)}
            actions={
              actions ??
              (found.group.action && (
                <Link href={found.group.action.href} className="button button-ink">
                  <Icon name={found.group.action.icon} aria-hidden="true" />
                  {t(found.group.action.label)}
                </Link>
              ))
            }
          />
          <AdminSubTabs group={found.group} current={found.current} />
        </>
      ) : (
        <AdminHead
          title={title}
          description={description}
          kicker={found && detail ? t(found.group.title) : undefined}
          backHref={detail ? backHref : undefined}
          backLabel={backLabel}
          actions={actions}
        />
      )}
      {children}
    </AdminPage>
  );
}

export type PillItem<T extends string> = { id: T; label: string; count?: number | null };

/** Filter pills (Airbnb: the chosen one is ink, its background slides to the next). */
export function Pills<T extends string>({
  label,
  items,
  value,
  onChange,
  row = false,
}: {
  label: string;
  items: readonly PillItem<T>[];
  value: T;
  onChange: (value: T) => void;
  row?: boolean;
}) {
  const group = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const place = useCallback(() => {
    const box = group.current;
    const mark = thumb.current;
    if (!box || !mark) return;
    const chosen = box.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!chosen) {
      mark.style.width = "0";
      return;
    }
    if (!placed.current) mark.style.transition = "none";
    mark.style.width = `${chosen.offsetWidth}px`;
    mark.style.height = `${chosen.offsetHeight}px`;
    mark.style.transform = `translate(${chosen.offsetLeft}px, ${chosen.offsetTop}px)`;
    if (!placed.current) {
      void mark.offsetWidth;
      mark.style.transition = "";
      placed.current = true;
    }
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the thumb follows the value and the counts.
  useLayoutEffect(() => place(), [place, value, items]);
  useEffect(() => {
    window.addEventListener("resize", place);
    document.fonts?.ready.then(place).catch(() => undefined);
    return () => window.removeEventListener("resize", place);
  }, [place]);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot carry the sliding thumb's flex row.
    <div
      ref={group}
      className={kit.pills}
      role="group"
      aria-label={label}
      data-thumb=""
      data-row={row || undefined}
    >
      <span ref={thumb} className={kit.pillsThumb} aria-hidden="true" />
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={kit.pill}
          aria-pressed={item.id === value}
          onClick={() => item.id !== value && onChange(item.id)}
        >
          {item.label}
          {item.count != null && <b>{item.count}</b>}
        </button>
      ))}
    </div>
  );
}

export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
}) {
  return (
    <label className={kit.search}>
      <span className={kit.sr}>{label}</span>
      <Icon name="search" aria-hidden="true" />
      <input
        className={kit.input}
        type="search"
        value={value}
        placeholder={placeholder ?? label}
        maxLength={maxLength}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function Note({
  tone,
  icon = "info",
  children,
  role,
}: {
  tone?: Tone;
  icon?: IconName;
  children: ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <div className={kit.note} data-tone={tone} role={role}>
      <Icon name={icon} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function Chip({
  tone,
  icon,
  children,
}: {
  tone?: Tone;
  icon?: IconName;
  children: ReactNode;
}) {
  return (
    <span className={kit.chip} data-tone={tone}>
      {icon && <Icon name={icon} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function State({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={kit.state} data-tone={tone}>
      {children}
    </span>
  );
}

export type KindId = "account" | "business" | "reel" | "report" | "investor" | "sponsored";
export function Kind({ kind, children }: { kind: KindId; children: ReactNode }) {
  return (
    <span className={kit.kind} data-kind={kind}>
      {children}
    </span>
  );
}

/** "upravo", "prije 5 h", "jučer", "prije 9 dana": how long ago, as the prototype reads it. */
export function useAgo() {
  const t = useT();
  return (since: string, now: number) => {
    const hours = Math.max(0, Math.floor((now - Date.parse(since)) / 3_600_000));
    if (hours < 1) return t("upravo");
    if (hours < 24) return t("prije {n} h", { n: hours });
    const days = Math.floor(hours / 24);
    if (days === 1) return t("jučer");
    return t(
      bosnianForm(days, msg("prije {n} dan"), msg("prije {n} dana"), msg("prije {n} dana")),
      {
        n: days,
      },
    );
  };
}

export function initials(name: string): string {
  const parts = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const letters =
    parts.length > 1 ? `${parts[0]?.[0]}${parts.at(-1)?.[0]}` : (parts[0] ?? "").slice(0, 2);
  return letters.toUpperCase() || "?";
}

export function Avatar({ name, src, size }: { name: string; src?: string | null; size?: number }) {
  const style: CSSProperties | undefined = size ? { width: size, height: size } : undefined;
  return (
    <span className={kit.avatar} style={style} aria-hidden="true">
      {/* biome-ignore lint/performance/noImgElement: the administration's small avatars. */}
      {src ? <img src={src} alt="" /> : initials(name)}
    </span>
  );
}

export function Empty({
  icon = "check",
  title,
  text,
  action,
  heading = "h2",
}: {
  icon?: IconName;
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
  heading?: "h2" | "h3";
}) {
  const Heading = heading;
  return (
    <div className={kit.empty}>
      <span className={kit.mark} aria-hidden="true">
        <Icon name={icon} />
      </span>
      <Heading>{title}</Heading>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function ErrorBox({
  title,
  text,
  onRetry,
  retryLabel,
}: {
  title?: ReactNode;
  text?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  const t = useT();
  return (
    <div className={kit.errorBox} role="alert">
      <span aria-hidden="true">!</span>
      <div>
        <b>{title ?? t("Nešto nije u redu.")}</b>
        <p>{text ?? t("Podaci se nisu učitali. Provjeri vezu i pokušaj ponovo.")}</p>
        {onRetry && (
          <button type="button" className="button button-small" onClick={onRetry}>
            {retryLabel ?? t("Pokušaj ponovo")}
          </button>
        )}
      </div>
    </div>
  );
}

export function SkeletonRows({ count = 5 }: { count?: number }) {
  const t = useT();
  return (
    <div aria-busy="true">
      <span className={kit.sr}>{t("Učitavanje…")}</span>
      {Array.from({ length: count }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders without identity.
        <div key={index} className={kit.skeletonRow} aria-hidden="true">
          <span className={kit.skeleton} />
          <div>
            <span
              className={kit.skeleton}
              style={{ height: 14, width: `${40 + ((index * 17) % 30)}%` }}
            />
            <span
              className={kit.skeleton}
              style={{ height: 12, width: `${25 + ((index * 11) % 20)}%` }}
            />
          </div>
          <span className={kit.skeleton} />
        </div>
      ))}
    </div>
  );
}

/**
 * The detail beside a table (Airbnb calendar: it slides in from the side on a computer and
 * rises as a sheet on a phone). Escape and the X close it; the previous and next arrows walk
 * the list. The page stays usable beside it on a computer.
 */
export function SidePanel({
  open,
  label,
  onClose,
  onPrevious,
  onNext,
  children,
  footer,
}: {
  open: boolean;
  label?: ReactNode;
  onClose: () => void;
  onPrevious?: (() => void) | null;
  onNext?: (() => void) | null;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const t = useT();
  const panel = useRef<HTMLElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const heading = useId();
  const closing = useRef(onClose);
  closing.current = onClose;
  // In the body, so no moving ancestor holds it; under the header while the header shows.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => setHost(document.body), []);
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const header = document.querySelector("header");
      setTop(header ? Math.max(0, Math.round(header.getBoundingClientRect().bottom)) : 0);
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      const title = panel.current?.querySelector<HTMLElement>("h2");
      if (title && !title.hasAttribute("tabindex")) title.tabIndex = -1;
      title?.focus({ preventScroll: true });
    }, 30);
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") closing.current();
    };
    document.addEventListener("keydown", key);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", key);
      returnTo.current?.focus?.({ preventScroll: true });
    };
  }, [open]);
  if (!host) return null;
  return createPortal(
    // The layer clips the closed panel, so the page never scrolls sideways to it.
    <div
      className={kit.panelLayer}
      data-open={open || undefined}
      style={top === null ? undefined : ({ "--kit-header": `${top}px` } as CSSProperties)}
    >
      <div
        className={kit.panelScrim}
        data-open={open || undefined}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        ref={panel}
        className={kit.panel}
        data-open={open || undefined}
        role="dialog"
        aria-labelledby={heading}
        aria-hidden={!open}
        inert={!open}
      >
        <div className={kit.panelHead}>
          <span className={kit.panelLabel} id={heading}>
            {label}
          </span>
          {(onPrevious !== undefined || onNext !== undefined) && (
            <span className={kit.panelNav}>
              <button
                type="button"
                data-bare=""
                className={kit.round}
                data-dir="previous"
                disabled={!onPrevious}
                onClick={() => onPrevious?.()}
                aria-label={t("Prethodno")}
              >
                <Icon name="chevron" />
              </button>
              <button
                type="button"
                data-bare=""
                className={kit.round}
                data-dir="next"
                disabled={!onNext}
                onClick={() => onNext?.()}
                aria-label={t("Sljedeće")}
              >
                <Icon name="chevron" />
              </button>
            </span>
          )}
          <button
            type="button"
            className={kit.round}
            data-bare=""
            onClick={onClose}
            aria-label={t("Zatvori")}
            title={`${t("Zatvori")} (Esc)`}
          >
            <Icon name="close" />
          </button>
        </div>
        <div className={kit.panelBody}>{open && <div className={kit.enter}>{children}</div>}</div>
        {open && footer && <div className={kit.panelFoot}>{footer}</div>}
      </aside>
    </div>,
    host,
  );
}

export function Facts({ rows }: { rows: readonly [ReactNode, ReactNode][] }) {
  return (
    <dl className={kit.facts}>
      {rows.map(([name, value], index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the facts keep their order.
        <div key={index}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type TableColumn = { label: string; hidden?: boolean };
export type TableRow = {
  key: string;
  /** The name of the row, for the arrow's label and the phone's first line. */
  name: string;
  first: ReactNode;
  cells: [ReactNode, string][];
  actions?: ReactNode;
  /** Where the row leads when its detail is its own page (a server list has no onOpen). */
  href?: string;
};

/**
 * The administration's table (Airbnb host lists): on a computer a row opens its detail in the side
 * panel; on a phone the head goes and each row is a block with its labels, the name opening it.
 */
export function AdminTable({
  label,
  columns,
  rows,
  selected,
  onOpen,
  busy,
}: {
  label: string;
  columns: TableColumn[];
  rows: TableRow[];
  selected?: string | null;
  onOpen?: (key: string) => void;
  busy?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const linked = !onOpen && rows.some((row) => row.href);
  return (
    <div className={kit.tableWrap}>
      <table className={kit.table} aria-label={label} aria-busy={busy || undefined}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.label} scope="col">
                {column.hidden ? <span className={kit.sr}>{column.label}</span> : column.label}
              </th>
            ))}
            {(onOpen || linked) && (
              <th scope="col">
                <span className={kit.sr}>{t("Otvori")}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              data-open={onOpen || row.href ? "" : undefined}
              aria-selected={onOpen ? selected === row.key : undefined}
              onClick={
                onOpen || row.href
                  ? (event) => {
                      if ((event.target as HTMLElement).closest("a, button, input, select, label"))
                        return;
                      if (onOpen) onOpen(row.key);
                      else if (row.href) router.push(row.href);
                    }
                  : undefined
              }
            >
              <td data-first="">{row.first}</td>
              {row.cells.map(([cell, name], index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the cells keep the columns' order.
                <td key={index} data-l={name || undefined}>
                  {cell}
                </td>
              ))}
              {row.actions !== undefined && <td data-actions="">{row.actions}</td>}
              {onOpen && (
                <td data-arrow="">
                  <button
                    type="button"
                    className={kit.openButton}
                    aria-label={t("Otvori {naziv}", { naziv: row.name })}
                    onClick={() => onOpen(row.key)}
                  >
                    <Icon name="chevron" />
                  </button>
                </td>
              )}
              {linked && (
                <td data-arrow="">
                  {row.href && (
                    <Link
                      href={row.href}
                      prefetch={false}
                      className={kit.openButton}
                      aria-label={t("Otvori {naziv}", { naziv: row.name })}
                    >
                      <Icon name="chevron" />
                    </Link>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A person or a business at the head of a row: the name opens the detail. */
export function Who({
  name,
  sub,
  src,
  onOpen,
  href,
}: {
  name: string;
  sub?: ReactNode;
  src?: string | null;
  onOpen?: () => void;
  href?: string;
}) {
  return (
    <div className={kit.who}>
      <Avatar name={name} src={src} />
      <div className={kit.whoText}>
        <b>
          {onOpen ? (
            <button type="button" onClick={onOpen}>
              <bdi>{name}</bdi>
            </button>
          ) : href ? (
            <Link href={href} prefetch={false}>
              <bdi>{name}</bdi>
            </Link>
          ) : (
            <bdi>{name}</bdi>
          )}
        </b>
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
}
