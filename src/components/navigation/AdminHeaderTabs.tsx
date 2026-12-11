"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  adminCountsShown,
  adminTabCurrent,
  adminTabs,
  noAdminCounts,
  subscribeAdminCounts,
} from "../../lib/admin-tabs";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { AdminMenuList } from "./AdminMenu";
import { useDismiss } from "./dismiss";
import styles from "./navigation.module.css";

/**
 * The administration's and the content's tabs on a computer (docs/DEFINICIJA.md, part 8): Danas,
 * Odobrenja, Opomene and Sadržaj, then Meni with everything else, in place of the sidebar.
 */
export function AdminHeaderTabs({
  pathname,
  query,
  accountId,
}: {
  pathname: string;
  query: URLSearchParams;
  accountId: string | null;
}) {
  const t = useT();
  const id = useId();
  const counts = useSyncExternalStore(subscribeAdminCounts, adminCountsShown, () => noAdminCounts);
  const current = adminTabCurrent(pathname, query);
  const [open, setOpen] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, area, toggle);
  const address = `${pathname}?${query}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new address closes the menu.
  useEffect(() => close(), [address, close]);
  return (
    <div ref={area} className={styles.adminTabs}>
      <nav className={styles.tabs} aria-label={t("Administracija")}>
        {adminTabs.map((tab) => (
          <Link
            key={tab.id}
            href={tab.href}
            prefetch={false}
            className={styles.tab}
            aria-current={current === tab.id ? "page" : undefined}
          >
            {t(tab.label)}
            {tab.id === "approvals" && counts.decisions ? (
              <span className={styles.badge}>
                <span aria-hidden="true">{counts.decisions > 99 ? "99+" : counts.decisions}</span>
                <span className={styles.srOnly}>
                  {t("Čeka tvoju odluku: {n}", { n: counts.decisions })}
                </span>
              </span>
            ) : null}
          </Link>
        ))}
        <button
          ref={toggle}
          type="button"
          className={styles.tab}
          aria-expanded={open}
          aria-controls={id}
          aria-current={current === "menu" ? "page" : undefined}
          onClick={() => setOpen(!open)}
        >
          {t("Meni")}
          {counts.alerts ? (
            <span className={styles.dot}>
              <span className={styles.srOnly}>{t("Upozorenja")}</span>
            </span>
          ) : null}
          <Icon name="chevron" />
        </button>
      </nav>
      <div id={id} className={styles.dropdown} data-wide="" hidden={!open}>
        <AdminMenuList pathname={pathname} query={query} accountId={accountId} onNavigate={close} />
      </div>
    </div>
  );
}
