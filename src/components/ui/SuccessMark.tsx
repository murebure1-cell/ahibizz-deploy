"use client";

import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { Icon } from "../Icon";
import styles from "./success-mark.module.css";

/**
 * A finished request or form (AnimUspjeh): the ring grows in, the check is drawn, then the title,
 * text, summary and actions rise one after another. Everything is visible without motion; the
 * choreography lives in motion.css ([data-success]). With `focusTitle` the title takes focus,
 * so keyboard and screen-reader users land on the result.
 */
export function SuccessMark({
  title,
  children,
  summary,
  actions,
  as: Heading = "h2",
  focusTitle = false,
  status = false,
  compact = false,
  className,
}: {
  title: ReactNode;
  children?: ReactNode;
  summary?: ReactNode;
  actions?: ReactNode;
  as?: "h2" | "h3";
  focusTitle?: boolean;
  /** Announce the result as a polite status (the generic notice motion stays off it). */
  status?: boolean;
  /** A saved form that stays on screen: a small ring beside the words, in the flow of the form. */
  compact?: boolean;
  className?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle) heading.current?.focus({ preventScroll: false });
  }, [focusTitle]);
  const parts = [
    { key: "text", node: children, className: styles.part },
    { key: "summary", node: summary, className: styles.part },
    { key: "actions", node: actions, className: styles.actions },
  ].filter((part) => part.node != null && part.node !== false);
  return (
    <div
      className={[styles.success, className].filter(Boolean).join(" ")}
      data-success=""
      data-compact={compact || undefined}
      role={status ? "status" : undefined}
    >
      <span className={styles.ring} data-success-ring="" aria-hidden="true">
        <span className={styles.check} data-success-check="">
          <Icon name="check" />
        </span>
      </span>
      <Heading
        ref={heading}
        className={styles.title}
        tabIndex={focusTitle ? -1 : undefined}
        data-success-part=""
        style={{ "--i": 0 } as CSSProperties}
      >
        {title}
      </Heading>
      {parts.map((part, index) => (
        <div
          key={part.key}
          className={part.className}
          data-success-part=""
          style={{ "--i": index + 1 } as CSSProperties}
        >
          {part.node}
        </div>
      ))}
    </div>
  );
}
