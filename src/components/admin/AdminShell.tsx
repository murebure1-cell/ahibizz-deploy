"use client";

import Link from "next/link";
import { type ReactNode, useRef, useState } from "react";
import {
  type AdminMenuItem,
  type AdminSection,
  adminSectionPath,
  contentPaths,
} from "../../lib/admin-navigation";
import { AccountSwitch } from "../account/AccountSwitch";
import { Icon, type IconName } from "../Icon";
import { Pulse } from "./admin-motion";
import styles from "./admin-shell.module.css";

type Item = { id: AdminMenuItem; target: AdminSection; label: string; sub: string; icon: IconName };
const items: Item[] = [
  { id: "today", target: "today", label: "Danas", sub: "Šta čeka tebe", icon: "home" },
  { id: "members", target: "accounts", label: "Članovi", sub: "Svi nalozi", icon: "people" },
  {
    id: "numbers",
    target: "memberships",
    label: "Članarine i brojke",
    sub: "Članarine i statistika",
    icon: "chart",
  },
  {
    id: "businesses",
    target: "businesses",
    label: "Djelatnosti",
    sub: "Pregled, kategorije, mapa, uvoz",
    icon: "shop",
  },
  {
    id: "rules",
    target: "rules",
    label: "Prijave i pravila",
    sub: "Nalazi, recenzije, inspektori",
    icon: "shield",
  },
  {
    id: "content",
    target: "content",
    label: "Sadržaj",
    sub: "Reels, blog, recenzije",
    icon: "play",
  },
  {
    id: "system",
    target: "system",
    label: "Alati",
    sub: "Mailovi, otvaranje, investitori",
    icon: "sliders",
  },
];

/** The content editing (CMS) has its own short sidebar, as drawn on "Računar" (2026-12-16). */
const contentItems = [
  { href: contentPaths.home, name: "Pregled" },
  { href: contentPaths.articles, name: "Članci" },
  { href: contentPaths.categories, name: "Kategorije" },
  { href: contentPaths.design, name: "Izgled naslovne" },
];

/**
 * The wide web administration: one sidebar with seven items in the drawn order, the open count and the alerts on
 * Danas, and the switch back to the personal profile. On a phone the menu folds
 * under one button.
 */
export function AdminShell({
  accountId,
  name,
  current,
  decisions,
  alerts,
  onNavigate,
  tools,
  contentPath,
  children,
}: {
  accountId: string;
  name: string;
  current: AdminMenuItem;
  decisions: number | null;
  alerts: number | null;
  onNavigate: (section: AdminSection) => void;
  /** Around a tool page: the sidebar is only for a computer, the phone keeps the page as it is. */
  tools?: boolean;
  /** Under /sadrzaj: the content's own top bar and sidebar, this path lit. */
  contentPath?: string;
  children: ReactNode;
}) {
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  function go(section: AdminSection) {
    onNavigate(section);
    if (open && toggle.current?.getClientRects().length)
      toggle.current.focus({ preventScroll: true });
    setOpen(false);
  }
  return (
    <div className={styles.layout} data-admin-shell="" data-admin-tools={tools || undefined}>
      {/* On a computer the administration has its own top bar in place of the site's header. */}
      <header className={styles.topbar}>
        <span className={styles.brand}>
          <Link href="/" className={styles.logo} aria-label="AhiBizz">
            <b>ahi</b>bizz<b>.</b>
          </Link>
          <span className={styles.area}>{contentPath ? "Sadržaj" : "Administracija"}</span>
        </span>
        <span className={styles.topEnd}>
          {contentPath ? (
            <Link href="/administracija" className={styles.pill}>
              Administracija
            </Link>
          ) : (
            <>
              <span className={styles.topName}>{name}</span>
              <AccountSwitch currentId={accountId} pillClassName={styles.pill} />
            </>
          )}
        </span>
      </header>
      <aside className={styles.sidebar}>
        <div className={styles.identity}>
          <span aria-hidden="true">
            <Icon name="shield" />
          </span>
          <span>
            <strong>{name}</strong>
            <small>Nalog za odluke</small>
          </span>
        </div>
        <button
          ref={toggle}
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls="admin-menu"
          onClick={() => setOpen(!open)}
        >
          <Icon name="menu" /> Meni
          {alerts ? <span className={styles.toggleCount}>{alerts}</span> : null}
        </button>
        {contentPath ? (
          <nav id="admin-menu" aria-label="Sadržaj" data-open={open} className={styles.nav}>
            {contentItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={contentPath === item.href ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                <span className={styles.itemText}>
                  <span>{item.name}</span>
                </span>
              </Link>
            ))}
          </nav>
        ) : (
          <nav id="admin-menu" aria-label="Administracija" data-open={open} className={styles.nav}>
            {items.map((item) => (
              <a
                key={item.id}
                href={adminSectionPath(item.target)}
                aria-current={current === item.id ? "page" : undefined}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
                    return;
                  event.preventDefault();
                  go(item.target);
                }}
              >
                <Icon name={item.icon} />
                <span className={styles.itemText}>
                  <span>{item.label}</span>
                  <small>{item.sub}</small>
                </span>
                {item.id === "today" && decisions ? (
                  <span className={styles.count}>
                    {decisions}
                    <span className={styles.srOnly}> čeka</span>
                  </span>
                ) : null}
                {item.id === "today" && alerts ? (
                  <span className={styles.alertCount}>
                    <Pulse tone="danger" label={`${alerts}`} />
                  </span>
                ) : null}
              </a>
            ))}
          </nav>
        )}
        <div className={styles.foot}>
          <AccountSwitch currentId={accountId} buttonClassName={styles.switch} />
        </div>
      </aside>
      <div id="admin-content" className={styles.content}>
        {children}
      </div>
    </div>
  );
}

/** The bell over each screen: how many alerts wait, and a way to them. */
export function AdminBell({ count, onOpen }: { count: number | null; onOpen: () => void }) {
  return (
    <button
      type="button"
      className={styles.bell}
      onClick={onOpen}
      aria-label={count ? `Upozorenja: ${count}` : "Upozorenja"}
    >
      <Icon name="bell" />
      {count ? (
        <span className={styles.bellCount} aria-hidden="true">
          <span data-admin-anim="ping" className={styles.bellRing} />
          {count}
        </span>
      ) : null}
    </button>
  );
}
