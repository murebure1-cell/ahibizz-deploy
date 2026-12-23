"use client";

import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { isAhiBizzAndroidLaunch } from "../../lib/android-association";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { msg } from "../../lib/i18n/translate";
import { type InstallWay, installOfferKey, installWay, offersInstall } from "../../lib/pwa-install";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { AppPermissionPrompt } from "./AppPermissions";
import { InstallHelp } from "./InstallHelp";
import styles from "./pwa.module.css";

type InstallPrompt = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
type InstallWindow = Window & {
  __ahibizzInstall?: InstallPrompt | null;
  __ahibizzInstalled?: boolean;
};

/** Where an install is: nothing yet, the browser's dialog open, accepted, and finished. */
export type InstallStage = "idle" | "prompting" | "installing" | "installed";

type PwaState = {
  /** Running as the installed app (or the Android app), not in a browser tab. */
  installed: boolean;
  stage: InstallStage;
  /** The browser offers its own install dialog, so one press installs. */
  canPrompt: boolean;
  way: InstallWay;
  /** Opens the browser's install dialog, or the one-line help where the browser has none. */
  install: () => Promise<void>;
};

const PwaContext = createContext<PwaState | null>(null);

export function AppPwaProvider({ children }: { children: ReactNode }) {
  const [installed, setInstalled] = useState(false);
  const [stage, setStage] = useState<InstallStage>("idle");
  const [canPrompt, setCanPrompt] = useState(false);
  const [way, setWay] = useState<InstallWay>("desktop");
  const [help, setHelp] = useState(false);
  const [offer, setOffer] = useState(false);
  const t = useT();
  const busy = useRef(false);
  const state = useRef({ installed, stage });
  state.current = { installed, stage };

  useEffect(() => {
    const win = window as InstallWindow;
    setWay(installWay(navigator.userAgent, navigator.maxTouchPoints));
    const media = window.matchMedia("(display-mode: standalone)");
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const browserViewport = viewport?.content;
    const check = () => {
      const standalone =
        media.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true ||
        isAhiBizzAndroidLaunch(document.referrer);
      setInstalled(standalone);
      if (standalone) document.documentElement.dataset.appDisplay = "standalone";
      else delete document.documentElement.dataset.appDisplay;
      if (viewport && browserViewport) {
        viewport.content = standalone
          ? `${browserViewport}, maximum-scale=1, user-scalable=no`
          : browserViewport;
      }
    };
    check();
    media.addEventListener("change", check);
    // The offer is caught in <head> (installCaptureBootstrap), so one that came early is kept.
    const ready = () => {
      setCanPrompt(Boolean(win.__ahibizzInstall));
      if (win.__ahibizzInstall) setStage("idle");
    };
    const done = () => {
      setCanPrompt(false);
      setHelp(false);
      setStage("installed");
    };
    ready();
    if (win.__ahibizzInstalled) done();
    window.addEventListener("ahibizz-installable", ready);
    window.addEventListener("ahibizz-installed", done);
    let registration: ServiceWorkerRegistration | undefined;
    const update = () => {
      if (document.visibilityState === "visible") void registration?.update().catch(() => {});
    };
    if ("serviceWorker" in navigator && window.isSecureContext) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((value) => {
          registration = value;
        })
        .catch(() => {});
    }
    document.addEventListener("visibilitychange", update);
    return () => {
      media.removeEventListener("change", check);
      window.removeEventListener("ahibizz-installable", ready);
      window.removeEventListener("ahibizz-installed", done);
      document.removeEventListener("visibilitychange", update);
      delete document.documentElement.dataset.appDisplay;
      if (viewport && browserViewport) viewport.content = browserViewport;
    };
  }, []);

  async function install() {
    if (state.current.installed || state.current.stage !== "idle" || busy.current) return;
    const win = window as InstallWindow;
    const event = win.__ahibizzInstall;
    if (!event) {
      setHelp(true);
      return;
    }
    // Each offer can be used once; keep prompt() inside this press's user activation.
    win.__ahibizzInstall = null;
    setCanPrompt(false);
    busy.current = true;
    setStage("prompting");
    try {
      await event.prompt();
      const choice = await event.userChoice;
      setStage((now) =>
        now === "installed" ? now : choice.outcome === "accepted" ? "installing" : "idle",
      );
    } catch {
      setStage("idle");
      setHelp(true);
    } finally {
      busy.current = false;
    }
  }

  // Every "Instaliraj" link (menu, header, footer, /uskoro) installs at once instead of leading
  // to /instaliraj; without JavaScript, or with a modifier key, the link still opens the page.
  const installRef = useRef(install);
  installRef.current = install;
  useEffect(() => {
    const press = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== "/instaliraj") return;
      if (window.location.pathname === "/instaliraj" || state.current.installed) return;
      if (state.current.stage !== "idle") return;
      event.preventDefault();
      void installRef.current();
    };
    document.addEventListener("click", press, true);
    return () => document.removeEventListener("click", press, true);
  }, []);

  // "Instaliraj AhiBizz" comes up by itself shortly after the visitor starts using the page
  // (lib/pwa-install.ts, offersInstall): never before the first tap, key or scroll, so it is never
  // the first thing a phone paints. The page settles first, so an install dialog the browser
  // offers late is already caught; the time is written when the offer shows, not when answered.
  useEffect(() => {
    let timer = 0;
    const events = ["pointerdown", "keydown", "scroll"] as const;
    const begin = () => {
      for (const name of events) window.removeEventListener(name, begin);
      timer = window.setTimeout(offerNow, 2500);
    };
    for (const name of events) window.addEventListener(name, begin, { passive: true, once: true });
    const offerNow = () => {
      try {
        if (state.current.stage !== "idle" || document.querySelector("dialog[open]")) return;
        // Never over a field somebody is typing in; the offer comes on the next page.
        if (document.activeElement?.matches("input, textarea, select")) return;
        const standalone =
          window.matchMedia("(display-mode: standalone)").matches ||
          (navigator as Navigator & { standalone?: boolean }).standalone === true ||
          isAhiBizzAndroidLaunch(document.referrer);
        if (
          !offersInstall({
            installed: standalone,
            playEdition: IS_PLAY_EDITION,
            framed: window.parent !== window,
            way: installWay(navigator.userAgent, navigator.maxTouchPoints),
            pathname: window.location.pathname,
            lastOffered: window.localStorage.getItem(installOfferKey),
            now: Date.now(),
          })
        )
          return;
        window.localStorage.setItem(installOfferKey, String(Date.now()));
        setOffer(true);
      } catch {
        // Storage is closed (private mode): no offer, rather than one on every page.
      }
    };
    return () => {
      for (const name of events) window.removeEventListener(name, begin);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <PwaContext.Provider value={{ installed, stage, canPrompt, way, install }}>
      {children}
      <Sheet
        open={offer && !installed}
        onClose={() => setOffer(false)}
        title={t("Instaliraj AhiBizz")}
        closeLabel={t("Zatvori")}
      >
        <p className={styles.offerText}>
          {t(
            "Radi kao aplikacija, odmah s početnog ekrana. Aplikacije za Play Store i App Store stižu uskoro.",
          )}
        </p>
        <button
          type="button"
          className={styles.install}
          onClick={() => {
            // install() first: the browser's dialog needs this press's own activation.
            void install();
            setOffer(false);
          }}
        >
          {t("Instaliraj")}
        </button>
      </Sheet>
      <InstallHelp open={help} way={way} onClose={() => setHelp(false)} />
      <AppPermissionPrompt />
    </PwaContext.Provider>
  );
}

/** The words on an install button for each stage; `idle` is the button's own label. */
export function installLabel(stage: InstallStage, idle: string) {
  if (stage === "prompting") return msg("Potvrdi u pregledniku");
  if (stage === "installing") return msg("Instalira se…");
  if (stage === "installed") return msg("Instalirano");
  return idle;
}

export function useAppPwa() {
  const context = useOptionalAppPwa();
  if (!context) throw new Error("PWA provider is missing");
  return context;
}

export function useOptionalAppPwa() {
  return useContext(PwaContext);
}
