"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./live.module.css";

/**
 * A number whose digits roll like a counter's wheels. `roll` counts the starts: before the first the
 * wheels stand at zero, each new one rolls from zero and stops after `delay`; between them only the digits that change move. The number
 * itself is always there as text for a screen reader.
 */
export function Odometer({
  value,
  roll,
  delay = 0,
  className,
}: {
  value: number;
  roll: number;
  delay?: number;
  className?: string;
}) {
  const [bump, setBump] = useState(0);
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    setBump((n) => n + 1);
  }, [value]);
  const text = String(value);
  return (
    <span className={className}>
      <span className={styles.srOnly}>{text}</span>
      <span
        key={`${roll}-${bump}`}
        className={styles.number}
        data-hit={bump > 0 || roll > 0 ? "" : undefined}
        style={{ "--hit-delay": bump ? "0ms" : `${delay + 100}ms` } as React.CSSProperties}
        aria-hidden="true"
      >
        {[...text].map((digit, index) => (
          <Wheel
            // biome-ignore lint/suspicious/noArrayIndexKey: a wheel is its place in the number.
            key={index}
            digit={roll ? Number(digit) : 0}
            turns={bump || !roll ? 0 : 2 + index}
            delay={Math.max(1200, delay - 400 + index * 200)}
          />
        ))}
      </span>
    </span>
  );
}

function Wheel({ digit, turns, delay }: { digit: number; turns: number; delay: number }) {
  const steps = turns * 10 + digit;
  return (
    <span className={styles.wheel}>
      <span
        className={turns ? styles.rolling : styles.strip}
        style={{ "--steps": steps, "--roll": `${delay}ms` } as React.CSSProperties}
      >
        {turns ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the wheel's own order.
          Array.from({ length: steps + 1 }, (_, n) => <b key={n}>{n % 10}</b>)
        ) : (
          <b>{digit}</b>
        )}
      </span>
    </span>
  );
}
