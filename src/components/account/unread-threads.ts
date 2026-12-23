"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { readOverview } from "../../lib/account-overview";
import { timeoutSignal } from "../../lib/timeout-signal";
import { useUnreadActivity } from "./activity-watch";

let unread = 0;
const listeners = new Set<() => void>();
function publish(next: number) {
  if (next === unread) return;
  unread = next;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** How many conversations wait unread, as the header's last read saw them; 0 before the first. */
export function useUnreadThreads(): number {
  return useSyncExternalStore(
    subscribe,
    () => unread,
    () => 0,
  );
}

/** Re-reads wait this long, so moving between pages does not read the overview each time. */
const readGapMs = 15000;

/**
 * Reads `unreadThreads` of the account's overview for `useUnreadThreads`: on start, on a change of
 * page, on focus and when the bell's number changes. The header runs it once; a failure shows none.
 */
export function useUnreadThreadsWatch(accountId: string | null) {
  const pathname = usePathname();
  const notices = useUnreadActivity();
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
          if (!request.signal.aborted) publish(facts.unreadThreads);
        } catch {
          if (!request.signal.aborted) publish(0);
        } finally {
          timed.clear();
          if (controller.current === request) controller.current = null;
        }
      })();
    },
    [accountId],
  );

  useEffect(() => {
    publish(0);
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
    read(left === "/nalog");
  }, [pathname, read]);

  // A conversation that is read takes its notice with it: a fallen number is read at once.
  const previousNotices = useRef(notices);
  useEffect(() => {
    const before = previousNotices.current;
    if (before === notices) return;
    previousNotices.current = notices;
    read(notices < before);
  }, [notices, read]);
}
