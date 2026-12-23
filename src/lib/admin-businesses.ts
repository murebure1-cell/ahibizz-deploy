import { type ListView, listViewQuery, readListView } from "./admin-list";
import { adminSectionPath } from "./admin-navigation";
import { numbers } from "./admin-today";

/** The one thing the administration's lists say of a business: what stops it, what waits, what it lacks. */
export type BusinessFacts = {
  status: "draft" | "pending" | "published" | "archived";
  suspended: boolean;
  /** Published, with changes or new pictures sent for a look. */
  changes: boolean;
  hasPin: boolean;
  hasPhoto: boolean;
  /** A few words at least (attentionRules.shortDescription). */
  described: boolean;
};
export type BusinessStanding = {
  label: string;
  tone?: "danger" | "warn" | "accent";
  /** What the button of its row does. */
  act: "Pregledaj" | "Dopuni" | "Otvori";
};
export function businessStanding(facts: BusinessFacts): BusinessStanding {
  if (facts.suspended) return { label: "Suspendovana", tone: "danger", act: "Otvori" };
  if (facts.status === "archived") return { label: "Sakrivena", act: "Otvori" };
  if (facts.status === "pending")
    return { label: "Nova, čeka pregled", tone: "accent", act: "Pregledaj" };
  if (facts.status === "draft") return { label: "Nacrt", act: "Otvori" };
  if (facts.changes) return { label: "Izmjene čekaju pregled", tone: "accent", act: "Pregledaj" };
  if (!facts.hasPin) return { label: "Bez tačke na mapi", tone: "warn", act: "Dopuni" };
  if (!facts.hasPhoto) return { label: "Bez fotografije", tone: "warn", act: "Dopuni" };
  if (!facts.described) return { label: "Kratak opis", tone: "warn", act: "Dopuni" };
  return { label: "Objavljena", act: "Otvori" };
}

/** "Djelatnosti": every business in one list (src/server/admin/businesses.ts). */
export const businessFilters = {
  sve: "Sve",
  "ceka-pregled": "Čeka pregled",
  objavljene: "Objavljene",
  nacrti: "Nacrti",
  "bez-fotografije": "Bez fotografije",
  "bez-tacke": "Bez tačke na mapi",
  "kratak-opis": "Kratak opis",
  sakrivene: "Sakrivene",
} as const;
export type BusinessFilter = keyof typeof businessFilters;
export const businessFilterIds = Object.keys(businessFilters) as BusinessFilter[];

export const businessesPerPage = 30;
export type BusinessView = ListView<BusinessFilter>;
export function readBusinessView(params: URLSearchParams): BusinessView {
  // The older review queue is this list with one filter.
  const first = params.get("odjeljak") === "pregled" ? "ceka-pregled" : "sve";
  return readListView(params, businessFilters, first);
}
export const businessViewQuery = (view: BusinessView) => listViewQuery(view, "sve");
export function businessListPath(view: BusinessView): string {
  const query = businessViewQuery(view);
  return `${adminSectionPath("businesses")}${query ? `&${query}` : ""}`;
}

export type BusinessRow = BusinessStanding & {
  id: string;
  title: string;
  category: string | null;
  city: string | null;
  owner: { id: string; name: string };
};
export type BusinessPage = { rows: BusinessRow[]; counts: Record<BusinessFilter, number> };
export function readBusinessPage(value: unknown): BusinessPage {
  const page = (value ?? {}) as BusinessPage;
  numbers(page.counts, businessFilterIds);
  if (!Array.isArray(page.rows)) throw new Error("Invalid businesses");
  return page;
}
