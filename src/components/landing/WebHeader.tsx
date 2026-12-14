"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { saveAccountAppearance } from "../../lib/account-settings";
import { type ResolvedAppearance, toggledAppearance } from "../../lib/appearance";
import { landingCategories, landingPaths } from "../../lib/landing";
import { useOptionalAppAppearance } from "../appearance/AppAppearance";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./landing.module.css";
import { WebLanguageSheet } from "./WebLanguageSheet";
import { WebIcon, type WebIconName } from "./web-icons";

/** Places offered under "Gdje", as in the prototype: the country, five cities, the diaspora. */
const homePlaces = ["Sarajevo", "Tuzla", "Zenica", "Mostar", "Bihać"];
const farPlaces = ["Beč", "Berlin", "Stockholm", "London", "Istanbul", "Toronto", "Chicago"];
const country = "Bosna i Hercegovina";
const diaspora = "Dijaspora";

export type WebTab = { href: string; label: string; icon: WebIconName };

/** The four AHI tabs of the web frame; the Play edition has only the first. */
export function webTabs(pages: boolean): WebTab[] {
  const first: WebTab = { href: landingPaths.front, label: "AhiBizz", icon: "house" };
  if (!pages) return [first];
  return [
    first,
    { href: landingPaths.ecosystem, label: "AHI ekosistem", icon: "layers" },
    { href: landingPaths.community, label: "AHI zajednica", icon: "users" },
    { href: landingPaths.investment, label: "AHI Investment", icon: "chart" },
  ];
}

/** Whether the theme on <html> is dark, read after the first paint. */
function useDark(): [boolean, () => ResolvedAppearance, boolean] {
  const appearance = useOptionalAppAppearance();
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDark(root.dataset.theme === "dark");
    read();
    const watch = new MutationObserver(read);
    watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);
  const toggle = () => {
    const shown = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    const next = toggledAppearance(shown);
    if (!appearance) document.documentElement.dataset.theme = next;
    else appearance.setAppearance(next);
    setDark(next === "dark");
    return next;
  };
  return [dark, toggle, appearance !== null];
}

/** The theme switch of the web frame: a row of the menu or a tool of the footer. */
export function useWebTheme(account: boolean) {
  const [dark, toggle] = useDark();
  return {
    dark,
    toggle: () => {
      const next = toggle();
      if (account) void saveAccountAppearance(next);
    },
  };
}

async function signOut(): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!response.ok || (await response.json()).ok !== true) return false;
    window.location.assign(landingPaths.front);
    return true;
  } catch {
    return false;
  }
}

/**
 * The header of the web pages (prototype "Web i ulaz", zaglavlje): the logo, the four AHI tabs,
 * "Oglašavanje" (only where it can be opened), the language and the menu with the person's
 * circle. On the landing page itself (`search`) the large search stands under it: "Šta" and
 * "Gdje" open a panel of choices, and as the page scrolls the pill draws itself into a small one
 * in the header's row. While the app is closed for the visitor "Traži" leads to registration,
 * never into the app; open, it searches in the app. A signed-in visitor sees where she stands
 * ("Uskoro otvaramo" while closed) instead of "Oglašavanje", and can sign out from the menu.
 */
