"use client";

import { type ReactNode, useEffect } from "react";
import { noAdminCounts, shareAdminCounts } from "../../lib/admin-tabs";
import { Icon } from "../Icon";
import styles from "./admin-shell.module.css";

/**
 * The wide web administration's working area. Its sidebar gave way to the fifth redesign's tabs
 * (docs/DEFINICIJA.md, part 8): Danas, Odobrenja, Opomene and Sadržaj along the top on a
 * computer and along the bottom on a phone, Meni with the rest. The open count of Odobrenja and
 * the alerts on Meni come from here while the dashboard is open.
 */
export function AdminShell({
  decisions,
  alerts,
  children,
}: {
  decisions: number | null;
  alerts: number | null;
  children: ReactNode;
}) {
  useEffect(() => {
    shareAdminCounts({ decisions, alerts });
  }, [decisions, alerts]);
  useEffect(() => () => shareAdminCounts(noAdminCounts), []);
  return (
    <div className={styles.layout}>
      <div id="admin-content" className={styles.content}>
        {children}
      </div>
    </div>
  );
}

/** The bell over each screen: how many alerts wait, and a way to them. */
export function AdminBell({ count, onOpen }: { count: number | null; onOpen: () => void }) {
  return (
    <button
      type="button"
      className={styles.bell}
      onClick={onOpen}
      aria-label={count ? `Upozorenja: ${count}` : "Upozorenja"}
    >
      <Icon name="bell" />
      {count ? (
        <span className={styles.bellCount} aria-hidden="true">
          <span data-admin-anim="ping" className={styles.bellRing} />
          {count}
        </span>
      ) : null}
    </button>
  );
}
