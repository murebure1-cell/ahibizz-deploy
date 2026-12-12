"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { attentionCount, readAdminAlerts } from "../../lib/admin-alerts";
import {
  type AdminSection,
  adminMenuItem,
  adminSectionPath,
  readAdminBusiness,
  readAdminNavigation,
} from "../../lib/admin-navigation";
import { readAdminDecisions } from "../../lib/admin-overview";
import { adminGroups } from "../../lib/admin-tabs";
import type { SafeAccountProfile } from "../../server/auth/accounts";
import { AccountApprovals } from "./AccountApprovals";
import { AdminAlerts } from "./AdminAlerts";
import { AdminBusinesses } from "./AdminBusinesses";
import { AdminGroupHead, AdminSubTabs } from "./AdminKit";
import { AdminOverview } from "./AdminOverview";
import { AdminShell } from "./AdminShell";
import { AdminStatistics } from "./AdminStatistics";
import { AdminContent, AdminSystem } from "./AdminSystem";
import { useAdminResource } from "./admin-data";
import { DecisionBoard } from "./DecisionBoard";
import { Memberships } from "./Memberships";

const todayGroup = adminGroups.find((group) => group.id === "today");

/**
 * The server page authorizes access; each endpoint independently checks the current owner. The
 * six entries (docs/DEFINICIJA.md, part 8) stand in the header; each section here carries its
 * entry's head and sub-tabs: Danas (Pregled, Odluke, Upozorenja), Članovi, Djelatnosti, Sadržaj
 * korisnika, Članarine i brojke and Alati.
 */
export function AdminDashboard({
  initial,
  initialSection = "today",
  billing = null,
}: {
  initial: SafeAccountProfile;
  initialSection?: AdminSection;
  /** The mode of web billing as the server knows it; null (off): nothing of billing is asked. */
  billing?: "test" | "live" | "proba" | null;
}) {
  const searchParams = useSearchParams();
  const query = searchParams?.toString();
  const routed = useMemo(
    () => (query === undefined ? initialSection : readAdminNavigation(new URLSearchParams(query))),
    [query, initialSection],
  );
  // "Otvori" on a business in Odluke names it; Djelatnosti then opens it at once.
  const focusBusiness = useMemo(
    () => (query === undefined ? null : readAdminBusiness(new URLSearchParams(query))),
    [query],
  );
  const [section, setSection] = useState<AdminSection>(routed);
  useEffect(() => setSection(routed), [routed]);
  useEffect(() => {
    const back = () => setSection(readAdminNavigation(new URLSearchParams(window.location.search)));
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  // Which entry is open: the queues and sub-views share the one they belong to.
  const menu = adminMenuItem(section);
  const decisions = useAdminResource(
    initial.id,
    "/api/admin/decisions",
    "decisions",
    readAdminDecisions,
  );
  const alerts = useAdminResource(initial.id, "/api/admin/alerts", "alerts", readAdminAlerts);
  const attention = alerts.data ? attentionCount(alerts.data) : null;
  // Workspaces stay mounted once opened, as before, so a half-done decision survives a switch.
  const [visited, setVisited] = useState<Partial<Record<AdminSection, boolean>>>({
    [section]: true,
  });
  useEffect(() => {
    setVisited((previous) => (previous[section] ? previous : { ...previous, [section]: true }));
  }, [section]);
  function navigate(next: AdminSection) {
    const href = adminSectionPath(next);
    if (`${window.location.pathname}${window.location.search}` !== href)
      window.history.pushState(null, "", href);
    setSection(next);
    window.scrollTo({ top: 0 });
  }
  function refresh() {
    decisions.reload();
    alerts.reload();
  }
  const accountsActive = section === "accounts" || section === "approvalQueue";
  const businessesActive = section === "businesses" || section === "businessQueue";
  // A focused queue is its own filtered view; switching away keeps the last one mounted as it was.
  const [queue, setQueue] = useState({
    accounts: section === "approvalQueue",
    businesses: section === "businessQueue",
  });
  useEffect(() => {
    setQueue((last) => {
      const next = {
        accounts: accountsActive ? section === "approvalQueue" : last.accounts,
        businesses: businessesActive ? section === "businessQueue" : last.businesses,
      };
      return next.accounts === last.accounts && next.businesses === last.businesses ? last : next;
    });
  }, [section, accountsActive, businessesActive]);
  const accountsQueue = accountsActive ? section === "approvalQueue" : queue.accounts;
  const businessesQueue = businessesActive ? section === "businessQueue" : queue.businesses;
  const seen = (...ids: AdminSection[]) => ids.some((id) => visited[id] || id === section);
  return (
    <AdminShell decisions={decisions.data?.open ?? null} alerts={attention}>
      {section !== "today" && <AdminGroupHead />}

      {section === "today" && (
        <AdminOverview
          accountId={initial.id}
          decisions={decisions}
          alerts={alerts}
          onNavigate={navigate}
          onDecided={refresh}
          billing={billing}
          tabs={
            todayGroup && <AdminSubTabs group={todayGroup} current={adminSectionPath("today")} />
          }
        />
      )}
      {section === "decisions" && (
        <DecisionBoard accountId={initial.id} decisions={decisions} onDecided={refresh} />
      )}

      {(menu === "members" || seen("accounts", "approvalQueue")) && (
        <div hidden={!accountsActive}>
          <AccountApprovals
            key={`${initial.id}:${accountsQueue}`}
            expectedAccountId={initial.id}
            initialFilter={accountsQueue ? "pending" : "all"}
            active={accountsActive}
            embedded
          />
        </div>
      )}
      {(menu === "businesses" || seen("businesses", "businessQueue")) && (
        <div hidden={!businessesActive}>
          <AdminBusinesses
            key={`${initial.id}:${businessesQueue}:${businessesQueue ? (focusBusiness ?? "") : ""}`}
            expectedAccountId={initial.id}
            active={businessesActive}
            initialFilter={businessesQueue ? "pending" : "all"}
            openBusinessId={businessesQueue ? focusBusiness : null}
          />
        </div>
      )}

      {(menu === "content" || seen("content", "reviews")) && (
        <div hidden={menu !== "content"}>
          <AdminContent accountId={initial.id} active={menu === "content"} />
        </div>
      )}
      {section === "memberships" && <Memberships accountId={initial.id} billing={billing} />}
      {section === "statistics" && <AdminStatistics accountId={initial.id} />}
      {section === "alerts" && (
        <AdminAlerts accountId={initial.id} alerts={alerts} onNavigate={navigate} />
      )}
      {section === "system" && <AdminSystem />}
    </AdminShell>
  );
}
