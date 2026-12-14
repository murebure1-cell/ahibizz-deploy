"use client";

import { useEffect, useSyncExternalStore } from "react";
import { type NavigationMode, type TabId, tabMode } from "../../lib/header-navigation";

/**
 * The person's mode: a customer or a business owner (Airbnb's traveling and hosting). Each tab
 * belongs to one mode, so the address itself says which bar to show; only Poruke is in both, and
 * there the bar keeps the mode the person was last in. That memory lives in this browser only
 * (like the theme before the account is read): it is presentation, never access.
 */
const storageKey = "ahibizz.navigation-mode.v1";
const listeners = new Set<() => void>();
let remembered: NavigationMode | null = null;

function read(): NavigationMode {
  if (remembered) return remembered;
  try {
    remembered = localStorage.getItem(storageKey) === "host" ? "host" : "user";
  } catch {
    remembered = "user";
  }
  return remembered;
}

function remember(mode: NavigationMode) {
  if (read() === mode) return;
  remembered = mode;
  try {
    localStorage.setItem(storageKey, mode);
  } catch {
    // Without storage the mode still follows the address; only Poruke falls back to the customer.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== storageKey) return;
    remembered = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The mode for this address: its tab's own, or the remembered one where both bars meet. */
export function useNavigationMode(tab: TabId | null): NavigationMode {
  const stored = useSyncExternalStore(subscribe, read, () => "user" as const);
  const own = tabMode(tab);
  useEffect(() => {
    if (own) remember(own);
  }, [own]);
  return own ?? stored;
}
