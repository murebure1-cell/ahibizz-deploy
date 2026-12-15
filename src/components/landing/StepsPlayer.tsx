"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import shared from "./landing.module.css";
import styles from "./landing-steps.module.css";

/** The step that stands at rest: without script, under reduced motion and before the loop. */
const restingStep = 3;

type Step = { key: string; label: string; title: string; body: ReactNode };

/**
 * The turns of "Kako funkcioniše" (LandingSteps draws the steps and the screens on the server).
 * While the section is on the screen (LandingLoops marks it `data-loop="run"`) the steps take
 * turns: the chosen one fills its number and a thin line under it fills in --motion-step; when the
 * line is full the next step comes, and the phone cross-fades to its screen in --motion-crossfade.
 * A press or Enter on a step shows it and stops the turns. At rest, without script and under
 * reduced motion step 4 stands, the other steps a little dimmer. On a phone the phone comes first
 * and the steps are cards in a row that scrolls.
 */
export function StepsPlayer({
  title,
  titleId,
  steps,
  screens,
  example,
}: {
  title: string;
  titleId: string;
  /** "Primjer" on the phone's frame: the people and businesses on its screens are made up. */
  example: string;
  steps: readonly Step[];
  screens: readonly ReactNode[];
}) {
  const [active, setActive] = useState(restingStep);
  const [playing, setPlaying] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;
    setActive(0);
    setPlaying(true);
  }, []);

  // On a phone the row of cards follows the turns, but only while the steps are on the screen.
  useEffect(() => {
    const list = strip.current;
    if (!playing || !list || root.current?.dataset.loop !== "run") return;
    if (list.scrollWidth <= list.clientWidth) return;
    const card = list.children[active] as HTMLElement | undefined;
    if (!card) return;
    const rtl = getComputedStyle(list).direction === "rtl";
    const listBox = list.getBoundingClientRect();
    const cardBox = card.getBoundingClientRect();
    const padding = Number.parseFloat(getComputedStyle(list).paddingInlineStart) || 0;
    const left = rtl
      ? cardBox.right - listBox.right + padding
      : cardBox.left - listBox.left - padding;
    list.scrollBy({ left, behavior: "smooth" });
  }, [active, playing]);

  const choose = (index: number) => {
    setPlaying(false);
    setActive(index);
  };

  return (
    <div
      className={`${shared.wrap} ${styles.wrap}`}
      ref={root}
      data-loop=""
      data-playing={playing || undefined}
    >
      <h2 className={shared.title} id={titleId}>
        {title}
      </h2>
      <div className={styles.row}>
        <ol
          className={styles.steps}
          ref={strip}
          onPointerDown={(event) => {
            // A finger that takes the row over stops the turns.
            if (event.pointerType === "touch") setPlaying(false);
          }}
        >
          {steps.map((step, index) => {
            const on = index === active;
            return (
              <li className={styles.step} key={step.key} data-on={on || undefined}>
                <button
                  type="button"
                  className={styles.stepButton}
                  aria-current={on ? "step" : undefined}
                  onClick={() => choose(index)}
                >
                  <span className={styles.stepCard} aria-hidden="true" />
                  <span className={styles.number} aria-hidden="true">
                    <span>{index + 1}</span>
                    <span className={styles.numberOn}>{index + 1}</span>
                  </span>
                  <span className={styles.stepText}>
                    <span className={styles.stepLabel}>{step.label}</span>
                    <b className={styles.fade}>{step.title}</b>
                    <span className={styles.stepBody}>{step.body}</span>
                  </span>
                </button>
                {/* The time this step has left on the screen; when it is full the next comes. */}
                <span className={styles.track} aria-hidden="true">
                  {on && playing && (
                    <span
                      className={styles.bar}
                      onAnimationEnd={() => setActive((index + 1) % steps.length)}
                    />
                  )}
                </span>
              </li>
            );
          })}
        </ol>
        <div className={styles.dots} aria-hidden="true">
          {steps.map((step, index) => (
            <span className={styles.dot} key={step.key} data-on={index <= active || undefined}>
              {index + 1}
            </span>
          ))}
        </div>
        <div className={styles.phone} aria-hidden="true">
          <span className={shared.example}>{example}</span>
          <div className={styles.screen}>
            {screens.map((screen, index) => (
              // Each screen keeps its element (and its cross-fade) from one turn to the next.
              // biome-ignore lint/suspicious/noArrayIndexKey: the five screens never change order
              <div className={styles.layer} data-on={index === active || undefined} key={index}>
                {screen}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
