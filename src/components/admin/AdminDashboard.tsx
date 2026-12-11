"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { attentionCount, readAdminAlerts } from "../../lib/admin-alerts";
import {
  type AdminSection,
  adminMenuItem,
  adminSectionPath,
  businessLocationBatchPath,
  readAdminBusiness,
  readAdminNavigation,
} from "../../lib/admin-navigation";
import { readAdminDecisions } from "../../lib/admin-overview";
import { msg } from "../../lib/i18n/translate";
import type { SafeAccountProfile } from "../../server/auth/accounts";
import { BusinessManager } from "../directory/BusinessManager";
import { useT } from "../i18n/LocaleProvider";
import { AccountApprovals } from "./AccountApprovals";
import { AdminAlerts } from "./AdminAlerts";
import { AdminGroupHead, AdminHead, kit, Pills } from "./AdminKit";
import { AdminOverview } from "./AdminOverview";
import { AdminShell } from "./AdminShell";
import { AdminStatistics } from "./AdminStatistics";
import { AdminContent, AdminSystem } from "./AdminSystem";
import { useAdminResource } from "./admin-data";
import { BusinessQueue } from "./BusinessQueue";
import { DecisionBoard } from "./DecisionBoard";
import { Memberships } from "./Memberships";

const titles: Partial<Record<AdminSection, [string, string]>> = {
  decisions: [
    msg("Sve odluke"),
    msg("Nalozi, djelatnosti, reels, prijave i investitori na jednoj ploči, najstarije prvo."),
  ],
  memberships: [
    msg("Članarine"),
    msg("Ko ima koju članarinu i koliko djelatnosti i Reelsa koristi."),
  ],
  statistics: [
    msg("Statistika"),
    msg("Registracije, pregledi i pretrage iz baze, za izabrani period."),
  ],
  alerts: [
    msg("Upozorenja i poruke"),
    msg("Šta čeka predugo, šta ističe i kome je poruka spremna."),
  ],
  system: [msg("Sistem"), msg("Postavke i stanje aplikacije.")],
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
  const t = useT();
  const router = useRouter();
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
  // Which workspace is open: the queues and sub-views share the one they belong to.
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
  const [queue, setQueue] = useState(section === "businessQueue");
  useEffect(() => {
    if (businessesActive) setQueue(section === "businessQueue");
  }, [section, businessesActive]);
  const businessesQueue = businessesActive ? section === "businessQueue" : queue;
  // Djelatnosti prije objave: the cards of the waiting businesses; a named business ("Otvori" on
  // Danas or in the panel) opens its full review, where it is decided, as before.
  const queueCards = businessesQueue && !focusBusiness;
  const seen = (...ids: AdminSection[]) => ids.some((id) => visited[id] || id === section);
  return (
    <AdminShell decisions={decisions.data?.open ?? null} alerts={attention}>
      {section !== "today" &&
        (titles[section] ? (
          <AdminHead
            title={t(titles[section]?.[0] ?? "")}
            description={t(titles[section]?.[1] ?? "")}
          />
        ) : (
          <AdminGroupHead />
        ))}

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

      {(menu === "people" || seen("accounts", "approvalQueue", "businesses", "businessQueue")) && (
        <div hidden={menu !== "people"}>
          {businessesActive && !queueCards && (
            <div className={kit.toolbar}>
              <Pills
                label={t("Djelatnosti")}
                row
                value={section === "businesses" ? "businesses" : "businessQueue"}
                onChange={(next) => router.push(adminSectionPath(next))}
                items={[
                  { id: "businessQueue", label: t("Za pregled") },
                  { id: "businesses", label: t("Sve djelatnosti") },
                ]}
              />
              <span className={kit.toolbarEnd}>
                <Link className={kit.textLink} href={businessLocationBatchPath} prefetch={false}>
                  {t("Lokacije")}
                </Link>
              </span>
            </div>
          )}
          <div hidden={!accountsActive}>
            {seen("accounts", "approvalQueue") && (
              <AccountApprovals
                key={initial.id}
                expectedAccountId={initial.id}
                active={accountsActive}
                embedded
              />
            )}
          </div>
          <div hidden={!businessesActive}>
            {queueCards && seen("businessQueue") && (
              <BusinessQueue accountId={initial.id} decisions={decisions} onDecided={refresh} />
            )}
            {!queueCards && seen("businesses", "businessQueue") && (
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
  );
}
