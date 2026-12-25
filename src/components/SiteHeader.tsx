"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { accountShortcuts } from "../lib/account-shortcuts";
import { menuPath, placeGroups } from "../lib/app-menu";
import { IS_PLAY_EDITION } from "../lib/distribution";
import { homePath } from "../lib/front-page";
import {
  type HeaderAccess,
  type HeaderAccessRequest,
  type HeaderMenuAccount,
  headerMenuRequest,
  shareDockAccount,
} from "../lib/header-access";
import {
  administrationPlaces,
  headerCurrentDestination,
  headerDestinations,
  type NavigationDestination,
  navigation,
  webMenuDestinations,
} from "../lib/header-navigation";
import { msg } from "../lib/i18n/translate";
import { timeoutSignal } from "../lib/timeout-signal";
import { AccountMenuFooter, AccountQuickMenu } from "./account/AccountQuickMenu";
import { UnreadDot } from "./account/UnreadDot";
import { useUnreadThreadsWatch } from "./account/unread-threads";
import { ThemeSwitch } from "./appearance/ThemeSwitch";
import { AhiLogo } from "./brand/AhiLogo";
import { Icon } from "./Icon";
import { useT } from "./i18n/LocaleProvider";
import { useNavigationPending } from "./NavigationProgress";
import { phBell } from "./ph-icons";
import { useOptionalAppPwa } from "./pwa/AppPwa";
import styles from "./site-header.module.css";
import { accountInitials, WebPlaceChip, WebTopMenu } from "./WebTopMenu";

const accessLinks = [
  { href: "/prijava", label: msg("Prijava") },
  { href: "/registracija", label: msg("Napravi nalog") },
];

