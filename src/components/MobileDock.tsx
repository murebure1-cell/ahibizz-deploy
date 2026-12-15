"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type CSSProperties, useState, useSyncExternalStore } from "react";
import { accountShortcuts } from "../lib/account-shortcuts";
import { homePath } from "../lib/front-page";
import { administrationAccountShown, subscribeAdministrationAccount } from "../lib/header-access";
import {
  dockDestinationsFor,
  headerCurrentDestination,
  navigation,
} from "../lib/header-navigation";
import { logoSymbol } from "./brand/logo-paths";
import { Icon } from "./Icon";
import { useT } from "./i18n/LocaleProvider";
import styles from "./mobile-dock.module.css";

// The five destinations come from the one navigation model (lib/header-navigation.ts); the
// administration account has its own five, read from the account the header last read.
// Pushed screens keep the dock, as drawn (iPhone look, 2026-12-14). One rule (2026-12-15): every
// screen of the app keeps it; only full-screen flows go without, namely adding a business
// (navigation.publish), the payment screens, the world map and the app's sign-in hand-off.
const sectionRoots = [
  "/pretraga",
  "/djelatnosti",
  "/ljudi",
  "/reels",
  "/blog",
  "/pomoc",
  "/kategorije",
  "/ahi-investment",
  "/podrzi",
  "/nalog",
  "/meni",
  "/jezik",
  "/instaliraj",
  "/inspekcija",
  "/recenzija",
  "/prijavi-sadrzaj",
];
const fullScreenFlows = ["/nalog/aplikacija"];

export function MobileDock() {
  const t = useT();
  const pathname = usePathname();
  const search = useSearchParams();
  const administration = useSyncExternalStore(
    subscribeAdministrationAccount,
    administrationAccountShown,
    () => false,
  );
  const dockDestinations = dockDestinationsFor(administration);
  const query = new URLSearchParams(search?.toString());
  const current = headerCurrentDestination(pathname, query);
  const atHome = pathname === "/" || pathname === homePath;
  const accountPane = pathname === "/nalog";
  const notificationsOpen = pathname === accountShortcuts.notifications;
  // The map covers the page; only its streets, the map side of search, keep the dock.
  const streetMap = pathname === "/mapa" && (query.has("grad") || query.has("djelatnost"));
  const hidden =
    current === navigation.publish ||
    fullScreenFlows.includes(pathname) ||
    (!atHome &&
      !accountPane &&
      !notificationsOpen &&
      !streetMap &&
      pathname !== accountShortcuts.savedSearches &&
      pathname !== accountShortcuts.blocked &&
      !sectionRoots.some((root) => pathname === root || pathname.startsWith(`${root}/`)));
  const active =
    current === navigation.messages
      ? navigation.messages
      : administration && current === navigation.settings
        ? navigation.settings
        : accountPane ||
            notificationsOpen ||
            pathname === accountShortcuts.savedSearches ||
            pathname === accountShortcuts.blocked
          ? navigation.account
          : atHome
            ? navigation.home
            : pathname === "/ljudi" || pathname.startsWith("/ljudi/")
              ? "/ljudi"
              : current === navigation.search || streetMap
                ? navigation.search
                : null;
  const activeIndex = dockDestinations.findIndex(({ href }) => href === active);
  // Each move from one destination to another restarts the dot's stretch (mobile-dock.module.css);
  // the first appearance and a fade out do not count as a move.
  const [move, setMove] = useState({ index: activeIndex, count: 0 });
  if (move.index !== activeIndex)
    setMove({
      index: activeIndex,
      count: move.count + (move.index >= 0 && activeIndex >= 0 ? 1 : 0),
    });
  if (hidden) return null;
  return (
    <nav className={styles.dock} aria-label={t("Glavna mobilna navigacija")} data-mobile-dock>
      {dockDestinations.map(({ href, label, icon }) => (
        <Link
          href={href}
          key={href}
          prefetch={false}
          aria-current={active === href ? "page" : undefined}
          className={styles.link}
          data-publish={href === navigation.publish || undefined}
        >
          <span className={styles.glyph}>
            {/* In the middle the logo's symbol, as drawn on the dock. */}
            {href === navigation.search && !administration ? (
              <svg
                className={styles.appIcon}
                viewBox="218 248 132 132"
                fill="currentColor"
                aria-hidden="true"
                focusable="false"
              >
                {logoSymbol.map((path) => (
                  <path key={path.transform} transform={path.transform} d={path.d} />
                ))}
              </svg>
            ) : (
              <Icon name={icon} />
            )}
          </span>
          <span>{t(label)}</span>
        </Link>
      ))}
      <span
        aria-hidden="true"
        className={styles.dot}
        data-visible={activeIndex >= 0 || undefined}
        data-move={move.count > 0 ? move.count % 2 : undefined}
        style={{ "--dock-index": Math.max(activeIndex, 0) } as CSSProperties}
      />
    </nav>
  );
}
