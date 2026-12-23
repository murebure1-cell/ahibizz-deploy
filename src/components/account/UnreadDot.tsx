"use client";

import { useEffect, useMemo } from "react";
import { useT } from "../i18n/LocaleProvider";
import { dotShouldPop, recordDotPop, useUnreadActivity } from "./activity-watch";
import styles from "./unread-dot.module.css";
import { useUnreadThreads } from "./unread-threads";

/**
 * The unread mark beside the bell (AnimObavijest): it pops in once when something unread
 * arrives and stays until it is read. Opening a menu that was hidden shows it still, without a
 * second pop. `corner` sits on an icon button's corner, `inline` follows a label, `dock` stands on
 * the person's picture in the phone dock. Screen readers hear the words instead of the dot.
 */
export function UnreadDot({ placement = "inline" }: { placement?: "inline" | "corner" | "dock" }) {
  const t = useT();
  const unread = useUnreadActivity();
  // Decided once per count, before it is recorded, so a re-render keeps the same answer.
  const pop = useMemo(() => dotShouldPop(unread), [unread]);
  useEffect(() => {
    if (pop) recordDotPop(unread);
  }, [pop, unread]);
  if (unread <= 0) return null;
  return (
    <span
      key={pop ? unread : "settled"}
      className={styles.dot}
      data-placement={placement}
      data-dot-pop={pop ? "" : undefined}
    >
      <span className={styles.srOnly}>{t("Nepročitane obavijesti")}</span>
    </span>
  );
}

/** How many conversations wait unread, beside "Poruke"; nothing while none does. */
export function UnreadThreads({ className }: { className?: string }) {
  const t = useT();
  const unread = useUnreadThreads();
  if (unread <= 0) return null;
  return (
    <b className={className}>
      <span aria-hidden="true">{unread > 99 ? "99+" : unread}</span>
      <span className={styles.srOnly}>
        {t("Nepročitanih razgovora: {count}", { count: unread })}
      </span>
    </b>
  );
}
