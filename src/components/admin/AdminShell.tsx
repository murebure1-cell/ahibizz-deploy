"use client";

import { type ReactNode, useEffect } from "react";
import { noAdminCounts, shareAdminCounts } from "../../lib/admin-tabs";
import { AdminPage } from "./AdminKit";

/**
 * The wide web administration's working area. Its sidebar gave way to the fifth redesign's tabs
 * (docs/DEFINICIJA.md, part 8): Danas, Odobrenja, Opomene, Naslovna and Sadržaj along the top on
 * a computer, Danas, Odobrenja, Opomene and Sadržaj along the bottom on a phone, Meni with the
 * rest. The open count of Odobrenja and the alerts on Meni come from here while it is open.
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
  return <AdminPage>{children}</AdminPage>;
}
