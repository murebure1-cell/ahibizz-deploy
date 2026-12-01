"use client";

import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { groupDigits } from "../../lib/admin-overview";
import styles from "./admin-web.module.css";

/**
 * An odometer number: each digit is a column that rolls to its place once the screen is shown.
 * With reduced motion the transition is off, so the final number stands at once. The real
 * number is always the accessible text; the columns are hidden from assistive technology.
 */
export function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const text = groupDigits(value);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <span className={styles.roll}>
      <span className={styles.srOnly}>
        {text}
        {suffix}
      </span>
      <span aria-hidden="true" className={styles.rollDigits}>
        {[...text].map((character, index) =>
          /\d/.test(character) ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: a digit's place in the number is its identity.
            <span key={index} className={styles.rollWindow}>
              <span
                data-admin-digits=""
                className={styles.rollColumn}
                style={{ translate: `0 -${(shown ? Number(character) : 0) * 10}%` }}
              >
                {"0123456789".split("").map((digit) => (
                  <span key={digit}>{digit}</span>
                ))}
              </span>
            </span>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: separators stay where the digits put them.
            <span key={index}>{character}</span>
          ),
        )}
        {suffix}
      </span>
    </span>
  );
}

/**
 * A mark that pulses until the thing is dealt with: a ring that grows and fades, and always a
 * word beside it, so colour and motion are never the only signal.
 */
export function Pulse({
  tone,
  label,
  hiddenLabel = false,
}: {
  tone: "danger" | "warning" | "accent";
  label: string;
  hiddenLabel?: boolean;
}) {
  return (
    <span className={styles.pulse} data-tone={tone}>
      <span className={styles.pulseMark} aria-hidden="true">
        <span className={styles.pulseRing} data-admin-anim="ping" />
        <span className={styles.pulseDot} />
      </span>
      <span className={hiddenLabel ? styles.srOnly : undefined}>{label}</span>
    </span>
  );
}

/** Stagger order for the shared rise and grow motions. */
export function order(index: number): CSSProperties {
  return { "--admin-order": Math.min(index, 24) } as CSSProperties;
}

/**
 * Reordering by pointer, for a list whose items carry data-reorder-id. Dragging moves the item
 * over the one under the pointer; keyboard users get buttons for the same move instead.
 */
export function useReorder(ids: string[], onMove: (from: number, to: number) => void) {
  const [dragging, setDragging] = useState<string | null>(null);
  const current = useRef({ ids, onMove });
  current.current = { ids, onMove };
  function start(id: string) {
    return (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(id);
    };
  }
  function move(event: ReactPointerEvent<HTMLElement>) {
    if (!dragging) return;
    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-reorder-id]");
    const over = target?.dataset.reorderId;
    if (!over || over === dragging) return;
    const from = current.current.ids.indexOf(dragging),
      to = current.current.ids.indexOf(over);
    if (from >= 0 && to >= 0) current.current.onMove(from, to);
  }
  function end() {
    setDragging(null);
  }
  return {
    dragging,
    handle(id: string) {
      return {
        onPointerDown: start(id),
        onPointerMove: move,
        onPointerUp: end,
        onPointerCancel: end,
      };
    },
  };
}

/** Keys that only work while the board has focus and never inside a field. */
export function boardKey(event: ReactKeyboardEvent<HTMLElement>): string | null {
  const target = event.target as HTMLElement;
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    target.closest("input, textarea, select, [contenteditable='true']")
  )
    return null;
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}