export function WebHeader({
  search = false,
  signedIn = false,
  closed = false,
  entry,
  advertising = false,
  pages = true,
  logo,
}: {
  search?: boolean;
  signedIn?: boolean;
  closed?: boolean;
  /** The main way in (lib/landing.ts landingEntry): registration, "Uskoro otvaramo" or the app. */
  entry: { href: string; label: string };
  /** "Oglašavanje" can be opened on this server. */
  advertising?: boolean;
  /** The AHI pages exist (not in the Play edition). */
  pages?: boolean;
  /** The logo in the top-left corner, drawn by the server header (the live logo, with Dot). */
  logo: ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const menuId = useId();
  const panelId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const [line, setLine] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [segment, setSegment] = useState<"sta" | "gdje" | null>(null);
  const [what, setWhat] = useState("");
  const [where, setWhere] = useState("");
  const [language, setLanguage] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const theme = useWebTheme(signedIn);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const expandedAt = useRef<number | null>(null);
  const tabs = webTabs(pages);
  // While closed for a guest the header carries no main button (the page has them); otherwise
  // it shows where she stands or the way into the app.
  const showEntry = !(closed && !signedIn);

  // The header draws a line once the page has moved; the landing page's search collapses.
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const expanded = expandedAt.current;
      if (expanded !== null && Math.abs(y - expanded) > 120) {
        expandedAt.current = null;
        setSegment(null);
      }
      const small = search && y > 24 && expandedAt.current === null;
      setCollapsed(small);
      setLine(y > 2 && (!search || small));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [search]);

  // Escape and a press outside close the menu and the panel.
  useEffect(() => {
    if (!menuOpen && !segment) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (menuOpen) {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
      if (segment) setSegment(null);
    };
    const onOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (menuOpen && !menu.current?.contains(target) && !menuButton.current?.contains(target))
        setMenuOpen(false);
      if (segment && !panel.current?.contains(target) && !target.closest("[data-search-opener]"))
        setSegment(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onOutside);
    };
  }, [menuOpen, segment]);

  // The first row of the menu takes the focus when it opens.
  useEffect(() => {
    if (menuOpen) menu.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [menuOpen]);

  // On a phone the panel covers the screen: the page behind it does not scroll.
  useEffect(() => {
    if (!segment || !window.matchMedia("(max-width: 743px)").matches) return;
    const body = document.body;
    const before = body.style.overflow;
    body.style.overflow = "hidden";
    panel.current?.querySelector<HTMLElement>("button")?.focus();
    return () => {
      body.style.overflow = before;
    };
  }, [segment]);

  const placeLabel = (place: string) =>
    place === country || place === diaspora || farPlaces.includes(place) ? t(place) : place;
  const go = () => {
    setSegment(null);
    if (closed) {
      router.push(landingPaths.register);
      return;
    }
    const query = new URLSearchParams();
    if (what) query.set("q", t(what));
    if (where && where !== country && where !== diaspora) query.set("mjesto", where);
    router.push(`/pretraga${query.size ? `?${query}` : ""}`);
  };
  const openSegment = (name: "sta" | "gdje") => {
    setMenuOpen(false);
    const phone = window.matchMedia("(max-width: 743px)").matches;
    setSegment((current) => (current === name && !phone ? null : name));
  };
  const choose = (kind: "sta" | "gdje", value: string) => {
    if (kind === "sta") {
      const next = what === value ? "" : value;
      setWhat(next);
      if (next && !window.matchMedia("(max-width: 743px)").matches) setSegment("gdje");
    } else setWhere((current) => (current === value ? "" : value));
  };
  const chip = (kind: "sta" | "gdje", value: string, label: string) => (
    <button
      key={value}
      type="button"
      className={styles.choice}
      aria-pressed={(kind === "sta" ? what : where) === value}
      onClick={() => choose(kind, value)}
    >
      {label}
    </button>
  );
  const closeMenu = () => setMenuOpen(false);
  const menuLink = (href: string, label: string, icon: IconName, strong = false, note?: string) => (
    <Link
      href={href}
      className={styles.menuItem}
      role="menuitem"
      data-strong={strong || undefined}
      onClick={closeMenu}
    >
      <Icon name={icon} />
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
    </Link>
  );
  const themeRow = (
    <button
      type="button"
      className={styles.menuItem}
      role="menuitemcheckbox"
      aria-checked={theme.dark}
      onClick={theme.toggle}
    >
      <Icon name="moon" />
      <span>{t("Tamna tema")}</span>
      <span className={styles.themeSwitch} aria-hidden="true" />
    </button>
  );
  const rule = <hr className={styles.menuRule} />;
  const advertisingRow = advertising
    ? menuLink(
        "/oglasavanje",
        t("Oglašavanje"),
        "chart",
        !signedIn,
        signedIn
          ? undefined
          : t("Budi prvi koga vide: na početnoj, u blizini, u kategoriji i u pretrazi."),
      )
    : null;

  return (
    <header
      className={styles.header}
      data-collapsed={collapsed || undefined}
      data-line={line || undefined}
    >
      <div className={styles.wrap}>
        <div className={styles.telBrandRow}>
          <div className={styles.row}>
            <Link className={styles.brand} href={landingPaths.front} aria-label="AhiBizz">
              {logo}
            </Link>
            {tabs.length > 1 && (
              <nav className={styles.tabs} aria-label="AHI" inert={collapsed || undefined}>
                {tabs.map((tab) => (
                  <Link
                    key={tab.href}
                    className={styles.tab}
                    href={tab.href}
                    aria-current={pathname === tab.href ? "page" : undefined}
                  >
                    <WebIcon name={tab.icon} size={22} />
                    <span>{tab.label === "AhiBizz" ? tab.label : t(tab.label)}</span>
                  </Link>
                ))}
              </nav>
            )}
            {search && (
              <button
                type="button"
                className={styles.smallPill}
                data-search-opener=""
                aria-label={t("Šta tražiš?")}
                inert={!collapsed || undefined}
                onClick={() => {
                  expandedAt.current = window.scrollY;
                  setCollapsed(false);
                  window.setTimeout(() => setSegment("sta"), 200);
                }}
              >
                <span className={styles.smallPart}>{what ? t(what) : t("Šta tražiš?")}</span>
                <span className={styles.smallPart}>{where ? placeLabel(where) : t("Gdje")}</span>
                <span className={styles.smallGo}>
                  <Icon name="search" />
                </span>
              </button>
            )}
            <div className={styles.right}>
              {showEntry ? (
                <Link className={`${styles.mainLink} ${styles.press}`} href={entry.href}>
                  {t(entry.label)}
                </Link>
              ) : (
                advertising && (
                  <Link className={styles.textLink} href="/oglasavanje">
                    {t("Oglašavanje")}
                  </Link>
                )
              )}
              <button
                type="button"
                className={styles.round}
                aria-label={t("Jezik")}
                onClick={() => {
                  setMenuOpen(false);
                  setLanguage(true);
                }}
              >
                <Icon name="globe" />
              </button>
              <button
                ref={menuButton}
                type="button"
                className={`${styles.menuButton} ${styles.press}`}
                aria-label={t("Meni")}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls={menuId}
                onClick={() => {
                  setSegment(null);
                  setMenuOpen((open) => !open);
                }}
              >
                <Icon name="menu" />
                <span
                  className={styles.avatar}
                  data-member={signedIn || undefined}
                  aria-hidden="true"
                >
                  <Icon name="user" />
                </span>
              </button>
            </div>
          </div>
        </div>
        {search && (
          <div className={styles.telSearch}>
            <div className={styles.search}>
              <search
                className={styles.pill}
                aria-label={t("Pretraga")}
                data-active={segment ? "" : undefined}
                inert={collapsed || undefined}
              >
                <button
                  type="button"
                  className={styles.segment}
                  data-search-opener=""
                  aria-expanded={segment === "sta"}
                  aria-controls={panelId}
                  onClick={() => openSegment("sta")}
                >
                  <span className={styles.segmentName}>{t("Šta")}</span>
                  <span className={styles.segmentValue} data-chosen={what ? "" : undefined}>
                    {what ? t(what) : t("Restoran, majstor, smještaj…")}
                  </span>
                </button>
                <span className={styles.segmentLine} aria-hidden="true" />
                <button
                  type="button"
                  className={styles.segment}
                  data-search-opener=""
                  aria-expanded={segment === "gdje"}
                  aria-controls={panelId}
                  onClick={() => openSegment("gdje")}
                >
                  <span className={styles.segmentName}>{t("Gdje")}</span>
                  <span className={styles.segmentValue} data-chosen={where ? "" : undefined}>
                    {where ? placeLabel(where) : t("Grad ili država")}
                  </span>
                </button>
                <button
                  type="button"
                  className={`${styles.go} ${styles.press}`}
                  aria-label={t("Traži")}
                  onClick={go}
                >
                  <Icon name="search" />
                  <span className={styles.goLabel}>{t("Traži")}</span>
                </button>
              </search>
            </div>
            <button
              type="button"
              className={`${styles.telPill} ${styles.press}`}
              data-search-opener=""
              aria-haspopup="dialog"
              onClick={() => openSegment("sta")}
            >
              <Icon name="search" />
              <span>{t("Šta tražiš?")}</span>
            </button>
            {tabs.length > 1 && (
              <nav className={styles.telTabs} aria-label="AHI" inert={collapsed || undefined}>
                {tabs.map((tab) => (
                  <Link
                    key={tab.href}
                    className={styles.telTab}
                    href={tab.href}
                    aria-current={pathname === tab.href ? "page" : undefined}
                  >
                    <WebIcon name={tab.icon} size={22} />
                    <span>{tab.label === "AhiBizz" ? tab.label : t(tab.label)}</span>
                  </Link>
                ))}
              </nav>
            )}
          </div>
        )}
      </div>

      {search && (
        <div
          ref={panel}
          id={panelId}
          className={styles.panel}
          role="dialog"
          aria-label={t("Pretraga")}
          hidden={!segment}
        >
          <div className={styles.panelHead}>
            <button
              type="button"
              className={styles.round}
              data-look="outline"
              aria-label={t("Zatvori")}
              onClick={() => setSegment(null)}
            >
              <Icon name="close" />
            </button>
          </div>
          <div className={styles.panelBody}>
            <section className={styles.panelCard} data-active={segment === "sta" || undefined}>
              <h2>{t("Šta tražiš?")}</h2>
              <div className={styles.choices}>
                {landingCategories.names.map(({ name }) => chip("sta", name, t(name)))}
              </div>
            </section>
            <section className={styles.panelCard} data-active={segment === "gdje" || undefined}>
              <h2>{t("Gdje")}</h2>
              <div className={styles.choices}>
                {chip("gdje", country, t(country))}
                {homePlaces.map((place) => chip("gdje", place, place))}
                {chip("gdje", diaspora, t(diaspora))}
                {farPlaces.map((place) => chip("gdje", place, t(place)))}
              </div>
            </section>
            {closed && (
              <p className={styles.panelNote}>
                <Icon name="info" />
                <span>
                  {t("Otvaramo uskoro. Registruj se i javljamo ti emailom kad otvorimo.")}
                </span>
              </p>
            )}
          </div>
          <div className={styles.panelFoot}>
            <button
              type="button"
              className="button-link"
              onClick={() => {
                setWhat("");
                setWhere("");
              }}
            >
              {t("Očisti sve")}
            </button>
            <button type="button" className={`button button-primary ${styles.press}`} onClick={go}>
              <Icon name="search" />
              {t("Traži")}
            </button>
          </div>
        </div>
      )}

      <div
        ref={menu}
        id={menuId}
        className={styles.dropdown}
        role="menu"
        aria-label={t("Meni")}
        hidden={!menuOpen}
      >
        {signedIn ? (
          <>
            {menuLink(entry.href, t(entry.label), closed ? "clock" : "home", true)}
            {rule}
            {menuLink("/pomoc", t("Pomoć"), "help")}
            {advertisingRow}
            {menuLink("/o-nama", t("O nama"), "info")}
            {pages && menuLink("/instaliraj", t("Instaliraj aplikaciju"), "download")}
            {themeRow}
            {rule}
            <button
              type="button"
              className={styles.menuItem}
              role="menuitem"
              onClick={async () => {
                setSignOutFailed(false);
                if (!(await signOut())) setSignOutFailed(true);
              }}
            >
              <Icon name="logout" />
              <span>{t("Odjavi se")}</span>
            </button>
            {signOutFailed && (
              <p role="alert" className={styles.menuItem}>
                {t("Odjava nije uspjela. Pokušaj ponovo.")}
              </p>
            )}
          </>
        ) : (
          <>
            {menuLink(landingPaths.signIn, t("Prijava ili registracija"), "user", true)}
            {!closed && menuLink(entry.href, t(entry.label), "home")}
            {advertisingRow && (
              <>
                {rule}
                {advertisingRow}
              </>
            )}
            {rule}
            {menuLink("/pomoc", t("Pomoć"), "help")}
            {menuLink("/o-nama", t("O nama"), "info")}
            {pages && menuLink("/instaliraj", t("Instaliraj aplikaciju"), "download")}
            {themeRow}
          </>
        )}
      </div>
      <WebLanguageSheet open={language} onClose={() => setLanguage(false)} />
    </header>
  );
}
