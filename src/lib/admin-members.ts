import type { AdminReminder } from "./admin-home";
import { adminSectionPath } from "./admin-navigation";
import { numbers } from "./admin-today";
import type { PackageId } from "./packages";

/**
 * "Članovi": every account in one list, with the one thing it stands at (src/server/admin/members.ts).
 * The list's place (filter, search, page) is in the address, so Back returns to the same rows.
 */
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
  "bez-djelatnosti": "Bez djelatnosti",
  nacrt: "Nacrt nije poslan",
  objavljena: "Objavljena djelatnost",
  placaju: "Plaćaju članarinu",
  suspendovani: "Suspendovani",
} as const;
export type MemberFilter = keyof typeof memberFilters;
export const memberFilterIds = Object.keys(memberFilters) as MemberFilter[];

export const membersPerPage = 30;
export type MemberView = { show: MemberFilter; q: string; page: number };

/** The view an address asks for; the same names in the page's address and in its read. */
export function readMemberView(params: URLSearchParams): MemberView {
  // The older queue of accounts that wait for approval is this list with one filter.
  const asked = params.get("odjeljak") === "odobrenja" ? "odobrenje" : params.get("prikaz");
  const page = Number(params.get("strana") ?? 1);
  return {
    show: asked && Object.hasOwn(memberFilters, asked) ? (asked as MemberFilter) : "svi",
    q: (params.get("trazi") ?? "").trim().slice(0, 100),
    page: Number.isSafeInteger(page) && page > 0 && page <= 1000 ? page : 1,
  };
}
export function memberViewQuery({ show, q, page }: MemberView): string {
  const query = new URLSearchParams();
  if (show !== "svi") query.set("prikaz", show);
  if (q) query.set("trazi", q);
  if (page > 1) query.set("strana", String(page));
  return query.toString();
}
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
