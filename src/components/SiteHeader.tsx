"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { accountShortcuts } from "../lib/account-shortcuts";
import { menuPath } from "../lib/app-menu";
import { IS_PLAY_EDITION } from "../lib/distribution";
import { homePath } from "../lib/front-page";
import {
  type HeaderAccess,
  type HeaderAccessRequest,
  type HeaderMenuAccount,
  headerMenuRequest,
  shareHeaderAccount,
} from "../lib/header-access";
import {
  administrationArea,
  headerCurrentDestination,
  headerMenuGroups,
  hostTabs,
  navigation,
  tabRoot,
} from "../lib/header-navigation";
import { moderationPaths } from "../lib/moderation";
import { timeoutSignal } from "../lib/timeout-signal";
import { AccountMenuFooter, AccountQuickMenu } from "./account/AccountQuickMenu";
import { UnreadDot } from "./account/UnreadDot";
import { AhiLogo } from "./brand/AhiLogo";
import { Icon } from "./Icon";
import { useT } from "./i18n/LocaleProvider";
import { useNavigationPending } from "./NavigationProgress";
import { AdminHeaderEnd, AdminHeaderTabs } from "./navigation/AdminHeaderTabs";
import { accountInitials, useAccountCounts, useOwnerCalendar } from "./navigation/account-counts";
import styles from "./navigation/navigation.module.css";
import { useNavigationMode } from "./navigation/navigation-mode";
import { useOptionalAppPwa } from "./pwa/AppPwa";
import phone from "./site-header-phone.module.css";

