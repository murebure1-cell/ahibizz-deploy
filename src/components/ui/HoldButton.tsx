"use client";

import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { holdMs, holdReleaseMs, prefersReducedMotion } from "../../lib/motion";
import styles from "./hold-button.module.css";

type Phase = "idle" | "holding" | "releasing" | "done";

/**
 * A press shorter than this is not a person holding: touch screen readers deliver their double
 * tap as a pointer press and release in the same instant, and that activation acts at once.
 */
export const holdTapMs = 50;

/** A click belongs to the pointer release before it only when it follows that release this closely. */
const clickAfterReleaseMs = 1000;

/**
 * The last step of a destructive confirmation (AnimDodiri "Drži za brisanje"). With a finger, a
 * pen or a mouse it acts only after a 2 s hold, while a fill runs evenly across it; letting go
 * early rewinds the fill in 200 ms and nothing happens. Everything else keeps the plain button
 * and acts at once, as before: Enter or Space, a click without a pointer (screen readers, voice
 * control), and a press too short to be a hold (a touch screen reader's double tap). Under reduced
 * motion the hold is skipped and a click acts as before.
 */
export function HoldButton({
  onConfirm,
  disabled = false,
  className,
  describedBy,
  children,
}: {
  onConfirm: () => unknown;
  disabled?: boolean;
  className?: string;
  describedBy?: string;
  children: ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const timer = useRef<number | undefined>(undefined);
  const holding = useRef(false);
  // When the current pointer press began; null when no hold runs for a press.
  const pressStart = useRef<number | null>(null);
  // The release of the last press that ran a hold, and how long it was held.
  const lastPress = useRef<{ at: number; held: number } | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      window.clearTimeout(timer.current);
    };
  }, []);

  function rewind() {
    holding.current = false;
    window.clearTimeout(timer.current);
    setPhase("releasing");
    timer.current = window.setTimeout(() => {
      if (alive.current) setPhase("idle");
    }, holdReleaseMs);
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    lastPress.current = null;
    pressStart.current = null;
    if (disabled || event.button !== 0 || prefersReducedMotion()) return;
    if (!["mouse", "pen", "touch"].includes(event.pointerType)) return;
    pressStart.current = performance.now();
    holding.current = true;
    window.clearTimeout(timer.current);
    setPhase("holding");
    timer.current = window.setTimeout(() => {
      holding.current = false;
      setPhase("done");
      void Promise.resolve(onConfirm()).finally(() => {
        if (alive.current) rewind();
      });
    }, holdMs);
  }

  function release() {
    if (pressStart.current !== null) {
      const now = performance.now();
      lastPress.current = { at: now, held: now - pressStart.current };
    }
    pressStart.current = null;
    if (holding.current) rewind();
  }

  // The press ends away from the button (dragged off, or a touch turned into a scroll): no click
  // follows it, so nothing of it may decide about a later activation.
  function abandon(event: PointerEvent<HTMLButtonElement>) {
    if (event.type === "pointerleave" && event.buttons === 0) return;
    pressStart.current = null;
    lastPress.current = null;
    if (holding.current) rewind();
  }

  function click(event: MouseEvent<HTMLButtonElement>) {
    const press = lastPress.current;
    lastPress.current = null;
    const answeredByHold =
      event.detail !== 0 &&
      press !== null &&
      press.held >= holdTapMs &&
      performance.now() - press.at < clickAfterReleaseMs;
    if (answeredByHold) return;
    if (holding.current) rewind();
    onConfirm();
  }

  return (
    <button
      type="button"
      className={[styles.hold, className].filter(Boolean).join(" ")}
      data-hold={phase}
      disabled={disabled}
      aria-describedby={describedBy}
      onPointerDown={start}
      onPointerUp={release}
      onPointerLeave={abandon}
      onPointerCancel={abandon}
      onContextMenu={(event) => {
        if (holding.current) event.preventDefault();
      }}
      onClick={click}
    >
      <span className={styles.label}>{children}</span>
      <span className={styles.fill} aria-hidden="true">
        {children}
      </span>
    </button>
  );
}
