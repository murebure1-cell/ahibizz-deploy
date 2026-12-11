"use client";

import { type ReactNode, useRef, useState } from "react";
import {
  type AdminMenuItem,
  type AdminSection,
  adminSectionPath,
} from "../../lib/admin-navigation";
import { AccountSwitch } from "../account/AccountSwitch";
import { Icon, type IconName } from "../Icon";
import { Pulse } from "./admin-motion";
import styles from "./admin-shell.module.css";

type Item = { id: AdminMenuItem; target: AdminSection; label: string; sub: string; icon: IconName };
const groups: { title: string | null; items: Item[] }[] = [
  {
    title: null,
    items: [
      {
        id: "today",
        target: "today",
        label: "Pregled",
        sub: "Danas na jednom ekranu",
        icon: "home",
      },
      {
        id: "decisions",
        target: "decisions",
        label: "Odluke",
        sub: "Sve što čeka odobrenje",
        icon: "check",
      },
    ],
  },
  {
    title: "Upravljanje",
    items: [
      {
        id: "people",
        target: "accounts",
        label: "Članovi i djelatnosti",
        sub: "Nalozi, djelatnosti, verifikacije",
        icon: "people",
      },
      {
        id: "content",
        target: "content",
        label: "Sadržaj",
        sub: "Reels, blog, recenzije",
        icon: "play",
      },
      {
        id: "memberships",
        target: "memberships",
        label: "Članarine",
        sub: "Ko ima koju članarinu",
        icon: "layers",
      },
    ],
  },
  {
    title: "Uvid",
    items: [
      {
        id: "statistics",
        target: "statistics",
        label: "Statistika",
        sub: "Posjete, registracije, termini",
        icon: "chart",
      },
      {
        id: "alerts",
        target: "alerts",
        label: "Upozorenja",
        sub: "Čeka, ističe, nedostaje",
        icon: "bell",
      },
    ],
  },
  {
    title: null,
    items: [
      {
        id: "system",
        target: "system",
        label: "Sistem",
        sub: "Mailovi, uvoz, otvaranje, investitori",
        icon: "sliders",
      },
    ],
  },
];

/**
 * The wide web administration: one sidebar with eight items, the open count on Odluke and the
 * alerts on Upozorenja, and the switch back to the personal profile. On a phone the menu folds
 * under one button.
 */
export function AdminShell({
  accountId,
  name,
  current,
  decisions,
  alerts,
  onNavigate,
  children,
}: {
  accountId: string;
  name: string;
  current: AdminMenuItem;
  decisions: number | null;
  alerts: number | null;
  onNavigate: (section: AdminSection) => void;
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
    <div className={styles.layout}>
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
        <nav id="admin-menu" aria-label="Administracija" data-open={open} className={styles.nav}>
          {groups.map((group, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the groups are fixed.
            <div key={index} className={styles.group}>
              {group.title && <span className={styles.groupTitle}>{group.title}</span>}
              {group.items.map((item) => (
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
                  {item.id === "decisions" && decisions ? (
                    <span className={styles.count}>
                      {decisions}
                      <span className={styles.srOnly}> čeka</span>
                    </span>
                  ) : null}
                  {item.id === "alerts" && alerts ? (
                    <span className={styles.alertCount}>
                      <Pulse tone="danger" label={`${alerts}`} />
                    </span>
                  ) : null}
                </a>
              ))}
            </div>
          ))}
        </nav>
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
