import { type AdminQueueId, numbers } from "./admin-today";

/**
 * "Danas": what waits for the administration, what it asked to be reminded of and what is worth
 * a look, in one answer of /api/admin/danas (src/server/admin/home.ts).
 */
export const attentionRules = {
  /** An account that has not confirmed its e-mail after three days. */
  emailDays: 3,
  /** A paid place that ends within a week. */
  promotionDays: 7,
  /** A description shorter than this counts as missing. */
  shortDescription: 80,
} as const;

/** What waits: one of the queues, and of the requests what the person wants. */
export type AdminCaseKind =
  | Exclude<AdminQueueId, "reports">
  | "question"
  | "verification"
  | "deletion"
  | "report";
/** One thing that waits, in words, and the page where it is decided. */
export type AdminCase = {
  kind: AdminCaseKind;
  id: string;
  title: string;
  detail: string;
  /** Since when it waits. */
  at: string;
  href: string;
};
/** A note about a member with a day to come back to it ("2026-12-25"). */
export type AdminReminder = {
  id: string;
  body: string;
  on: string;
  memberId: string;
  member: string;
};
const figures = [
  "members",
  "membersWeek",
  "businesses",
  "businessesWeek",
  "viewsToday",
  "viewsYesterday",
  "bookingsWeek",
] as const;
const attention = ["noPhoto", "noPin", "noDescription", "unconfirmed", "ending"] as const;
export type AdminHome = {
  /** `paidMonth` is in KM; null while payments are switched off. A trial's payments are no money. */
  figures: Record<(typeof figures)[number], number> & { paidMonth: number | null; trial: boolean };
  cases: AdminCase[];
  reminders: AdminReminder[];
  attention: Record<(typeof attention)[number], number>;
};

export function readAdminHome(value: unknown): AdminHome {
  const home = (value ?? {}) as AdminHome;
  numbers(home.figures, figures);
  numbers(home.attention, attention);
  if (!Array.isArray(home.cases) || !Array.isArray(home.reminders))
    throw new Error("Invalid administration home");
  return home;
}
