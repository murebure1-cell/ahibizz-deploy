"use client";

import { type CSSProperties, useEffect, useState } from "react";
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

/** Stagger order for the shared rise and grow motions. */
export function order(index: number): CSSProperties {
  return { "--admin-order": Math.min(index, 24) } as CSSProperties;
}
