"use client";

import Link from "next/link";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  bannerEnterMs,
  bannerLeaveMs,
  bannerVisibleMs,
  prefersReducedMotion,
  toastEnterMs,
  toastLeaveMs,
  toastVisibleMs,
} from "../../lib/motion";
import { AhiMark } from "../AhiMark";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./toast.module.css";

type ToastItem = { id: number; message: string; leaving: boolean };
type ShowToast = (message: string) => void;
/** Something new for the top banner: who or what it is from, one line, and where it leads. */
export type Banner = { title: string; text: string; href?: string };
type BannerItem = Banner & { id: number; leaving: boolean };
type ShowBanner = (banner: Banner) => void;

const ToastContext = createContext<ShowToast | null>(null);
const BannerContext = createContext<ShowBanner | null>(null);
const noToast: ShowToast = () => {};
const noBanner: ShowBanner = () => {};

/** Shows a short confirmation at the foot of the screen; a no-op outside the provider. */
export function useToast(): ShowToast {
  return useContext(ToastContext) ?? noToast;
}

/** Shows something new (a message, a notification) at the top of the screen; a no-op outside the provider. */
export function useBanner(): ShowBanner {
  return useContext(BannerContext) ?? noBanner;
}

function bannerInitials(title: string) {
  return title
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}

/**
 * One confirmation at a time ("Sačuvano.", "Link je kopiran."): it slides up above the dock,
 * stays readable, then leaves the same way. A new one replaces the current one. The live region
 * is always mounted, so screen readers hear each message once; pointing at it holds it.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [held, setHeld] = useState(false);
  const sequence = useRef(0);
  const show = useCallback<ShowToast>((message) => {
    const text = message.trim();
    if (!text) return;
    sequence.current += 1;
    setHeld(false);
    setToast({ id: sequence.current, message: text, leaving: false });
  }, []);

  const id = toast?.id,
    leaving = toast?.leaving;
  useEffect(() => {
    if (id === undefined || leaving || held) return;
    const timer = window.setTimeout(
      () => setToast((current) => (current?.id === id ? { ...current, leaving: true } : current)),
      toastEnterMs + toastVisibleMs,
    );
    return () => window.clearTimeout(timer);
  }, [id, leaving, held]);
  useEffect(() => {
    if (id === undefined || !leaving) return;
    const timer = window.setTimeout(
      () => setToast((current) => (current?.id === id ? null : current)),
      prefersReducedMotion() ? 0 : toastLeaveMs,
    );
    return () => window.clearTimeout(timer);
  }, [id, leaving]);

  const t = useT();
  const [banner, setBanner] = useState<BannerItem | null>(null);
  const [bannerHeld, setBannerHeld] = useState(false);
  const showBanner = useCallback<ShowBanner>(({ title, text, href }) => {
    const name = title.trim(),
      line = text.trim();
    if (!name && !line) return;
    sequence.current += 1;
    setBannerHeld(false);
    setBanner({ id: sequence.current, title: name, text: line, href, leaving: false });
  }, []);
  const bannerId = banner?.id,
    bannerLeaving = banner?.leaving;
  useEffect(() => {
    if (bannerId === undefined || bannerLeaving || bannerHeld) return;
    const timer = window.setTimeout(
      () =>
        setBanner((current) =>
          current?.id === bannerId ? { ...current, leaving: true } : current,
        ),
      bannerEnterMs + bannerVisibleMs,
    );
    return () => window.clearTimeout(timer);
  }, [bannerId, bannerLeaving, bannerHeld]);
  useEffect(() => {
    if (bannerId === undefined || !bannerLeaving) return;
    const timer = window.setTimeout(
      () => setBanner((current) => (current?.id === bannerId ? null : current)),
      prefersReducedMotion() ? 0 : bannerLeaveMs,
    );
    return () => window.clearTimeout(timer);
  }, [bannerId, bannerLeaving]);

  const bannerBody = banner && (
    <>
      <span className={styles.avatar} aria-hidden="true">
        {bannerInitials(banner.title) || <AhiMark size={20} />}
      </span>
      <span className={styles.bannerText}>
        {banner.title && <strong dir="auto">{banner.title}</strong>}
        {banner.text && <span dir="auto">{banner.text}</span>}
      </span>
      <small className={styles.when}>{t("sad")}</small>
    </>
  );
  const bannerProps = banner && {
    className: styles.banner,
    "data-banner": banner.leaving ? "leaving" : "shown",
    onPointerEnter: (event: { pointerType: string }) => {
      if (event.pointerType === "mouse") setBannerHeld(true);
    },
    onPointerLeave: () => setBannerHeld(false),
  };

  return (
    <ToastContext.Provider value={show}>
      <BannerContext.Provider value={showBanner}>
        {children}
        {/* The top banner for something new (AnimObavijest); it never shares the foot with the toast. */}
        <div className={styles.bannerRegion} role="status" aria-live="polite" aria-atomic="true">
          {banner &&
            bannerProps &&
            (banner.href ? (
              <Link
                key={banner.id}
                href={banner.href}
                prefetch={false}
                {...bannerProps}
                onClick={() =>
                  setBanner((current) =>
                    current?.id === banner.id ? { ...current, leaving: true } : current,
                  )
                }
              >
                {bannerBody}
              </Link>
            ) : (
              <div key={banner.id} {...bannerProps}>
                {bannerBody}
              </div>
            ))}
        </div>
        <div className={styles.region} role="status" aria-live="polite" aria-atomic="true">
          {toast && (
            <div
              key={toast.id}
              className={styles.toast}
              data-toast={toast.leaving ? "leaving" : "shown"}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setHeld(true);
              }}
              onPointerLeave={() => setHeld(false)}
            >
              <span className={styles.mark} aria-hidden="true">
                <Icon name="check" />
              </span>
              {toast.message}
            </div>
          )}
        </div>
      </BannerContext.Provider>
    </ToastContext.Provider>
  );
}
