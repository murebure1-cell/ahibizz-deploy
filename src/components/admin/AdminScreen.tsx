"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";
import { type AdminBack, adminMenu, adminPlace } from "../../lib/admin-navigation";
import { groupDigits } from "../../lib/admin-overview";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { PanelCrumb, PanelHead, PanelSegment, panel } from "../ui/Panel";
import { useAdminShell } from "./AdminShell";
import type { Resource } from "./admin-data";

/** The way back to a list, which opens as it was left: the same filter, search and page. */
export function AdminCrumb({ href, label }: AdminBack) {
  const { asLeft } = useAdminShell();
  return <PanelCrumb href={asLeft(href)}>{label}</PanelCrumb>;
}

/**
 * The head of an administration screen, as drawn. A part of a menu item carries the item's name
 * and the segment with all its parts, the open one lit; a page under it (`back`) carries its own
 * title and the way back.
 */
export function AdminHead({
  title,
  lead,
  back,
  children,
}: {
  title?: string;
  lead?: ReactNode;
  back?: AdminBack;
  children?: ReactNode;
}) {
  const place = adminPlace(
    usePathname() ?? "",
    new URLSearchParams(useSearchParams()?.toString() ?? ""),
  );
  const { now } = useAdminShell();
  const segment = useRef<HTMLElement>(null);
  const part = place?.part;
  // On a phone the parts scroll sideways: the open one comes into view, and the page stays still.
  useEffect(() => {
    const row = segment.current;
    const open = part && row?.querySelector('[aria-current="page"]')?.getBoundingClientRect();
    if (!row || !open) return;
    const seen = row.getBoundingClientRect();
    row.scrollLeft += open.left + open.width / 2 - (seen.left + seen.width / 2);
  }, [part]);
  if (back)
    return (
      <>
        <AdminCrumb {...back} />
        <PanelHead title={title} lead={lead} size="md">
          {children}
        </PanelHead>
      </>
    );
  const item = adminMenu.find((entry) => entry.id === place?.item);
  return (
    <>
      <PanelHead title={title ?? item?.label} lead={lead}>
        {children}
      </PanelHead>
      {item && item.parts.length > 0 && (
        <PanelSegment
          ref={segment}
          label={`Dijelovi: ${item.label}`}
          parts={item.parts.map((entry) => ({
            label: entry.label,
            href: entry.href,
            current: entry.href === part,
            count: now
              ? entry.list
                ? now.lists[entry.list]
                : entry.queues?.reduce((sum, id) => sum + now.counts[id], 0)
              : null,
          }))}
        />
      )}
    </>
  );
}

/** A whole page of the administration in its frame: the head, then what the page holds. */
export function AdminScreen({
  children,
  tools,
  design,
  ...head
}: {
  title?: string;
  lead?: ReactNode;
  back?: AdminBack;
  tools?: ReactNode;
  design?: string;
  children: ReactNode;
}) {
  return (
    <main id="glavni-sadrzaj" className={panel.page} data-design={design}>
      <AdminHead {...head}>{tools}</AdminHead>
      {children}
    </main>
  );
}

/** What a page says while the server cannot tell who asks (the database, most likely). */
export function AdminUnavailable(head: { title?: string; back?: AdminBack }) {
  return (
    <AdminScreen {...head}>
      <p className={panel.error} role="alert">
        Administracija trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.
      </p>
    </AdminScreen>
  );
}

/** The first load of a screen and a failed one, said the same way on all of them. */
export function AdminState({ of, rows }: { of: Resource<unknown>; rows?: 1 | 2 | 3 | 4 | 5 }) {
  if (of.error)
    return (
      <p className={panel.error} role="alert">
        {of.error}
        <button type="button" onClick={of.reload}>
          Učitaj ponovo
        </button>
      </p>
    );
  return of.data ? null : <LoadingSkeleton label="Učitavanje…" rows={rows} />;
}

/** "1–30 od 412" and the two steps through a long list; nothing when it fits on one page. */
export function AdminPager({
  page,
  size,
  total,
  onPage,
}: {
  page: number;
  size: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (total <= size && page === 1) return null;
  const first = (page - 1) * size + 1;
  function turn(to: number) {
    onPage(to);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  return (
    <nav className={panel.pager} aria-label="Stranice">
      <span>
        {total >= first ? `${first}–${Math.min(page * size, total)} od ${groupDigits(total)}` : ""}
      </span>
      <span>
        <button
          type="button"
          className={panel.quiet}
          disabled={page === 1}
          onClick={() => turn(page - 1)}
        >
          Prethodna
        </button>
        <button
          type="button"
          className={panel.quiet}
          disabled={page * size >= total}
          onClick={() => turn(page + 1)}
        >
          Sljedeća
        </button>
      </span>
    </nav>
  );
}