/**
 * The app's header in the fifth redesign (docs/DEFINICIJA.md, part 8; Airbnb's web). On a
 * computer: the logo, the search pill in the middle (the business owner's tabs in that mode, the
 * administration's tabs in the administration and the content) and the profile button, three
 * lines and the round initials, with the menu of everything else. On a phone the bar below
 * carries the places, so the header keeps the logo, the bell and, where no bar leads there, the
 * way to the menu.
 */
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
  // The address's query, reported from below a Suspense boundary (useSearchParams).
  const [query, setQuery] = useState("");
  const params = useMemo(() => new URLSearchParams(query), [query]);
  // "failed": the account could not be read (no answer, a timeout or a server fault) and may be read again.
  const [summary, setSummary] = useState<
    HeaderMenuAccount | "guest" | "unknown" | "failed" | "loading"
  >("loading");
  const account = typeof summary === "object" ? summary : null;
  const loading = summary === "loading";
  const access: HeaderAccess = account?.role ?? (summary === "guest" ? "guest" : "unknown");
  // The header keeps the last account it read: a read cleared while the window is in the
  // background must not take the bell, the switch and the initials away. A new answer replaces it.
  const [known, setKnown] = useState<HeaderMenuAccount | "guest" | null>(null);
  if (account && known !== account) setKnown(account);
  else if (summary === "guest" && known !== "guest") setKnown("guest");
  else if (summary === "unknown" && known !== null) setKnown(null);
  const webAccount = known === "guest" ? null : known;
  const webAccess: HeaderAccess = webAccount?.role ?? (known === "guest" ? "guest" : "unknown");
  const signedIn = webAccess === "member" || webAccess === "owner";
  // The separate administration account sees only the administration (owner, 2026-12-03): no
  // messages, appointments, businesses or switch of its own. Presentation only.
  const administration = webAccount?.administration === true;
  const personal = signedIn && webAccount !== null && !administration;
  // The designer's preview draws a header of its own with a made-up guest; it shares nothing.
  const preview = request !== undefined;
  const root = tabRoot(pathname, params);
  const mode = useNavigationMode(root);
  const host = personal && mode === "host";
  // The design simulator's frame lives under /sadrzaj but draws the app a visitor sees, so its
  // preview header is never the administration's (prototype v5, sadrzaj/izgled).
  const adminArea = administrationArea(pathname) && !preview;
  // An inspector's tasks (prototype v5 "Pogled inspektora"): on a computer the header names the
  // place and leaves the search out. Only the computer's part; the phone stays as is.
  const inspectionArea =
    !adminArea &&
    (pathname === moderationPaths.inspection ||
      pathname.startsWith(`${moderationPaths.inspection}/`));
  const counts = useAccountCounts(personal ? webAccount.id : null);
  const calendar = useOwnerCalendar(host ? webAccount.id : null);
  // A signed-in phone reaches the footer's links through the menu (globals.css hides it there).
  useEffect(() => {
    if (signedIn) document.documentElement.dataset.signedIn = "";
    else delete document.documentElement.dataset.signedIn;
  }, [signedIn]);
  // The phone's bar stands apart from the header and follows the account read here.
  const shared = webAccount
    ? {
        id: webAccount.id,
        name: webAccount.name,
        owner: webAccount.role === "owner",
        administration,
        unread: personal ? counts.unread : 0,
        businesses: personal ? counts.businesses : null,
      }
    : null;
  useEffect(() => {
    if (!preview) shareHeaderAccount(shared);
  });
  useEffect(() => {
    if (!preview) return () => shareHeaderAccount(null);
  }, [preview]);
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
  const groups = headerMenuGroups(access, {
    installed,
    playEdition: IS_PLAY_EDITION,
    supportAvailable,
    administration: account?.administration === true,
    mode: host ? "host" : "user",
  });
  // Airbnb's "Switch to hosting": for a person who keeps a business, and back again.
  const switchTo =
    !personal || adminArea
      ? null
      : host
        ? { href: navigation.account, label: t("Pređi na korisnika") }
        : (counts.businesses ?? 0) > 0
          ? { href: navigation.today, label: t("Pređi na vlasnika djelatnosti") }
          : null;
  // On a phone the menu is a screen of its own; where the bar shows Profil or the owner's Meni,
  // the way to it is there, so the header leaves it out.
  const phoneMenu = !personal || root === null;
  const ownerTabs = hostTabs(calendar).filter((tab) => tab.id !== "hostMenu");
  const ownerCurrent = !calendar && root === "calendar" ? "today" : root;

  return (
    <header
      ref={header}
      // At a tab's root the phone shows the screen's own title instead (site-header-phone).
      className={`site-header ${styles.header}${root !== null && !adminArea ? ` ${phone.phoneRoot}` : ""}`}
      data-design="app-header"
    >
      <Suspense>
        <QueryReporter onQuery={setQuery} />
      </Suspense>
      <div className={`container ${styles.inner}${adminArea ? ` ${styles.innerAdmin}` : ""}`}>
        <div className={styles.start}>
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
          {adminArea && (
            <span className={styles.areaFit}>
              <span className={`${styles.area} ${styles.areaBesideTabs}`}>
                {t("Administracija")}
              </span>
            </span>
          )}
          {inspectionArea && (
            <span className={`${styles.area} ${styles.desktopOnly}`}>{t("Inspekcija")}</span>
          )}
        </div>
        <div className={styles.center}>
          {adminArea ? (
            <AdminHeaderTabs
              pathname={pathname}
              query={params}
              accountId={webAccount?.id ?? null}
            />
          ) : host ? (
            <nav className={styles.tabs} aria-label={t("Navigacija vlasnika djelatnosti")}>
              {ownerTabs.map((tab) => (
                <Link
                  key={tab.id}
                  href={tab.href}
                  prefetch={false}
                  className={styles.tab}
                  aria-current={ownerCurrent === tab.id ? "page" : undefined}
                >
                  {t(tab.label)}
                  {tab.id === "messages" && counts.unread > 0 ? (
                    <span className={styles.dot}>
                      <span className={styles.srOnly}>
                        {t("Nepročitanih razgovora: {count}", { count: counts.unread })}
                      </span>
                    </span>
                  ) : null}
                </Link>
              ))}
            </nav>
          ) : inspectionArea ? null : (
            <SearchPill place={params.get("mjesto")} />
          )}
        </div>
        <div className={styles.end}>
          {/* Administration on a computer (prototype v5): the theme and the bell, then the
              profile button below drawn as the avatar. Only this block; the phone stays as is. */}
          {adminArea && !preview && <AdminHeaderEnd />}
          {switchTo && (
            <Link className={styles.switch} href={switchTo.href} prefetch={false} data-mode-switch>
              {switchTo.label}
            </Link>
          )}
          {/* While a read is cleared in the background the bell stays, from the last account. */}
          {personal && (
            <Link
              className={styles.round}
              href={accountShortcuts.notifications}
              prefetch={false}
              aria-label={t("Obavijesti")}
              data-header-bell
              onClick={closeMenu}
            >
              <Icon name="bell" />
              <UnreadDot placement="corner" />
            </Link>
          )}
          <button
            ref={toggle}
            className={styles.profile}
            data-design="app-toggle"
            type="button"
            // The initials shown on the button lead its name, so saying what one sees works.
            aria-label={`${webAccount && !administration ? `${accountInitials(webAccount.name)} ` : ""}${
              open ? t("Zatvori meni") : t("Otvori meni")
            }`}
            aria-expanded={open}
            aria-controls="site-navigation"
            onClick={() => {
              if (open) {
                closeMenu();
                return;
              }
              setCurrentHref(headerCurrentDestination(pathname, params));
              setOpen(true);
              readAccess();
            }}
          >
            <Icon name="menu" />
            <span
              className={styles.avatar}
              data-guest={webAccount ? undefined : ""}
              aria-hidden="true"
            >
              {!webAccount ? (
                <Icon name="user" />
              ) : administration ? (
                <Icon name="shield" />
              ) : (
                <span dir="auto">{accountInitials(webAccount.name) || "A"}</span>
              )}
            </span>
          </button>
          {phoneMenu && (
            <Link
              className={`${styles.round} ${styles.phoneOnly}`}
              href={menuPath}
              prefetch={false}
              aria-label={t("Meni")}
            >
              <Icon name="menu" />
            </Link>
          )}
        </div>
        <nav
          ref={menu}
          id="site-navigation"
          data-design="app-menu"
          className={styles.dropdown}
          aria-label={t("Meni")}
          hidden={!open}
        >
          {loading && open && (
            <p className={styles.status} role="status">
              {t("Učitavamo nalog…")}
            </p>
          )}
          {summary === "failed" && (
            <p className={styles.status} role="alert">
              {t("Nalog trenutno nije dostupan.")}{" "}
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
              mode={host ? "host" : "user"}
            />
          )}
          {groups.map((group) => (
            <div key={group.id} className={styles.group}>
              {group.title && <h3>{t(group.title)}</h3>}
              {group.items.map((link, index) => (
                <Link
                  key={link.href}
                  href={link.href}
                  prefetch={false}
                  className={styles.menuRow}
                  aria-current={currentHref === link.href ? "page" : undefined}
                  data-design="app-menu-item"
                  onClick={closeMenu}
                >
                  <Icon name={link.icon} />
                  <span>
                    {group.id === "access" && index === 0 ? (
                      <strong>{t(link.label)}</strong>
                    ) : (
                      t(link.label)
                    )}
                  </span>
                </Link>
              ))}
            </div>
          ))}
          <AccountMenuFooter
            key={`footer-${account?.id ?? "guest"}`}
            account={account}
            close={closeMenu}
          />
        </nav>
      </div>
    </header>
  );
}

/** Tells the header the address's query; useSearchParams waits below a Suspense boundary. */
function QueryReporter({ onQuery }: { onQuery: (query: string) => void }) {
  const query = useSearchParams()?.toString() ?? "";
  useEffect(() => onQuery(query), [query, onQuery]);
  return null;
}

/** Airbnb's small search pill: "Šta tražiš?" and the place, leading to search. */
function SearchPill({ place }: { place: string | null }) {
  const t = useT();
  const where = place?.trim().slice(0, 60) || null;
  return (
    <Link
      className={styles.search}
      href={
        where ? `${navigation.search}?${new URLSearchParams({ mjesto: where })}` : navigation.search
      }
      prefetch={false}
      data-search-pill
    >
      <span>{t("Šta tražiš?")}</span>
      <span className={styles.searchWhere} data-place={where ? "" : undefined} dir="auto">
        {where ?? t("Gdje")}
      </span>
      <span className={styles.searchButton} aria-hidden="true">
        <Icon name="search" />
      </span>
    </Link>
  );
}
