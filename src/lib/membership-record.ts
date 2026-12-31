import { addMonths, daysBetween } from "./association-aid";
import { dateKey } from "./booking-time";
import { type PackageId, packageMonthlyPrice } from "./packages";

/**
 * "Članarina" as the member sees it (drawing approved on 2026-12-31), the same on the web and in
 * the app: how it stands, what was paid in all, and twelve months, each with what was paid for it.
 */
export type MembershipMonth = {
  /** "2026-05" */
  month: string;
  /** `ahead` is a month of the free year that has not begun. */
  state: "paid" | "free" | "ahead" | "late" | "next" | "none";
  km: number | null;
  /** The day it was paid, or the day it is to be paid. */
  day: string | null;
  package: PackageId | null;
};
export type MembershipRecord = {
  /** Null for accounts that are not charged: the administration and the founder. */
  package: PackageId | null;
  founder: boolean;
  standing: "exempt" | "free" | "paid" | "manual" | "lapsed";
  /** Until when it is paid or free ("2027-01-14"); null when nothing ends. */
  until: string | null;
  daysLeft: number | null;
  /** How much of the paid month or the free year has gone, 0 to 1. */
  gone: number | null;
  /** Not paid when it should have been, and for how many days. */
  late: { days: number } | null;
  cancelled: boolean;
  paidKm: number;
  months: MembershipMonth[];
};

export type MembershipFacts = Pick<
  MembershipRecord,
  "package" | "founder" | "standing" | "cancelled"
> & {
  paidThrough: Date | null;
  freeFrom: Date | null;
  freeUntil: Date | null;
  /** The live subscription is on hold or past due. */
  problem: boolean;
  /** The membership from the next payment, when another one was chosen. */
  nextPackage: PackageId | null;
  /** Oldest first, less refunds. */
  payments: { at: Date; km: number; package: PackageId }[];
};

const zone = "Europe/Sarajevo";
const day = (at: Date) => dateKey(at, zone);
const monthOf = (value: string) => value.slice(0, 7);
const monthsLater = (month: string, count: number) => monthOf(addMonths(`${month}-01`, count));

export function membershipRecord(facts: MembershipFacts, now: Date): MembershipRecord {
  const today = day(now);
  const { standing, payments } = facts;
  const paid = facts.paidThrough && day(facts.paidThrough);
  const freeFrom = facts.freeFrom && day(facts.freeFrom);
  const freeUntil = facts.freeUntil && day(facts.freeUntil);
  const until = standing === "paid" ? paid : standing === "free" ? freeUntil : null;
  const since =
    standing === "lapsed" ? freeUntil : standing === "paid" && facts.problem ? paid : null;
  const from = standing === "free" ? freeFrom : until && addMonths(until, -1);
  // What is held on a subscription is no longer free, whatever is left of the free year.
  const freeEnd =
    standing === "paid" && payments[0]
      ? monthOf(day(payments[0].at))
      : freeUntil && monthOf(freeUntil);
  // Dodo renews a paid membership by itself; a free year is followed by a first payment.
  const dueNext = since || facts.cancelled ? null : until;
  const duePackage = facts.nextPackage ?? facts.package;

  const byMonth = new Map<string, MembershipFacts["payments"]>();
  for (const payment of payments) {
    const month = monthOf(day(payment.at));
    byMonth.set(month, [...(byMonth.get(month) ?? []), payment]);
  }
  const current = monthOf(today);
  const begun = [payments[0] && day(payments[0].at), freeFrom].flatMap((value) =>
    value ? [monthOf(value)] : [],
  );
  const start = begun.sort()[0];
  const eighth = monthsLater(current, -7);
  const months = !start
    ? []
    : Array.from({ length: 12 }, (_, index): MembershipMonth => {
        const month = monthsLater(start > eighth ? start : eighth, index);
        const settled = byMonth.get(month);
        const last = settled?.at(-1);
        if (settled && last)
          return {
            month,
            state: "paid",
            km: Math.round(settled.reduce((sum, { km }) => sum + km, 0) * 100) / 100,
            day: day(last.at),
            package: last.package,
          };
        const due = since ?? dueNext;
        if (due && duePackage && monthOf(due) === month)
          return {
            month,
            state: since ? "late" : "next",
            km: packageMonthlyPrice(duePackage),
            day: due,
            package: duePackage,
          };
        const free = freeFrom && freeEnd && month >= monthOf(freeFrom) && month < freeEnd;
        return {
          month,
          state: free ? (month > current ? "ahead" : "free") : "none",
          km: null,
          day: null,
          package: free ? "basic" : null,
        };
      });

  return {
    package: facts.package,
    founder: facts.founder,
    standing,
    until,
    daysLeft: until && !since ? Math.max(0, daysBetween(today, until)) : null,
    gone:
      until && from && !since
        ? Math.min(1, Math.max(0, daysBetween(from, today) / Math.max(1, daysBetween(from, until))))
        : null,
    late: since ? { days: Math.max(0, daysBetween(since, today)) } : null,
    cancelled: facts.cancelled,
    paidKm: Math.round(payments.reduce((sum, { km }) => sum + km, 0) * 100) / 100,
    months,
  };
}
