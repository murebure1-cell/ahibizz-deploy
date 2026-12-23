"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type CSSProperties, useState, useSyncExternalStore } from "react";
import { accountShortcuts } from "../lib/account-shortcuts";
import { homePath } from "../lib/front-page";
import { dockAccountShown, noDockAccount, subscribeDockAccount } from "../lib/header-access";
import {
  dockDestinationsFor,
  headerCurrentDestination,
  navigation,
} from "../lib/header-navigation";
import { UnreadDot, UnreadThreads } from "./account/UnreadDot";
import { logoSymbol } from "./brand/logo-paths";
import { dockIcons } from "./dock-icons";
import { Icon, type IconName } from "./Icon";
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

/** An icon in the bar's line, 2 px on the screen whatever its size; its filled shape while open. */
function DockIcon({ name, open }: { name: IconName; open: boolean }) {
  const icon = dockIcons[name];
  if (!icon) return <Icon name={name} width={25} height={25} strokeWidth={2} />;
  return (
    <svg
      width={icon.size}
      height={icon.size}
      viewBox="0 0 256 256"
      fill="currentColor"
      stroke={open ? undefined : "currentColor"}
      strokeWidth={open ? undefined : (2 * 256) / icon.size - 16}
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={open ? icon.full : icon.line} />
    </svg>
  );
}
/** The person's own picture, and the icon while there is none or it does not arrive. */
function OwnPicture({ src, open }: { src: string | null; open: boolean }) {
  const [missing, setMissing] = useState<string | null>(null);
  if (!src || src === missing) return <DockIcon name="user" open={open} />;
  return (
    <Image src={src} alt="" width={30} height={30} unoptimized onError={() => setMissing(src)} />
  );
}

/**
 * The phone's bar as on the owner's picture of 2026-12-23, the same as the app's: a full pill, an
 * oval that slides behind the open place, line icons in one ink, the logo's symbol in the middle
 * and the person's own picture for Moj profil, with a red dot while a notification is unread.
 */
export function MobileDock() {
  const t = useT();
  const pathname = usePathname();
  const search = useSearchParams();
  const { administration, photo } = useSyncExternalStore(
    subscribeDockAccount,
    dockAccountShown,
    () => noDockAccount,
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
  // While no place of the bar is open the oval fades where it last stood.
  const [stood, setStood] = useState(Math.max(activeIndex, 0));
  if (activeIndex >= 0 && stood !== activeIndex) setStood(activeIndex);
  if (hidden) return null;
  return (
    <nav className={styles.dock} aria-label={t("Glavna mobilna navigacija")} data-mobile-dock>
      <span
        aria-hidden="true"
        className={styles.oval}
        data-visible={activeIndex >= 0 || undefined}
        style={{ "--dock-index": stood } as CSSProperties}
      />
      {dockDestinations.map(({ href, label, icon }) => {
        const open = active === href;
        return (
          <Link
            href={href}
            key={href}
            prefetch={false}
            aria-current={open ? "page" : undefined}
            className={styles.link}
          >
            {/* The name stays for screen readers and voice control; the bar shows icons only. */}
            <span className={styles.name}>{t(label)}</span>
            <span className={styles.glyph}>
              {href === navigation.search && !administration ? (
                <svg
                  width={27}
                  height={27}
                  viewBox="218 248 132 132"
                  fill="currentColor"
                  aria-hidden="true"
                  focusable="false"
                >
                  {logoSymbol.map((path) => (
                    <path key={path.transform} transform={path.transform} d={path.d} />
                  ))}
                </svg>
              ) : href === navigation.account ? (
                <span className={styles.me}>
                  <OwnPicture src={photo} open={open} />
                  <UnreadDot placement="dock" />
                </span>
              ) : (
                <DockIcon name={icon} open={open} />
              )}
              {href === navigation.messages && <UnreadThreads className={styles.count} />}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
