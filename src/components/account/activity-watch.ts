"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { ActivityRow } from "../../lib/activity";
import { activityArrival } from "../../lib/arrivals";

/** The signed-in account's notifications are read again this often while the page is visible. */
export const activityPollMs = 10000;

type Listener = () => void;
let unread = 0;
/* The count the dot last popped for: the dot pops once when unread rises above it, not again
   each time a hidden menu or the header shows it. Reading lowers it, so the next arrival pops. */
let popped = 0;
const listeners = new Set<Listener>();

function publish(next: number) {
  if (next === unread) return;
  unread = next;
  if (popped > next) popped = next;
  for (const listener of listeners) listener();
}
function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True when this many unread notifications are more than the dot last popped for. */
export function dotShouldPop(count: number): boolean {
  return count > popped;
}

/** Records that the dot popped for this many unread notifications. */
export function recordDotPop(count: number) {
  if (count > popped) popped = count;
}

/** How many notifications wait unread, as the last read saw them; 0 before the first read. */
export function useUnreadActivity(): number {
  return useSyncExternalStore(
    subscribe,
    () => unread,
    () => 0,
  );
}

/**
 * Reads the account's notifications while the page is visible (on focus and every 10 s) and calls
 * `onArrival` with the newest unread one that the previous read did not have. The first read only
 * sets the baseline. A signed-out answer or another account stops the reading.
 */
export function useActivityWatch(
  accountId: string,
  onArrival: (row: ActivityRow & { label: string }) => void,
) {
  const handler = useRef(onArrival);
  useEffect(() => {
    handler.current = onArrival;
  });
  useEffect(() => {
    let alive = true,
      seen: Set<string> | null = null,
      controller: AbortController | null = null,
      stopped = false;
    publish(0);
    async function read() {
      if (!alive || stopped || controller || document.visibilityState !== "visible") return;
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/account/activity", {
          cache: "no-store",
          credentials: "same-origin",
          signal: request.signal,
        });
        if (!alive) return;
        if (response.status === 401 || response.status === 403) {
          stopped = true;
          publish(0);
          return;
        }
        if (!response.ok) return;
        const value = (await response.json()) as {
          accountId?: unknown;
          unread?: unknown;
          items?: unknown;
        };
        if (!alive) return;
        if (value.accountId !== accountId) {
          stopped = true;
          publish(0);
          return;
        }
        const items = Array.isArray(value.items)
          ? (value.items as (ActivityRow & { label: string })[]).filter(
              (row) =>
                row &&
                typeof row.id === "string" &&
                Number.isSafeInteger(row.version) &&
                typeof row.unread === "boolean" &&
                typeof row.label === "string",
            )
          : [];
        const result = activityArrival(seen, items);
        seen = result.seen;
        publish(typeof value.unread === "number" && value.unread > 0 ? value.unread : 0);
        if (result.arrived) handler.current(result.arrived);
      } catch {
        /* A missed read is tried again on the next tick. */
      } finally {
        if (controller === request) controller = null;
      }
    }
    const visibility = () => void read();
    const timer = window.setInterval(() => void read(), activityPollMs);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("focus", visibility);
    void read();
    return () => {
      alive = false;
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("focus", visibility);
      publish(0);
    };
  }, [accountId]);
}
