"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  type AdminSection,
  readAdminBusiness,
  readAdminNavigation,
} from "../../lib/admin-navigation";
import { ReviewsAdmin } from "../reviews/ReviewsAdmin";
import { panel } from "../ui/Panel";
import { AdminBusinesses } from "./AdminBusinesses";
import { AdminContent } from "./AdminContent";
import { AdminLog } from "./AdminLog";
import { AdminMembers } from "./AdminMembers";
import { AdminMore } from "./AdminMore";
import { AdminPayments } from "./AdminPayments";
import { AdminStatistics } from "./AdminStatistics";
import { AdminSystem } from "./AdminSystem";
import { AdminToday } from "./AdminToday";
import { Memberships } from "./Memberships";

/** An answer or an entry half written: it stays as it was while another section is open. */
const kept: Partial<Record<AdminSection, "businesses" | "reviews">> = {
  businesses: "businesses",
  businessQueue: "businesses",
  reviews: "reviews",
};

/**
 * The sections of /administracija; the address says which one is open, and each draws its own
 * head. The frame around them is AdminShell. The server page authorizes access; each endpoint
 * independently checks the current owner.
 */
export function AdminDashboard({
  accountId,
  billing,
}: {
  accountId: string;
  /** The mode of web billing as the server knows it; null (off): nothing of billing is asked. */
  billing: "test" | "live" | null;
}) {
  const params = new URLSearchParams(useSearchParams()?.toString() ?? "");
  const section = readAdminNavigation(params);
  const workspace = kept[section];
  // The queue of accounts that wait for approval is the same list with one filter.
  const members = section === "accounts" || section === "approvalQueue";
  const [opened, setOpened] = useState<readonly string[]>([]);
  if (workspace && !opened.includes(workspace)) setOpened([...opened, workspace]);
  return (
    <main id="glavni-sadrzaj">
      {opened.includes("businesses") && (
        <div className={panel.page} hidden={workspace !== "businesses"}>
          <AdminBusinesses
            expectedAccountId={accountId}
            active={workspace === "businesses"}
            waiting={section === "businessQueue"}
            openBusinessId={readAdminBusiness(params)}
          />
        </div>
      )}
      {opened.includes("reviews") && (
        <div className={panel.page} hidden={workspace !== "reviews"}>
          <ReviewsAdmin expectedAccountId={accountId} active={workspace === "reviews"} />
        </div>
      )}
      {!workspace && (
        <div className={panel.page} key={members ? "members" : section}>
          {members ? (
            <AdminMembers accountId={accountId} />
          ) : section === "log" ? (
            <AdminLog accountId={accountId} />
          ) : section === "memberships" ? (
            <Memberships accountId={accountId} billing={billing} />
          ) : section === "payments" ? (
            <AdminPayments accountId={accountId} billing={billing} />
          ) : section === "statistics" ? (
            <AdminStatistics accountId={accountId} />
          ) : section === "content" ? (
            <AdminContent accountId={accountId} />
          ) : section === "system" ? (
            <AdminSystem accountId={accountId} />
          ) : section === "more" ? (
            <AdminMore accountId={accountId} />
          ) : (
            <AdminToday accountId={accountId} />
          )}
        </div>
      )}
    </main>
  );
}
