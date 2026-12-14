"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { readOverview } from "../../lib/account-overview";
import { businessUuid, type CalendarKind, type CalendarTarget } from "../../lib/business-today";
import { navigation } from "../../lib/header-navigation";
import { timeoutSignal } from "../../lib/timeout-signal";

/** Up to two initials for the profile button, from the account's name. */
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
const readGapMs = 15000;

export type AccountCounts = { unread: number; businesses: number | null };
const none: AccountCounts = { unread: 0, businesses: null };

/**
 * How many message threads wait unread for this account and how many businesses it keeps, from
 * the existing account overview (`unreadThreads`, `businesses`). Read on start, on a change of
 * page and on focus; a failure shows no badge and no owner's switch.
 */
export function useAccountCounts(accountId: string | null): AccountCounts {
  const pathname = usePathname();
  const [counts, setCounts] = useState<AccountCounts>(none);
  const lastRead = useRef(0);
  const controller = useRef<AbortController | null>(null);

  const read = useCallback(
    (force = false) => {
      if (!accountId || controller.current || document.visibilityState === "hidden") return;
      if (!force && Date.now() - lastRead.current < readGapMs) return;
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
          if (!request.signal.aborted)
            setCounts({ unread: facts.unreadThreads, businesses: facts.businesses });
        } catch {
          if (!request.signal.aborted) setCounts(none);
        } finally {
          timed.clear();
          if (controller.current === request) controller.current = null;
        }
      })();
    },
    [accountId],
  );

  useEffect(() => {
    setCounts(none);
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

  return accountId ? counts : none;
}

const calendarCache = new Map<string, CalendarTarget | null>();
const calendarReads = new Map<string, Promise<CalendarTarget | null>>();
const calendarKinds: readonly CalendarKind[] = ["service", "rental", "stay"];

/** One read per account, shared by the header and the bar; a failure may be read again. */
function readOwnerCalendar(accountId: string): Promise<CalendarTarget | null> {
  const running = calendarReads.get(accountId);
  if (running) return running;
  let chosen: string | null = null;
  try {
    chosen = sessionStorage.getItem(`ahibizz:today-business:${accountId}`);
  } catch {
    // The first business is chosen instead.
  }
  const timed = timeoutSignal(new AbortController().signal, 10000);
  const read = (async () => {
    try {
      const response = await fetch(
        `/api/account/business-today${businessUuid(chosen) ? `?djelatnost=${chosen}` : ""}`,
        {
          cache: "no-store",
          credentials: "same-origin",
          mode: "same-origin",
          redirect: "error",
          headers: { "X-AhiBizz-Account-ID": accountId },
          signal: timed.signal,
        },
      );
      if (!response.ok) throw new Error("unavailable");
      const data = (await response.json()) as {
        accountId?: unknown;
        selectedId?: unknown;
        agendas?: { kind?: unknown }[];
      };
      const first = Array.isArray(data.agendas) ? data.agendas[0]?.kind : undefined;
      const kind = calendarKinds.find((known) => known === first);
      const next: CalendarTarget | null =
        data.accountId === accountId && businessUuid(data.selectedId) && kind
          ? { businessId: data.selectedId, kind }
          : null;
      calendarCache.set(accountId, next);
      return next;
    } catch {
      calendarReads.delete(accountId);
      return null;
    } finally {
      timed.clear();
    }
  })();
  calendarReads.set(accountId, read);
  return read;
}

/**
 * The owner's Kalendar: the calendar of the business chosen under "Danas u mojoj djelatnosti"
 * (the same choice, kept for the tab), read once per account from the existing reading of that
 * panel. Until it is known, or without a business, the tab opens Danas.
 */
export function useOwnerCalendar(accountId: string | null): CalendarTarget | null {
  const [target, setTarget] = useState<CalendarTarget | null>(
    accountId ? (calendarCache.get(accountId) ?? null) : null,
  );
  useEffect(() => {
    if (!accountId) {
      setTarget(null);
      return;
    }
    if (calendarCache.has(accountId)) {
      setTarget(calendarCache.get(accountId) ?? null);
      return;
    }
    let current = true;
    void readOwnerCalendar(accountId).then((next) => {
      if (current) setTarget(next);
    });
    return () => {
      current = false;
    };
  }, [accountId]);
  return accountId ? target : null;
}
