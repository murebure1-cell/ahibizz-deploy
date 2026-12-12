"use client";

import { useEffect, useRef, useState } from "react";
import type { FrameEvent } from "../../lib/billing-frame";
import { probaCheckoutSession } from "../../lib/proba-checkout";
import styles from "./billing.module.css";
import { ProbaCheckout } from "./ProbaCheckout";

/**
 * Dodo's checkout frame inside our page: the card fields and the pay button are Dodo's, drawn
 * in its own iframe. This is the only file that touches Dodo's browser library, and it loads it
 * on demand, so the library is its own chunk that only the payment page fetches.
 *
 * Events from the frame are hints for the interface. None of them grants anything, and the frame
 * never navigates the page: the server decides what was paid.
 *
 * The trial app (docs/handover/PROBA.md, part 7) pays through its own simulator: its checkout is
 * a page of this very site, so its panel is drawn here instead and Dodo's library is not loaded.
 * The server hands out such an address only there; anywhere else the panel finds nothing.
 */
export type { FrameEvent } from "../../lib/billing-frame";
export const frameElementId = "dodo-inline-checkout";

// The library is initialised once per page load; its one callback hands each event to whichever
// frame is open at the moment.
let initialised = false;
const listener: { current: ((event: FrameEvent) => void) | null } = { current: null };

type FrameProps = {
  checkoutUrl: string;
  mode: "test" | "live";
  onEvent: (event: FrameEvent) => void;
  /** The library could not be loaded or the frame could not be opened. */
  onUnavailable: () => void;
};

export function DodoFrame({
  onCancel,
  ...frame
}: FrameProps & {
  /** "Odustani" in the trial app's panel; Dodo's own frame has no such button. */
  onCancel?: () => void;
}) {
  const probaSession =
    typeof window === "undefined"
      ? null
      : probaCheckoutSession(frame.checkoutUrl, window.location.origin);
  if (probaSession)
    return (
      <div className={styles.frameBody}>
        <ProbaCheckout
          sessionId={probaSession}
          onEvent={frame.onEvent}
          onUnavailable={frame.onUnavailable}
          onCancel={onCancel}
        />
      </div>
    );
  return <DodoLibraryFrame {...frame} />;
}

function DodoLibraryFrame({ checkoutUrl, mode, onEvent, onUnavailable }: FrameProps) {
  const [ready, setReady] = useState(false);
  const handlers = useRef({ onEvent, onUnavailable });
  handlers.current = { onEvent, onUnavailable };
  useEffect(() => {
    let active = true;
    let close: (() => void) | null = null;
    setReady(false);
    listener.current = (event) => {
      if (!active) return;
      if (event.event_type === "checkout.opened" || event.event_type === "checkout.form_ready")
        setReady(true);
      handlers.current.onEvent(event);
    };
    void (async () => {
      try {
        const { DodoPayments } = await import("dodopayments-checkout");
        if (!active) return;
        if (!initialised) {
          DodoPayments.Initialize({
            mode,
            displayType: "inline",
            onEvent: (event) => listener.current?.(event),
          });
          initialised = true;
        }
        // Only one frame exists at a time.
        if (DodoPayments.Checkout.isOpen()) DodoPayments.Checkout.close();
        close = () => DodoPayments.Checkout.close();
        DodoPayments.Checkout.open({
          checkoutUrl,
          elementId: frameElementId,
          options: { showTimer: false, showSecurityBadge: false, manualRedirect: true },
        });
      } catch {
        if (active) handlers.current.onUnavailable();
      }
    })();
    return () => {
      active = false;
      listener.current = null;
      try {
        close?.();
      } catch {
        /* The frame was already gone. */
      }
    };
  }, [checkoutUrl, mode]);
  return (
    <div className={styles.frameBody}>
      {!ready && <div className={styles.frameSkeleton} aria-hidden="true" />}
      <div id={frameElementId} className={styles.frameHost} />
    </div>
  );
}
