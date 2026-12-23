import { type ListView, listViewQuery, readListView } from "./admin-list";
import { adminSectionPath } from "./admin-navigation";
import { numbers } from "./admin-today";

/** Dnevnik: who decided or changed what, and when (src/server/admin/log.ts). */
export const logFilters = { odluke: "Odluke", promjene: "Promjene" } as const;
export type LogFilter = keyof typeof logFilters;
export const logFilterIds = Object.keys(logFilters) as LogFilter[];

/** What a line is about; it gives the line its icon. */
export type LogKind =
  | "member"
  | "business"
  | "reel"
  | "request"
  | "report"
  | "investor"
  | "payment"
  | "content"
  | "administration";
export type LogRow = {
  id: string;
  kind: LogKind;
  /** What was done: "Djelatnost vraćena na dopunu". */
  what: string;
  /** To whom or to what: "Restoran Avlija: nedostaje adresa". */
  subject: string;
  /** Who did it; null where the record does not name anybody. */
  who: string | null;
  at: string;
  href: string | null;
};
export const logPageSize = 50;
export type LogPage = { rows: LogRow[]; total: number };

export type LogView = ListView<LogFilter>;
export const readLogView = (params: URLSearchParams): LogView =>
  readListView(params, logFilters, "odluke");
export const logViewQuery = (view: LogView) => listViewQuery(view, "odluke");
export function logPath(view: LogView): string {
  const query = logViewQuery(view);
  return `${adminSectionPath("log")}${query ? `&${query}` : ""}`;
}

export function readLogPage(value: unknown): LogPage {
  const page = (value ?? {}) as LogPage;
  numbers({ total: page.total }, ["total"]);
  if (!Array.isArray(page.rows)) throw new Error("Invalid log");
  return page;
}
