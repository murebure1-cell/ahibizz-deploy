"use client";

import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import {
  logoColdOpenBootstrap,
  logoColdOpenDuration,
  logoColdOpenSessionKey,
} from "../../lib/logo-cold-open";
import styles from "./logo-cold-open.module.css";
import { logoLetters, logoSymbol, logoViewBox } from "./logo-paths";

/** It plays at most once per page load, also when the home page is left and opened again. */
let playedThisLoad = false;

/**
 * The short logo of a later cold open (LogoAnimOtvaranje, the moment AnimOtvaranje's splash
 * stands for): the symbol grows in, the letters rise one after another, "ahi" and the full stop
 * take the accent, and the whole logo fades as the home page rises under it. About a second,
 * once per browser tab, and only on a device that has already seen the long first-visit intro
 * (LogoIntro), so the two never meet. Like LogoIntro it is in the page from the server, hidden,
 * and the script beside it shows it before the first paint; the page behind it is complete.
 */
export function LogoColdOpen() {
  const [gone, setGone] = useState(false);
  const started = useRef(false);
  const finish = useCallback(() => {
    delete document.documentElement.dataset.cold;
    setGone(true);
  }, []);

  useEffect(() => {
    // The decision is taken once per mount; React may run this effect twice in development.
    if (!started.current) {
      try {
        // Any later home page in this tab, also after a reload, opens without it.
        sessionStorage.setItem(logoColdOpenSessionKey, "1");
      } catch {
        // Without storage the bootstrap does not start it, so there is nothing to keep.
      }
      if (document.documentElement.dataset.cold !== "play" || playedThisLoad) {
        finish();
        return;
      }
      started.current = true;
      playedThisLoad = true;
    }
    // A safety net: the page is never left covered if the animation's end does not arrive.
    const timer = window.setTimeout(finish, logoColdOpenDuration + 600);
    return () => window.clearTimeout(timer);
  }, [finish]);

  if (gone) return null;
  return (
    <>
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: Static first-party bootstrap with no user content.
        dangerouslySetInnerHTML={{ __html: logoColdOpenBootstrap }}
      />
      <div
        className={styles.cold}
        aria-hidden="true"
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) finish();
        }}
      >
        <svg className={styles.stage} viewBox={logoViewBox} aria-hidden="true">
          <g className={styles.symbol}>
            {logoSymbol.map((path) => (
              <path
                key={path.transform}
                transform={path.transform}
                d={path.d}
                fill="currentColor"
              />
            ))}
          </g>
          {logoLetters.map((path, index) => (
            <g
              key={path.transform}
              className={styles.letter}
              style={{ "--i": index } as CSSProperties}
            >
              <path transform={path.transform} d={path.d} fill="currentColor" />
              {(index < 3 || index === 7) && (
                <path className={styles.accent} transform={path.transform} d={path.d} />
              )}
            </g>
          ))}
        </svg>
      </div>
    </>
  );
}
