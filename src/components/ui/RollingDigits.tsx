import type { CSSProperties } from "react";
import { rollingParts, rollingStrip } from "../../lib/rolling-digits";
import styles from "./rolling-digits.module.css";

/**
 * A number whose digits roll up like an odometer (AnimWebPaketi): each digit is a column of
 * 0 to 9 that rests on its digit, and rolls there from 0 once the element's `data-roll` turns
 * from "wait" to "run" (src/app/motion.css), --roll-step apart. Something else starts it: on the
 * landing page that is LandingReveal, as the packages come into view. Until then, without
 * script and under reduced motion the columns simply stand on their digits. The columns are a
 * fixed --roll-digit high, so nothing moves around them. Assistive technology reads `text`.
 */
export function RollingDigits({ text, className }: { text: string; className?: string }) {
  return (
    <span className={`${styles.root} ${className ?? ""}`} data-roll="">
      <span className={styles.visual} aria-hidden="true">
        {rollingParts(text).map((part) =>
          part.kind === "digit" ? (
            <span className={styles.column} key={`digit-${part.index}`}>
              <span
                className={styles.strip}
                data-roll-digit=""
                style={{ "--digit": part.rest, "--i": part.index } as CSSProperties}
              >
                {rollingStrip.map((cell, row) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: the strip is fixed; a cell is its row.
                  <span key={row}>{cell}</span>
                ))}
              </span>
            </span>
          ) : (
            <span className={styles.text} key={`text-${part.index}`}>
              {part.text}
            </span>
          ),
        )}
      </span>
      <span className={styles.hidden}>{text}</span>
    </span>
  );
}
