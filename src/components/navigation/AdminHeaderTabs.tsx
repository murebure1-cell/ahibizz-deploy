"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  adminMailPath,
  adminSectionPath,
  businessCategoryPath,
  investorApplicationsPath,
  openingMailPath,
} from "../../lib/admin-navigation";
import {
  adminCountsShown,
  adminGroupOf,
  adminHeaderCurrent,
  adminTabs,
  homeTab,
  noAdminCounts,
  subscribeAdminCounts,
} from "../../lib/admin-tabs";
import { languagePath } from "../../lib/app-menu";
import { homePath } from "../../lib/front-page";
import type { NavigationDestination } from "../../lib/header-navigation";
import { msg } from "../../lib/i18n/translate";
import { ThemeSwitch } from "../appearance/ThemeSwitch";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { AdminMenuList } from "./AdminMenu";
import styles from "./admin-nav.module.css";
import { useDismiss } from "./dismiss";

// The computer's header (prototype): Danas, Odobrenja, Opomene, Naslovna, Sadržaj, then Meni.
const headerTabs = [...adminTabs.slice(0, 3), homeTab, ...adminTabs.slice(3)];

// Meni's short list on a computer, as drawn; "Sve stranice" opens every page in groups.
const shortList: (NavigationDestination & { group?: string })[] = [
  {
    href: "/administracija/objave",
    label: msg("Sadržaj korisnika"),
    icon: "play",
    group: "community",
  },
  { href: businessCategoryPath, label: msg("Katalog"), icon: "layers", group: "catalogue" },
  { href: investorApplicationsPath, label: msg("Prijave investitora"), icon: "chart" },
  { href: adminSectionPath("statistics"), label: msg("Statistika"), icon: "chart" },
  { href: adminMailPath, label: msg("Emailovi i otvaranje"), icon: "mail", group: "mail" },
  { href: openingMailPath, label: msg("Email o otvaranju"), icon: "key" },
];

/**
 * The administration's and the content's tabs on a computer (docs/DEFINICIJA.md, part 8): Danas,
 * Odobrenja, Opomene, Naslovna and Sadržaj, then Meni with the rest, in place of the sidebar.
 * The line under the chosen tab slides to the next one.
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
  const current = adminHeaderCurrent(pathname, query);
  const group = adminGroupOf(pathname, query)?.group.id ?? null;
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, area, toggle);
  const address = `${pathname}?${query}`;
  const here = `${pathname}${query.size ? `?${query}` : ""}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new address closes the menu.
  useEffect(() => close(), [address, close]);
  const place = useCallback(() => {
    const bar = nav.current;
    const mark = line.current;
    if (!bar || !mark) return;
    const chosen = bar.querySelector<HTMLElement>('[aria-current="page"]');
    if (!chosen) {
      mark.style.opacity = "0";
      return;
    }
    if (!placed.current) mark.style.transition = "none";
    mark.style.opacity = "1";
    mark.style.width = `${chosen.offsetWidth - 28}px`;
    mark.style.transform = `translateX(${chosen.offsetLeft + 14}px)`;
    if (!placed.current) {
      void mark.offsetWidth;
      mark.style.transition = "";
      placed.current = true;
    }
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the line follows the chosen tab and its badge.
  useLayoutEffect(() => place(), [place, current, counts.decisions]);
  useEffect(() => {
    window.addEventListener("resize", place);
    document.fonts?.ready.then(place).catch(() => undefined);
    return () => window.removeEventListener("resize", place);
  }, [place]);
  return (
    <div ref={area} style={{ position: "relative", minWidth: 0 }}>
      <nav ref={nav} className={styles.tabs} aria-label={t("Administracija")}>
        {headerTabs.map((tab) => (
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
                <span className={styles.sr}>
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
          aria-haspopup="true"
          aria-current={current === "menu" ? "page" : undefined}
          onClick={() => setOpen(!open)}
        >
          {t("Meni")}
          {counts.alerts ? (
            <span className={styles.dot}>
              <span className={styles.sr}>{t("Upozorenja")}</span>
            </span>
          ) : null}
          <Icon name="chevron" />
        </button>
        <span ref={line} className={styles.line} aria-hidden="true" />
      </nav>
      <div id={id} className={styles.list} hidden={!open}>
        {shortList.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            aria-current={
              (
                item.group
                  ? item.group === group
                  : here === item.href || pathname.startsWith(`${item.href}/`)
              )
                ? "page"
                : undefined
            }
            onClick={close}
          >
            <Icon name={item.icon} />
            {t(item.label)}
          </Link>
        ))}
        <hr />
        <Link href="/inspekcija" prefetch={false} onClick={close}>
          <Icon name="shield" />
          {t("Pogled inspektora")}
        </Link>
        <button
          type="button"
          onClick={() => {
            close();
            setAll(true);
          }}
        >
          <Icon name="menu" />
          {t("Sve stranice")}
        </button>
        <hr />
        <Link href={languagePath} prefetch={false} onClick={close}>
          <Icon name="globe" />
          {t("Jezik")}
        </Link>
        <Link href={homePath} prefetch={false} onClick={close}>
          <Icon name="external" />
          {t("Javna stranica")}
        </Link>
      </div>
      <Sheet open={all} onClose={() => setAll(false)} title={t("Meni")} closeLabel={t("Zatvori")}>
        <AdminMenuList
          pathname={pathname}
          query={query}
          accountId={accountId}
          onNavigate={() => setAll(false)}
        />
      </Sheet>
    </div>
  );
}

/**
 * The administration's header end on a computer (prototype v5): the theme and the bell stand
 * before the profile button, which this block draws as the round avatar (the button and its
 * menu stay SiteHeader's). The bell leads to Danas; its dot shows only while decisions wait.
 */
export function AdminHeaderEnd() {
  const t = useT();
  const counts = useSyncExternalStore(subscribeAdminCounts, adminCountsShown, () => noAdminCounts);
  const waiting = counts.decisions ?? 0;
  return (
    <span className={styles.end}>
      <ThemeSwitch account className={styles.round} />
      <Link
        href={adminSectionPath("today")}
        prefetch={false}
        className={styles.round}
        aria-label={waiting ? t("Čeka tvoju odluku: {n}", { n: waiting }) : t("Obavijesti")}
      >
        <Icon name="bell" aria-hidden="true" />
        {waiting > 0 && <span className={styles.bellDot} aria-hidden="true" />}
      </Link>
    </span>
  );
}
