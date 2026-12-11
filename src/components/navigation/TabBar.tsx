"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { contentPaths } from "../../lib/admin-navigation";
import {
  adminCountsShown,
  adminTabCurrent,
  adminTabs,
  noAdminCounts,
  subscribeAdminCounts,
} from "../../lib/admin-tabs";
import { headerAccountShown, subscribeHeaderAccount } from "../../lib/header-access";
import {
  administrationArea,
  hostTabs,
  navigation,
  tabRoot,
  userTabs,
} from "../../lib/header-navigation";
import { msg } from "../../lib/i18n/translate";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { AdminMenuList } from "./AdminMenu";
import { useOwnerCalendar } from "./account-counts";
import { useNavigationMode } from "./navigation-mode";
import styles from "./tab-bar.module.css";

type BarItem = {
  id: string;
  href?: string;
  label: string;
  icon: IconName;
  badge?: number;
  /** Words for a screen reader in place of the badge. */
  badgeLabel?: string;
};

/**
 * The phone's bar (docs/DEFINICIJA.md, part 8; Airbnb for iOS): full width on the screen's own
 * surface, a thin line above, five icons with their names, the chosen one in the accent and its
 * icon hopping once when chosen. It stands on the root of each tab only. The administration and
 * the content have their own bar, whose Meni opens as a sheet.
 */
export function TabBar() {
  const t = useT();
  const pathname = usePathname();
  const search = useSearchParams();
  const query = new URLSearchParams(search?.toString());
  const account = useSyncExternalStore(subscribeHeaderAccount, headerAccountShown, () => null);
  const counts = useSyncExternalStore(subscribeAdminCounts, adminCountsShown, () => noAdminCounts);
  const root = tabRoot(pathname, query);
  const mode = useNavigationMode(root);
  const personal = account !== null && !account.administration;
  const host = mode === "host" && (personal || account === null);
  const calendar = useOwnerCalendar(host && personal ? account.id : null);
  const [menu, setMenu] = useState(false);
  const adminArea = administrationArea(pathname);
  // The separate administration account sees only the administration (owner, 2026-12-03).
  const adminBar = adminArea || (account?.administration === true && root !== null);
  const adminCurrent = adminArea ? adminTabCurrent(pathname, query) : null;

  let items: BarItem[];
  let current: string | null;
  let label: string;
  if (adminBar) {
    label = t("Administracija");
    current = menu ? "menu" : adminCurrent;
    items = [
      ...adminTabs.map(({ id, href, label: name, icon }) => ({
        id,
        href,
        label: name,
        icon,
        ...(id === "approvals" && counts.decisions
          ? {
              badge: counts.decisions,
              badgeLabel: t("Čeka tvoju odluku: {n}", { n: counts.decisions }),
            }
          : {}),
      })),
      {
        id: "menu",
        label: msg("Meni"),
        icon: "menu",
        ...(counts.alerts ? { badge: 0, badgeLabel: t("Upozorenja") } : {}),
      },
    ];
  } else {
    label = host ? t("Navigacija vlasnika djelatnosti") : t("Glavna navigacija");
    current = root;
    const unread = personal ? account.unread : 0;
    items = (host ? hostTabs(calendar) : userTabs).map(({ id, href, label: name, icon }) => ({
      id,
      href,
      label: name,
      icon,
      ...(id === "messages" && unread > 0
        ? { badge: 0, badgeLabel: t("Nepročitanih razgovora: {count}", { count: unread }) }
        : {}),
    }));
    // Kalendar without a known business opens Danas; Danas is then the chosen tab there.
    if (host && !calendar && current === "calendar") current = "today";
  }
  const activeIndex = items.findIndex((item) => item.id === current);
  // Each move from one tab to another makes the new icon hop (tab-bar.module.css); the first
  // appearance does not count as a move.
  const [move, setMove] = useState({ index: activeIndex, count: 0 });
  if (move.index !== activeIndex)
    setMove({
      index: activeIndex,
      count: move.count + (move.index >= 0 && activeIndex >= 0 ? 1 : 0),
    });

  // The content's designer fills the whole screen with its own controls.
  const shown = adminBar ? pathname !== contentPaths.design : root !== null;
  if (!shown) return null;
  // Airbnb's "Switch to hosting": over the bar on Profil for a person who keeps a business, and
  // "Pređi na korisnika" on the owner's Meni.
  const switchTo: { href: string; label: string } | null =
    adminBar || !personal
      ? null
      : root === "profile" && (account.businesses ?? 0) > 0
        ? { href: navigation.today, label: t("Pređi na vlasnika djelatnosti") }
        : root === "hostMenu"
          ? { href: navigation.account, label: t("Pređi na korisnika") }
          : null;

  function content(item: BarItem) {
    return (
      <>
        <span className={styles.icon}>
          <Icon name={item.icon} />
          {item.badge !== undefined &&
            (item.badge > 0 ? (
              <span className={styles.count} aria-hidden="true">
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            ) : (
              <span className={styles.dot} aria-hidden="true" />
            ))}
        </span>
        <span className={styles.label}>{t(item.label)}</span>
        {item.badgeLabel && <span className={styles.srOnly}>, {item.badgeLabel}</span>}
      </>
    );
  }

  return (
    <>
      <nav
        className={styles.bar}
        aria-label={label}
        data-mobile-dock
        data-tab-bar={adminBar ? "admin" : host ? "host" : "user"}
      >
        {items.map((item) => {
          const active = item.id === current;
          const hop = active && move.count > 0 ? move.count % 2 : undefined;
          return item.href ? (
            <Link
              key={item.id}
              href={item.href}
              prefetch={false}
              className={styles.tab}
              aria-current={active ? "page" : undefined}
              data-tab={item.id}
              data-hop={hop}
            >
              {content(item)}
            </Link>
          ) : (
            <button
              key={item.id}
              type="button"
              className={styles.tab}
              aria-current={active ? "page" : undefined}
              aria-haspopup="dialog"
              aria-expanded={menu}
              data-tab={item.id}
              data-hop={hop}
              onClick={() => setMenu(true)}
            >
              {content(item)}
            </button>
          );
        })}
      </nav>
      {switchTo && (
        <Link href={switchTo.href} prefetch={false} className={styles.switch} data-mode-switch>
          <Icon name="swap" />
          <span>{switchTo.label}</span>
        </Link>
      )}
      {adminBar && (
        <Sheet
          open={menu}
          onClose={() => setMenu(false)}
          title={t("Meni")}
          closeLabel={t("Zatvori")}
        >
          <AdminMenuList
            pathname={pathname}
            query={query}
            accountId={account?.id ?? null}
            onNavigate={() => setMenu(false)}
          />
        </Sheet>
      )}
    </>
  );
}
