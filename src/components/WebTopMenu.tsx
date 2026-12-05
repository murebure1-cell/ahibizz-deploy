"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { readOverview } from "../lib/account-overview";
import type { HeaderAccess } from "../lib/header-access";
import { navigation, webMenuCurrent, webMenuDestinations } from "../lib/header-navigation";
import { timeoutSignal } from "../lib/timeout-signal";
import { Icon } from "./Icon";
import { useT } from "./i18n/LocaleProvider";

/**
 * The web top menu (from 1000px, drawing Početna 2026-12-01): the same destinations as the phone
 * dock, as words in the bar. Below 1000px it is not shown (globals.css) and the dock stays.
 * `static` is the server-rendered stand-in until the address's query can be read.
 */
type MenuProps = { access: HeaderAccess; administration: boolean; unread: number };

export function WebTopMenu({
  access,
  administration = false,
  unread = 0,
  static: isStatic = false,
}: {
  access: HeaderAccess;
  /** The separate administration account: the administration in place of its own messages. */
  administration?: boolean;
  unread?: number;
  static?: boolean;
}) {
  return isStatic ? (
    <StaticMenu access={access} administration={administration} unread={unread} />
  ) : (
    <LiveMenu access={access} administration={administration} unread={unread} />
  );
}

function StaticMenu(props: MenuProps) {
  const pathname = usePathname();
  return <MenuLinks {...props} current={webMenuCurrent(pathname, new URLSearchParams())} />;
}

function LiveMenu(props: MenuProps) {
  const pathname = usePathname();
  const search = useSearchParams();
  return (
    <MenuLinks
      {...props}
      current={webMenuCurrent(pathname, new URLSearchParams(search?.toString()))}
    />
  );
}

function MenuLinks({
  access,
  administration,
  unread,
  current,
}: MenuProps & { current: string | null }) {
  const t = useT();
  return (
    <nav className="header-nav" aria-label={t("Glavni meni")} data-design="web-menu">
      {webMenuDestinations(access, administration).map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          className="header-nav-link"
          aria-current={current === href ? "page" : undefined}
        >
          {t(label)}
          {href === navigation.messages && unread > 0 && (
            <span className="header-nav-badge">
              <span aria-hidden="true">{unread > 99 ? "99+" : unread}</span>
              <span className="header-hidden-text">
                {t("Nepročitanih razgovora: {count}", { count: unread })}
              </span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

/**
 * The place chip on the right of the web bar: the place the visitor chose in this address, or
 * "Sve lokacije". It never names a location the visitor did not give; it leads to search.
 */
export function WebPlaceChip({ static: isStatic = false }: { static?: boolean }) {
  return isStatic ? <PlaceChipLink place={null} /> : <LivePlaceChip />;
}

function LivePlaceChip() {
  const search = useSearchParams();
  const place = search?.get("mjesto")?.trim().slice(0, 60) || null;
  return <PlaceChipLink place={place} />;
}

function PlaceChipLink({ place }: { place: string | null }) {
  const t = useT();
  const label = place ?? t("Sve lokacije");
  return (
    <Link
      className="header-place"
      href={
        place ? `${navigation.search}?${new URLSearchParams({ mjesto: place })}` : navigation.search
      }
      prefetch={false}
      aria-label={t("Mjesto: {place}", { place: label })}
    >
      <Icon name="pin" aria-hidden="true" />
      <span dir="auto">{label}</span>
    </Link>
  );
}

/** Up to two initials for the avatar button, from the account's name. */
export function accountInitials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "");
  return letters.join("").toUpperCase();
}

/** Re-reads wait this long, so moving between pages does not read the overview each time. */
const unreadReadGapMs = 15000;

/**
 * How many message threads wait unread for this account, from the existing account overview
 * (`unreadThreads`). Read on start, on a change of page and on focus; any failure shows no badge.
 */
export function useUnreadThreads(accountId: string | null): number {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const lastRead = useRef(0);
  const controller = useRef<AbortController | null>(null);

  const read = useCallback(
    (force = false) => {
      if (!accountId || controller.current || document.visibilityState === "hidden") return;
      if (!force && Date.now() - lastRead.current < unreadReadGapMs) return;
      lastRead.current = Date.now();
      const request = new AbortController();
      controller.current = request;
      const timed = timeoutSignal(request.signal, 10000);
      void (async () => {
        try {
          const response = await fetch("/api/account/overview", {
            credentials: "same-origin",
            mode: "same-origin",
            redirect: "error",
            cache: "no-store",
            signal: timed.signal,
          });
          if (!response.ok) throw new Error("Overview unavailable");
          const facts = readOverview(await response.json(), accountId);
          if (!request.signal.aborted) setUnread(facts.unreadThreads);
        } catch {
          if (!request.signal.aborted) setUnread(0);
        } finally {
          timed.clear();
          if (controller.current === request) controller.current = null;
        }
      })();
    },
    [accountId],
  );

  useEffect(() => {
    setUnread(0);
    lastRead.current = 0;
    if (!accountId) return;
    read(true);
    const onFocus = () => read();
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      controller.current?.abort();
      controller.current = null;
    };
  }, [accountId, read]);

  // Leaving the account area (where messages are read) reads again at once; other pages wait.
  const previousPath = useRef(pathname);
  useEffect(() => {
    const left = previousPath.current;
    if (left === pathname) return;
    previousPath.current = pathname;
    read(left === navigation.account);
  }, [pathname, read]);

  return accountId ? unread : 0;
}
