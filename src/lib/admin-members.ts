import type { AdminReminder } from "./admin-home";
import { type ListView, listViewQuery, readListView } from "./admin-list";
import { adminSectionPath } from "./admin-navigation";
import { numbers } from "./admin-today";
import type { PackageId } from "./packages";

/** "Članovi": every account in one list, with the one thing it stands at (src/server/admin/members.ts). */
export const memberStages = {
  admin: { label: "Administracija" },
  suspended: { label: "Suspendovan nalog", tone: "danger" },
  email: { label: "Email nije potvrđen", tone: "warn" },
  approval: { label: "Čeka odobrenje", tone: "accent" },
  review: { label: "Čeka tvoj pregled", tone: "accent" },
  published: { label: "Djelatnost objavljena" },
  draft: { label: "Nacrt nije poslan" },
  none: { label: "Bez djelatnosti" },
} as const satisfies Record<string, { label: string; tone?: "danger" | "warn" | "accent" }>;
export type MemberStage = keyof typeof memberStages;

export const memberFilters = {
  svi: "Svi",
  odobrenje: "Čeka odobrenje",
  email: "Email nije potvrđen",
  "email-dugo": "Email nije potvrđen duže od 3 dana",
  "bez-djelatnosti": "Bez djelatnosti",
  nacrt: "Nacrt nije poslan",
  objavljena: "Objavljena djelatnost",
  placaju: "Plaćaju članarinu",
  suspendovani: "Suspendovani",
} as const;
export type MemberFilter = keyof typeof memberFilters;
export const memberFilterIds = Object.keys(memberFilters) as MemberFilter[];

export const membersPerPage = 30;
export type MemberView = ListView<MemberFilter>;
export function readMemberView(params: URLSearchParams): MemberView {
  // The older queue of accounts that wait for approval is this list with one filter.
  const first = params.get("odjeljak") === "odobrenja" ? "odobrenje" : "svi";
  return readListView(params, memberFilters, first);
}
export const memberViewQuery = (view: MemberView) => listViewQuery(view, "svi");
export function memberListPath(view: MemberView): string {
  const query = memberViewQuery(view);
  return `${adminSectionPath("accounts")}${query ? `&${query}` : ""}`;
}

export type MemberRow = {
  id: string;
  name: string;
  email: string;
  stage: MemberStage;
  businesses: number;
  /** Null for the administration, which holds none. */
  membership: PackageId | null;
  lastSeen: string | null;
  /** The nearest open reminder. */
  reminder: Pick<AdminReminder, "body" | "on"> | null;
};
export type MemberPage = { rows: MemberRow[]; counts: Record<MemberFilter, number> };

export function readMemberPage(value: unknown): MemberPage {
  const page = (value ?? {}) as MemberPage;
  numbers(page.counts, memberFilterIds);
  if (!Array.isArray(page.rows)) throw new Error("Invalid members");
  return page;
}