export function SiteHeader({
  supportAvailable = false,
  request,
}: {
  supportAvailable?: boolean;
  request?: HeaderAccessRequest;
}) {
  const t = useT();
  const pathname = usePathname();
  const installed = useOptionalAppPwa()?.installed ?? true;
  const [open, setOpen] = useState(false);
  const [currentHref, setCurrentHref] = useState<string | null>(null);
  // "failed": the account could not be read (no answer, a timeout or a server fault) and may be read again.
  const [summary, setSummary] = useState<
    HeaderMenuAccount | "guest" | "unknown" | "failed" | "loading"
  >("loading");
  const account = typeof summary === "object" ? summary : null;
  const loading = summary === "loading";
  const access: HeaderAccess = account?.role ?? (summary === "guest" ? "guest" : "unknown");
  // The web bar keeps the last account it read: a read cleared while the window is in the
  // background must not take the menu's items away. A new answer replaces it.
  const [known, setKnown] = useState<HeaderMenuAccount | "guest" | null>(null);
  if (account && known !== account) setKnown(account);
  else if (summary === "guest" && known !== "guest") setKnown("guest");
  else if (summary === "unknown" && known !== null) setKnown(null);
  const webAccount = known === "guest" ? null : known;
  const webAccess: HeaderAccess = webAccount?.role ?? (known === "guest" ? "guest" : "unknown");
  const signedIn = webAccess === "member" || webAccess === "owner";
  // The separate administration account sees only the administration (owner, 2026-12-03): no
  // publishing, messages or appointments of its own. Presentation only.
  const administration = webAccount?.administration === true;
  const member = signedIn && !administration;
  useUnreadThreadsWatch(member && webAccount ? webAccount.id : null);
  const webHrefs = new Set(webMenuDestinations(webAccess, administration).map(({ href }) => href));
  // A signed-in phone reaches the footer's links through the menu (globals.css hides it there).
  useEffect(() => {
    if (signedIn) document.documentElement.dataset.signedIn = "";
    else delete document.documentElement.dataset.signedIn;
  }, [signedIn]);
  // The phone dock stands apart from the header and follows the account read here.
  const photo = webAccount?.photo ?? null;
  useEffect(() => {
    shareDockAccount({ administration, photo });
  }, [administration, photo]);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLElement>(null);
  const controller = useRef<AbortController | null>(null);
  const previousPath = useRef(pathname);
  const navigating = useNavigationPending();
  const abortRead = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
  }, []);
  const closeMenu = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (open && menu.current) menu.current.scrollTop = 0;
  }, [open]);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    closeMenu();
  }, [pathname, closeMenu]);

  const readAccess = useCallback(() => {
    if (controller.current || document.visibilityState === "hidden") return;
    const read = new AbortController();
    controller.current = read;
    setSummary((current) => (current === "unknown" || current === "failed" ? "loading" : current));
    // A read that hangs ends as a failure that can be retried, not as endless loading.
    const timed = timeoutSignal(read.signal, 10000);
    void (async () => {
      try {
        const options = { signal: timed.signal };
        const next = request
          ? (await request(options)) === "guest"
            ? "guest"
            : "unknown"
          : await headerMenuRequest(options);
        if (!read.signal.aborted) setSummary(next);
      } catch {
        if (!read.signal.aborted) setSummary("failed");
      } finally {
        timed.clear();
        if (controller.current === read) controller.current = null;
      }
    })();
  }, [request]);

  useEffect(() => {
    const clearAccess = () => {
      abortRead();
      setSummary("loading");
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") clearAccess();
      else readAccess();
    };
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) readAccess();
    };
    readAccess();
    window.addEventListener("blur", clearAccess);
    window.addEventListener("focus", readAccess);
    window.addEventListener("pagehide", clearAccess);
    window.addEventListener("pageshow", onRestore);
    window.addEventListener("popstate", closeMenu);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      abortRead();
      window.removeEventListener("blur", clearAccess);
      window.removeEventListener("focus", readAccess);
      window.removeEventListener("pagehide", clearAccess);
      window.removeEventListener("pageshow", onRestore);
      window.removeEventListener("popstate", closeMenu);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [abortRead, closeMenu, readAccess]);

  // A read cleared while the window was in the background starts again when the menu opens.
  useEffect(() => {
    if (open && summary === "loading") readAccess();
  }, [open, summary, readAccess]);

  useEffect(() => {
    if (!open) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu();
        toggle.current?.focus();
      }
    };
    const onOutside = (event: PointerEvent | FocusEvent) => {
      if (event.target instanceof Node && !header.current?.contains(event.target)) closeMenu();
    };
    window.addEventListener("keydown", onEscape);
    window.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    return () => {
      window.removeEventListener("keydown", onEscape);
      window.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
    };
  }, [open, closeMenu]);
  const { primary, business } = headerDestinations(access, {
    administration: account?.administration === true,
  });
  // AhiBizz and Pomoć i pravila, as on "Moj profil" and the menu screen.
  const places = placeGroups({ installed, playEdition: IS_PLAY_EDITION, supportAvailable }).map(
    (group) => ({
      ...group,
      rows: group.rows.flatMap(({ href, label, icon }) => (href ? [{ href, label, icon }] : [])),
    }),
  );
  function destination(link: NavigationDestination) {
    return (
      <Link
        key={link.href}
        href={link.href}
        prefetch={false}
        aria-current={currentHref === link.href ? "page" : undefined}
        data-design="app-menu-item"
        data-web-menu={webHrefs.has(link.href) || undefined}
        onClick={closeMenu}
      >
        <Icon name={link.icon} />
        {t(link.label)}
      </Link>
    );
  }

  return (
    <header ref={header} className={`site-header ${styles.header}`} data-design="app-header">
      <div className="container header-inner">
        <Link
          className="brand"
          href={homePath}
          aria-label={t("AhiBizz — početna")}
          onClick={closeMenu}
        >
          {/* The link carries the name; the drawing itself stays silent. While a page loads,
              the light runs along the symbol (LogoAnimStanja) and the full stop wakes as AhiDot. */}
          <AhiLogo decorative loading={navigating} live />
        </Link>
        <Suspense
          fallback={<WebTopMenu access={webAccess} administration={administration} static />}
        >
          <WebTopMenu access={webAccess} administration={administration} />
        </Suspense>
        <div className="header-actions">
          {member ? (
            <Link
              className="header-publish"
              href={navigation.publish}
              prefetch={false}
              onClick={closeMenu}
            >
              {t("Objavi djelatnost")}
            </Link>
          ) : (
            <Suspense fallback={<WebPlaceChip static />}>
              <WebPlaceChip />
            </Suspense>
          )}
          {known === "guest" && (
            <span className="header-web-access">
              {accessLinks.map((link) => (
                <Link key={link.href} href={link.href} prefetch={false} onClick={closeMenu}>
                  {t(link.label)}
                </Link>
              ))}
            </span>
          )}
          <ThemeSwitch
            account={account !== null}
            className={`header-theme${member ? " header-theme-member" : ""}`}
          />
          {/* While a read is cleared in the background the bell stays on the web bar only. */}
          {(account || webAccount) && !administration && (
            <Link
              className="header-action header-bell"
              data-kept={account ? undefined : ""}
              href={accountShortcuts.notifications}
              prefetch={false}
              aria-label={t("Obavijesti")}
              onClick={closeMenu}
            >
              <Icon name="bell" />
              <svg
                className="header-bell-wide"
                viewBox="0 0 256 256"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d={phBell.soft} opacity="0.2" />
                <path d={phBell.line} />
              </svg>
              <UnreadDot placement="corner" />
            </Link>
          )}
          <button
            ref={toggle}
            className="header-action menu-toggle"
            data-design="app-toggle"
            data-account={webAccount ? "" : undefined}
            // A member's phone header is the logo and the bell, as drawn (iPhone look,
            // 2026-12-14): the profile in the dock holds the menu, the settings hold the theme.
            data-member={signedIn && !administration ? "" : undefined}
            // Until the account is read the phone does not draw it, so a member never sees it flash.
            data-pending={known === null ? "" : undefined}
            type="button"
            // The initials shown on the button lead its name, so saying what one sees works.
            aria-label={`${webAccount ? `${accountInitials(webAccount.name)} ` : ""}${
              open ? t("Zatvori meni") : t("Otvori meni")
            }`}
            aria-expanded={open}
            aria-controls="site-navigation"
            onClick={() => {
              if (open) {
                closeMenu();
                return;
              }
              setCurrentHref(
                headerCurrentDestination(pathname, new URLSearchParams(window.location.search)),
              );
              setOpen(true);
              readAccess();
            }}
          >
            <Icon name={open ? "close" : "menu"} className="menu-toggle-icon" />
            {webAccount && (
              <span className="menu-avatar" aria-hidden="true" dir="auto">
                {accountInitials(webAccount.name)}
              </span>
            )}
          </button>
          {/* A guest's and the administration account's menu; a member has "Moj profil". */}
          <Link
            className="header-action menu-link"
            data-member={signedIn && !administration ? "" : undefined}
            data-pending={known === null ? "" : undefined}
            href={menuPath}
            prefetch={false}
            aria-label={t("Meni")}
          >
            <Icon name="menu" />
          </Link>
        </div>
        <nav
          ref={menu}
          id="site-navigation"
          data-design="app-menu"
          className="header-menu"
          aria-label={t("Glavna navigacija")}
          hidden={!open}
        >
          {loading && (
            <p className="header-menu-status" role="status">
              {t("Učitavamo nalog…")}
            </p>
          )}
          {summary === "failed" && (
            <p className="header-menu-status" role="alert">
              {t("Nalog trenutno nije dostupan. Osvježi stranicu ili pokušaj za nekoliko minuta.")}{" "}
              <button type="button" onClick={readAccess}>
                {t("Pokušaj ponovo")}
              </button>
            </p>
          )}
          {account && (
            <AccountQuickMenu
              key={account.id}
              account={account}
              close={closeMenu}
              currentHref={currentHref}
            />
          )}
          {account ? (
            <details className="header-more" key={`explore-${open}`}>
              <summary>
                {t("Istraži AhiBizz")} <Icon name="chevron" />
              </summary>
              {primary.filter((link) => !link.href.startsWith("/nalog")).map(destination)}
            </details>
          ) : (
            primary.map(destination)
          )}
          {access === "owner" &&
            (account?.administration
              ? administrationPlaces.map(destination)
              : destination({
                  href: "/administracija",
                  label: msg("Administracija"),
                  icon: "shield",
                }))}
          {business.length > 0 && (
            <details
              key={`business-${open}`}
              className="header-more"
              open={business.some((link) => link.href === currentHref)}
            >
              <summary>
                {t("Za djelatnosti")}
                <Icon name="chevron" />
              </summary>
              {business.map(destination)}
            </details>
          )}
          {places.map((group) => (
            <details
              className="header-more"
              key={`${group.id}-${open}`}
              open={group.rows.some((link) => link.href === currentHref)}
            >
              <summary>
                {t(group.title)}
                <Icon name="chevron" />
              </summary>
              {group.rows.map(destination)}
            </details>
          ))}
          {account && (
            <AccountMenuFooter key={`footer-${account.id}`} account={account} close={closeMenu} />
          )}
          {access === "guest" && (
            <div className="header-access">
              {accessLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  prefetch={false}
                  aria-current={currentHref === link.href ? "page" : undefined}
                  data-design="app-menu-item"
                  onClick={closeMenu}
                >
                  {t(link.label)}
                </Link>
              ))}
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
