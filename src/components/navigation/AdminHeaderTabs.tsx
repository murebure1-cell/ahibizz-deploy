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
import { adminSectionPath } from "../../lib/admin-navigation";
import {
  adminCountsShown,
  adminEntries,
  adminEntryCurrent,
  adminTabs,
  noAdminCounts,
  subscribeAdminCounts,
} from "../../lib/admin-tabs";
import { languagePath } from "../../lib/app-menu";
import { homePath } from "../../lib/front-page";
import { ThemeSwitch } from "../appearance/ThemeSwitch";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { AdminMenuList } from "./AdminMenu";
import styles from "./admin-nav.module.css";
import { useDismiss } from "./dismiss";

/** The entries a phone's bar leaves to Meni: Članarine i brojke and Alati. */
const entriesInMenu = adminEntries.slice(adminTabs.length);

/**
 * The administration's and the content's tabs on a computer (docs/DEFINICIJA.md, part 8, the
 * owner's "6 ulaza" of 2026-12-12): Danas, Članovi, Djelatnosti, Sadržaj, Članarine i brojke and
 * Alati. Each page's sub-tabs stand under its head; Meni keeps the inspector's view, every page in
 * groups, the language and the way back to the public page. The line slides to the chosen tab.
 * Where the header has no room for six, the last two stand in Meni, as on a phone's bar: by width
 * on a narrow computer (admin-nav.module.css), and wherever the six still do not fit, in a longer
 * language for one, which `place` measures.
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
  const current = adminEntryCurrent(pathname, query);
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new address closes the menu.
  useEffect(() => close(), [address, close]);
  const place = useCallback(() => {
    const bar = nav.current;
    const mark = line.current;
    if (!bar || !mark) return;
    // Measured with all six each time, so the two come back as soon as there is room again.
    const box = area.current;
    if (box) {
      delete box.dataset.short;
      if (bar.scrollWidth - bar.clientWidth > 1) box.dataset.short = "";
    }
    let chosen = bar.querySelector<HTMLElement>('[aria-current="page"]');
    // A chosen entry that stands in Meni: the line goes under Meni.
    if (chosen && chosen.offsetWidth === 0) chosen = toggle.current;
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
    // Six tabs can be wider than a narrow computer's header: the chosen one stays in view.
    const start = chosen.offsetLeft - 8;
    const end = chosen.offsetLeft + chosen.offsetWidth + 8;
    if (start < bar.scrollLeft) bar.scrollLeft = start;
    else if (end > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = end - bar.clientWidth;
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the line follows the chosen tab and its badge.
  useLayoutEffect(() => place(), [place, current, counts.decisions, counts.alerts]);
  useEffect(() => {
    window.addEventListener("resize", place);
    document.fonts?.ready.then(place).catch(() => undefined);
    return () => window.removeEventListener("resize", place);
  }, [place]);
  return (
    <div ref={area} className={styles.bar}>
      <nav ref={nav} className={styles.tabs} aria-label={t("Administracija")}>
        {adminEntries.map((tab, index) => (
          <Link
            key={tab.id}
            href={tab.href}
            prefetch={false}
            className={index < adminTabs.length ? styles.tab : `${styles.tab} ${styles.wide}`}
            aria-current={current === tab.id ? "page" : undefined}
          >
            {t(tab.label)}
            {tab.id === "today" && counts.decisions ? (
              <span className={styles.badge}>
                <span aria-hidden="true">{counts.decisions > 99 ? "99+" : counts.decisions}</span>
                <span className={styles.sr}>
                  {t("Čeka tvoju odluku: {n}", { n: counts.decisions })}
                </span>
              </span>
            ) : tab.id === "today" && counts.alerts ? (
              <span className={styles.dot}>
                <span className={styles.sr}>{t("Upozorenja")}</span>
              </span>
            ) : null}
          </Link>
        ))}
        <button
          ref={toggle}
          type="button"
          className={styles.tab}
          data-holds-current={entriesInMenu.some((tab) => tab.id === current) ? "" : undefined}
          aria-expanded={open}
          aria-controls={id}
          aria-haspopup="true"
          onClick={() => setOpen(!open)}
        >
          {t("Meni")}
          <Icon name="chevron" />
        </button>
        <span ref={line} className={styles.line} aria-hidden="true" />
      </nav>
      <div id={id} className={styles.list} hidden={!open}>
        <div className={styles.more}>
          {entriesInMenu.map((tab) => (
            <Link
              key={tab.id}
              href={tab.href}
              prefetch={false}
              aria-current={current === tab.id ? "page" : undefined}
              onClick={close}
            >
              <Icon name={tab.icon} />
              {t(tab.label)}
            </Link>
          ))}
          <hr />
        </div>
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
