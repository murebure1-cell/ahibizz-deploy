"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { prefersReducedMotion, toastEnterMs, toastLeaveMs, toastVisibleMs } from "../../lib/motion";
import { Icon } from "../Icon";
import styles from "./toast.module.css";

type ToastItem = { id: number; message: string; leaving: boolean };
type ShowToast = (message: string) => void;

const ToastContext = createContext<ShowToast | null>(null);
const noToast: ShowToast = () => {};

/** Shows a short confirmation at the foot of the screen; a no-op outside the provider. */
export function useToast(): ShowToast {
  return useContext(ToastContext) ?? noToast;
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

  return (
    <ToastContext.Provider value={show}>
      {children}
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
    </ToastContext.Provider>
  );
}
