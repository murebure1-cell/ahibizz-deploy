"use client";

import { type AnimationEvent, useEffect, useRef, useState } from "react";
import {
  carriedDotPhase,
  type DotEvent,
  type DotPhase,
  dotAwake,
  dotHurryFallback,
  dotPhaseFallbackMs,
  dotPhaseToken,
  dotShouldHurry,
  nextDotPhase,
  parseDotHurry,
} from "../../lib/logo-dot";
import { prefersReducedMotion } from "../../lib/motion";
import { tokenMs } from "../../lib/motion-tokens";
import { useNavigationPending } from "../NavigationProgress";
import styles from "./logo-dot.module.css";
import type { LogoPath } from "./logo-paths";

/**
 * The eyes, in the logo's own units, drawn on the full stop's centre (819.96, 342.33; radius
 * about 13). They follow the approved Dot drawing (eyes 5.2 by 7.6 set 13 apart on a body of
 * 40), a quarter larger so they still read at header size.
 */
const dotCenter = { x: 819.96, y: 342.33 } as const;
const eyes = [-4.6, 4.6].map((dx) => ({ cx: dotCenter.x + dx, cy: dotCenter.y - 1.6 }));
const eyeRadius = { rx: 2.1, ry: 3.1 } as const;

/** One welcome a page load, however often the header mounts again. */
let welcomed = false;
/** The header logo's Dot, for the header of a page that replaces it (lib/logo-dot.ts). */
let carried: { phase: DotPhase; at: number } | null = null;

/**
 * The logo's full stop as Dot. At rest it is the very path of the logo with nothing added; on
 * the first entry and while a page loads it wakes (lib/logo-dot.ts says when). Decorative: the
 * navigation bar and the link around the logo carry the meaning.
 */
export function LogoDot({ letter, fill }: { letter: LogoPath; fill: string }) {
  const pending = useNavigationPending();
  // At rest on the first render (as on the server); a remount mid-wait carries on (lib/logo-dot.ts).
  const [phase, setPhase] = useState<DotPhase>(() =>
    typeof window === "undefined" ? "rest" : carriedDotPhase(carried, performance.now()),
  );
  const context = useRef({ pending, reduced: false });
  const root = useRef<SVGGElement>(null);
  // Whether the trip under way was started (or joined) by a page wait.
  const sawPending = useRef(false);
  context.current.pending = pending;
  // Shown while mounted (a new header renders before the old one is taken away), timed once gone.
  useEffect(() => {
    carried = { phase, at: Number.POSITIVE_INFINITY };
    return () => {
      carried = { phase, at: performance.now() };
    };
  }, [phase]);

  const send = useRef((event: DotEvent) => {
    setPhase((current) => nextDotPhase(current, event, context.current));
  }).current;

  // The first entry. While the opening animation covers the header, Dot waits for it to leave,
  // so its one welcome is not spent unseen.
  useEffect(() => {
    context.current.reduced = prefersReducedMotion();
    if (welcomed) return;
    const html = document.documentElement;
    const covered = () => html.dataset.intro === "play" || html.dataset.cold === "play";
    const welcome = () => {
      if (welcomed) return;
      welcomed = true;
      send("welcome");
    };
    if (!covered()) {
      welcome();
      return;
    }
    const watch = new MutationObserver(() => {
      if (covered()) return;
      watch.disconnect();
      welcome();
    });
    watch.observe(html, { attributes: true, attributeFilter: ["data-intro", "data-cold"] });
    return () => watch.disconnect();
  }, [send]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a change of pending is the event.
  useEffect(() => {
    context.current.reduced = prefersReducedMotion();
    send("pending");
  }, [pending, send]);

  // A page that arrives mid-trip: the rest of the trip plays faster, never skipped.
  useEffect(() => {
    if (phase !== "enter") {
      sawPending.current = false;
      return;
    }
    if (pending) sawPending.current = true;
    if (!dotShouldHurry(phase, sawPending.current, pending)) return;
    const node = root.current;
    if (!node || typeof node.getAnimations !== "function") return;
    let rate = dotHurryFallback;
    try {
      rate = parseDotHurry(getComputedStyle(node).getPropertyValue("--logo-dot-hurry"));
    } catch {
      // The fallback equals the token.
    }
    for (const animation of node.getAnimations({ subtree: true }))
      animation.updatePlaybackRate(rate);
  }, [phase, pending]);

  // A backstop: a header that is hidden plays no animation, so its moments end by the clock.
  useEffect(() => {
    if (phase === "rest" || (phase === "wait" && pending)) return;
    const event: DotEvent = phase === "wait" ? "loop" : "end";
    const ms = tokenMs(dotPhaseToken[phase], dotPhaseFallbackMs[phase]) + 250;
    const timer = setTimeout(() => send(event), ms);
    return () => clearTimeout(timer);
  }, [phase, pending, send]);

  // Only the wrapper's own clock (one animation a moment) moves Dot on.
  const own = (event: AnimationEvent<SVGGElement>) => event.target === event.currentTarget;

  return (
    <g
      ref={root}
      className={styles.dot}
      data-phase={phase}
      onAnimationEnd={(event) => own(event) && send("end")}
      onAnimationIteration={(event) => own(event) && send("loop")}
    >
      <g className={styles.travel}>
        <g className={styles.lift}>
          <g className={styles.grow}>
            <g className={styles.form}>
              <path transform={letter.transform} d={letter.d} fill={fill} />
              {dotAwake(phase) && (
                // biome-ignore lint/a11y/noAriaHiddenOnFocusable: an SVG group takes no focus; the eyes are decoration.
                <g className={styles.face} aria-hidden="true" data-dot-eyes="">
                  <g className={styles.look}>
                    <g className={styles.eyes}>
                      {eyes.map((eye) => (
                        <ellipse key={eye.cx} className={styles.eye} {...eye} {...eyeRadius} />
                      ))}
                    </g>
                  </g>
                </g>
              )}
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}
