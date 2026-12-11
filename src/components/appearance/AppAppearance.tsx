"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type Appearance,
  appearanceStorageKey,
  applyThemeColor,
  defaultAppearance,
  isAppearance,
  pageTheme,
  type ResolvedAppearance,
  resolveAppearance,
} from "../../lib/appearance";

type AppearanceContextValue = {
  appearance: Appearance;
  /** The theme on screen now: an explicit choice, or the device's for "system". */
  theme: ResolvedAppearance;
  setAppearance: (appearance: Appearance) => void;
  resetAppearance: () => void;
};
const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function AppAppearance({ children }: { children: ReactNode }) {
  const [appearance, setState] = useState<Appearance>(defaultAppearance);
  const [theme, setTheme] = useState<ResolvedAppearance>("dark");
  const current = useRef<Appearance>(defaultAppearance);
  const pathname = usePathname();
  const apply = useCallback((value: Appearance, path: string = window.location.pathname) => {
    current.current = value;
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    // An always-dark page ("Uskoro otvaramo") is drawn dark; the stored choice is kept.
    const resolved = pageTheme(resolveAppearance(value, systemDark), path);
    document.documentElement.dataset.appearance = value;
    document.documentElement.dataset.theme = resolved;
    applyThemeColor(resolved, path);
    setState(value);
    setTheme(resolved);
  }, []);
  const setAppearance = useCallback(
    (value: Appearance) => {
      if (!isAppearance(value)) return;
      try {
        window.localStorage.setItem(appearanceStorageKey, value);
      } catch {
        // Theme changes still work when browser storage is unavailable.
      }
      apply(value);
    },
    [apply],
  );
  const resetAppearance = useCallback(() => {
    try {
      window.localStorage.removeItem(appearanceStorageKey);
    } catch {
      // Storage is optional; never block logout on it.
    }
    apply(defaultAppearance);
  }, [apply]);

  useEffect(() => {
    let cached: unknown;
    try {
      cached = window.localStorage.getItem(appearanceStorageKey);
    } catch {}
    apply(isAppearance(cached) ? cached : defaultAppearance);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const systemChanged = () => apply(current.current);
    const storageChanged = (event: StorageEvent) => {
      if (
        (event.key === appearanceStorageKey || event.key === null) &&
        event.storageArea === window.localStorage
      )
        apply(isAppearance(event.newValue) ? event.newValue : defaultAppearance);
    };
    media.addEventListener("change", systemChanged);
    window.addEventListener("storage", storageChanged);
    return () => {
      media.removeEventListener("change", systemChanged);
      window.removeEventListener("storage", storageChanged);
    };
  }, [apply]);

  // A page change can redraw the browser bar's tag with the light default, and a page may be
  // always dark ("Uskoro otvaramo"): the current choice is drawn again for each page. A layout
  // effect, so entering or leaving such a page switches the theme before the new page is painted.
  // On first load the stored choice is not read yet; the first-paint script has already drawn it
  // and the effect above repeats it, so nothing flicks.
  useLayoutEffect(() => {
    apply(current.current, pathname ?? window.location.pathname);
  }, [apply, pathname]);

  return (
    <AppearanceContext.Provider value={{ appearance, theme, setAppearance, resetAppearance }}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppAppearance(): AppearanceContextValue {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error("appearance_provider_required");
  return value;
}

/**
 * The appearance setting where it may be missing: the designer's preview frame draws the site
 * header without the provider (its theme comes from the designer, not from the stored choice).
 */
export function useOptionalAppAppearance(): AppearanceContextValue | null {
  return useContext(AppearanceContext);
}
