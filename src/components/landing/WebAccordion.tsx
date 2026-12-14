"use client";

import { type ReactNode, useId, useState } from "react";
import styles from "./web-accordion.module.css";

export type AccordionItem = { question: string; answer: ReactNode };

/**
 * Questions that open one by one (prototype harmonika): a button per question that says whether
 * it is open, and its answer as a region that slides open; a closed answer is out of the
 * keyboard's way. The texts arrive translated.
 */
export function WebAccordion({
  items,
  open: first = [],
}: {
  items: AccordionItem[];
  /** The questions open at first, by their place. */
  open?: number[];
}) {
  const id = useId();
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(first));
  const toggle = (index: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  return (
    <div className={styles.list}>
      {items.map((item, index) => {
        const shown = open.has(index);
        return (
          <div className={styles.item} key={item.question}>
            <h3 className={styles.heading}>
              <button
                type="button"
                className={styles.button}
                id={`${id}-${index}-q`}
                aria-expanded={shown}
                aria-controls={`${id}-${index}-a`}
                onClick={() => toggle(index)}
              >
                <span>{item.question}</span>
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </h3>
            <section
              className={styles.answer}
              id={`${id}-${index}-a`}
              aria-labelledby={`${id}-${index}-q`}
              inert={!shown || undefined}
            >
              <div>{item.answer}</div>
            </section>
          </div>
        );
      })}
    </div>
  );
}
