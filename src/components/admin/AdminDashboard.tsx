"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { attentionCount, readAdminAlerts } from "../../lib/admin-alerts";
import {
  type AdminSection,
  adminMenuItem,
  adminSectionPath,
  businessImportPath,
  businessLocationBatchPath,
  preregistrationsPath,
  readAdminBusiness,
  readAdminNavigation,
} from "../../lib/admin-navigation";
import { readAdminDecisions } from "../../lib/admin-overview";
import type { SafeAccountProfile } from "../../server/auth/accounts";
import { BusinessManager } from "../directory/BusinessManager";
import { AccountApprovals } from "./AccountApprovals";
import { AdminAlerts } from "./AdminAlerts";
import { AdminOverview } from "./AdminOverview";
import { AdminBell, AdminShell } from "./AdminShell";
import { AdminStatistics } from "./AdminStatistics";
import { AdminContent, AdminSystem } from "./AdminSystem";
import { useAdminResource } from "./admin-data";
import styles from "./admin-web.module.css";
import { DecisionBoard } from "./DecisionBoard";
import { Memberships } from "./Memberships";

const titles: Record<AdminSection, string> = {
  today: "Pregled",
  decisions: "Odluke",
  approvalQueue: "Članovi i djelatnosti",
  businessQueue: "Djelatnosti i izmjene za pregled",
  accounts: "Članovi i djelatnosti",
  businesses: "Članovi i djelatnosti",
  content: "Sadržaj",
  reviews: "Sadržaj",
  memberships: "Članarine",
  statistics: "Statistika",
  alerts: "Upozorenja i poruke",
  system: "Sistem",
};

/** The server page authorizes access; each endpoint independently checks the current owner. */
export function AdminDashboard({
  initial,
  initialSection = "today",
  billing = null,
}: {
  initial: SafeAccountProfile;
  initialSection?: AdminSection;
  /** The mode of web billing as the server knows it; null (off): nothing of billing is asked. */
  billing?: "test" | "live" | null;
}) {
  const searchParams = useSearchParams();
  const query = searchParams?.toString();
  const routed = useMemo(
    () => (query === undefined ? initialSection : readAdminNavigation(new URLSearchParams(query))),
    [query, initialSection],
  );
  // "Otvori" on a business in Odluke names it; the review queue then brings it into view.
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
    <main id="glavni-sadrzaj" className={styles.page}>
      <AdminShell
        accountId={initial.id}
        name={initial.name}
        current={menu}
        decisions={decisions.data?.open ?? null}
        alerts={attention}
        onNavigate={navigate}
      >
        <header className={styles.heading}>
          <h1 data-design="admin-heading">{titles[section]}</h1>
          <AdminBell count={attention} onOpen={() => navigate("alerts")} />
        </header>

        {section === "today" && (
          <AdminOverview
            accountId={initial.id}
            decisions={decisions}
            alerts={alerts}
            onNavigate={navigate}
            onDecided={refresh}
            billing={billing}
          />
        )}
        {section === "decisions" && (
          <DecisionBoard accountId={initial.id} decisions={decisions} onDecided={refresh} />
        )}

        {(menu === "people" ||
          seen("accounts", "approvalQueue", "businesses", "businessQueue")) && (
          <div hidden={menu !== "people"}>
            <nav className={styles.tabs} aria-label="Članovi i djelatnosti">
              {(
                [
                  ["accounts", "Članovi"],
                  ["businesses", "Djelatnosti"],
                  ["businessQueue", "Za pregled"],
                ] as const
              ).map(([id, label]) => (
                <a
                  key={id}
                  href={adminSectionPath(id)}
                  aria-current={
                    section === id || (id === "accounts" && section === "approvalQueue")
                      ? "page"
                      : undefined
                  }
                  onClick={(event) => {
                    event.preventDefault();
                    navigate(id);
                  }}
                >
                  {label}
                </a>
              ))}
              {businessesActive && (
                <span className={styles.tabLinks}>
                  <Link href={businessImportPath}>Uvezi prijave</Link>
                  <Link href={preregistrationsPath}>Pretprijave</Link>
                  <Link href={businessLocationBatchPath}>Lokacije</Link>
                </span>
              )}
            </nav>
            <div hidden={!accountsActive}>
              {seen("accounts", "approvalQueue") && (
                <AccountApprovals
                  key={`${initial.id}:${accountsQueue}`}
                  expectedAccountId={initial.id}
                  initialFilter={accountsQueue ? "pending" : "all"}
                  active={accountsActive}
                  embedded
                />
              )}
            </div>
            <div hidden={!businessesActive}>
              {seen("businesses", "businessQueue") && (
                <BusinessManager
                  key={`${initial.id}:${businessesQueue}`}
                  expectedAccountId={initial.id}
                  initialReview={businessesQueue}
                  active={businessesActive}
                  isOwner
                  initialAll
                  adminVerification
                  embedded
                  focusBusinessId={businessesQueue ? focusBusiness : null}
                />
              )}
            </div>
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
    </main>
  );
}
