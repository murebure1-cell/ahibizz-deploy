"use client";

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { FeatureIcon } from "../../lib/landing-tour";
import styles from "./landing-features.module.css";
import { WebIcon } from "./web-icons";

export type FeatureTab = {
  title: string;
  text: string;
  items: { icon: FeatureIcon; title: string; text: string; anchor?: string }[];
};

/**
 * "Mogućnosti" as tabs with a sliding line under the chosen one (prototype tabovi, Airbnb's
 * "Inspiration"). The arrow keys, Home and End move between the tabs; the chosen panel rises in.
 * The texts arrive translated from the server part (LandingFeatures).
 */
export function FeatureTabs({ label, tabs }: { label: string; tabs: FeatureTab[] }) {
  const id = useId();
  const [chosen, setChosen] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const [line, setLine] = useState<{ x: number; width: number } | null>(null);
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const place = () => {
      const tab = element.querySelectorAll<HTMLElement>('[role="tab"]')[chosen];
      if (tab) setLine({ x: tab.offsetLeft, width: tab.offsetWidth });
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(element);
    return () => watch.disconnect();
  }, [chosen]);
  const choose = (index: number, focus = false) => {
    const next = (index + tabs.length) % tabs.length;
    setChosen(next);
    if (focus) list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    if (event.key === forward) choose(chosen + 1, true);
    else if (event.key === back) choose(chosen - 1, true);
    else if (event.key === "Home") choose(0, true);
    else if (event.key === "End") choose(tabs.length - 1, true);
    else return;
    event.preventDefault();
  };
  const group = tabs[chosen] ?? tabs[0];
  if (!group) return null;
  return (
    <>
      <div className={styles.tabs} role="tablist" aria-label={label} ref={list} onKeyDown={onKey}>
        {tabs.map((tab, index) => (
          <button
            key={tab.title}
            type="button"
            className={styles.tab}
            role="tab"
            id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel`}
            aria-selected={index === chosen}
            tabIndex={index === chosen ? 0 : -1}
            onClick={() => choose(index)}
          >
            {tab.title}
          </button>
        ))}
        <span
          className={styles.line}
          aria-hidden="true"
          style={line ? { width: line.width, transform: `translateX(${line.x}px)` } : undefined}
        />
      </div>
      <div
        key={chosen}
        className={styles.panel}
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${chosen}`}
      >
        <p className={styles.panelLead}>{group.text}</p>
        <ul className={styles.items}>
          {group.items.map((item) => {
            const body = (
              <>
                <WebIcon name={item.icon} size={26} />
                <span>
                  <strong>{item.title}</strong>
                  <span>{item.text}</span>
                </span>
              </>
            );
            return (
              <li className={styles.item} key={item.title}>
                {item.anchor ? (
                  <a className={styles.itemLink} href={`#${item.anchor}`}>
                    {body}
                  </a>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
