import type { MembershipBilling } from "./admin-billing";

/**
 * "Pomoć udruženja": what the association gave a member and what came back, in instalments, with
 * no interest and no fee (migration 0143). Books only; amounts are in feninga, days are days of
 * the calendar ("2027-01-05").
 */
export type AidPayment = { id: string; amountMinor: number; paidOn: string };
export type Aid = {
  id: string;
  amountMinor: number;
  givenOn: string;
  instalments: number;
  firstDue: string;
  payments: AidPayment[];
};
export const aidLimits = { amountMinor: 100_000_000, instalments: 120, note: 2000 } as const;

export type AidInstalment = {
  /** 1 for the first. */
  number: number;
  due: string;
  amountMinor: number;
  /** What of it has come back; payments fill the instalments in their order. */
  paidMinor: number;
  late: boolean;
};
export type AidPlan = {
  paidMinor: number;
  leftMinor: number;
  instalments: AidInstalment[];
  /** The first instalment that has not come back whole and is not late. */
  next: AidInstalment | null;
  late: { amountMinor: number; since: string; days: number } | null;
};

/** The same day `count` months later; a month without it ends sooner: 31. 1. leads to 28. 2. */
export function addMonths(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + count, Math.min(date, last)))
    .toISOString()
    .slice(0, 10);
}
/** Whole days from one day to a later one. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Equal instalments a month apart; the last one takes the odd feninga. */
export function aidInstalments({
  amountMinor,
  instalments,
  firstDue,
}: Pick<Aid, "amountMinor" | "instalments" | "firstDue">) {
  const each = Math.floor(amountMinor / instalments);
  return Array.from({ length: instalments }, (_, index) => ({
    number: index + 1,
    due: addMonths(firstDue, index),
    amountMinor: index === instalments - 1 ? amountMinor - each * index : each,
  }));
}

/** An instalment is late from the day after it was due. */
export function aidPlan(aid: Omit<Aid, "id" | "givenOn">, today: string): AidPlan {
  const paidMinor = aid.payments.reduce((sum, payment) => sum + payment.amountMinor, 0);
  let left = paidMinor;
  const instalments = aidInstalments(aid).map((item): AidInstalment => {
    const covered = Math.min(left, item.amountMinor);
    left -= covered;
    return { ...item, paidMinor: covered, late: covered < item.amountMinor && item.due < today };
  });
  const late = instalments.filter((item) => item.late);
  const since = late[0]?.due;
  return {
    paidMinor,
    leftMinor: aid.amountMinor - paidMinor,
    instalments,
    next: instalments.find((item) => !item.late && item.paidMinor < item.amountMinor) ?? null,
    late: since
      ? {
          amountMinor: late.reduce((sum, item) => sum + item.amountMinor - item.paidMinor, 0),
          since,
          days: daysBetween(since, today),
        }
      : null,
  };
}

/** The first instalment the form offers: a month after the day the help was given. */
export const firstInstalment = (givenOn: string) => addMonths(givenOn, 1);

/** An amount as it is typed: "1200", "1.200", "1.200,50 KM"; anything else is null. */
export function aidAmount(value: string): number | null {
  const typed = value.replace(/km/i, "").trim();
  const plain = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(typed) ? typed.replaceAll(".", "") : typed;
  if (!/^\d{1,7}([.,]\d{1,2})?$/.test(plain)) return null;
  const minor = Math.round(Number(plain.replace(",", ".")) * 100);
  return minor > 0 && minor <= aidLimits.amountMinor ? minor : null;
}

/** One line of the administration's list. */
export type AdminAid = Aid & {
  /** Null when the account was erased; the name is then the one written with the entry. */
  userId: string | null;
  name: string;
  note: string;
  billing: MembershipBilling;
};
/** Late ones first, then by the next instalment; what came back whole is last. */
export function sortedAids(rows: readonly AdminAid[], today: string) {
  const place = (plan: AidPlan) => plan.late?.since ?? plan.next?.due ?? "9999-12-31";
  return rows
    .map((aid) => ({ aid, plan: aidPlan(aid, today) }))
    .sort(
      (a, b) =>
        Number(!a.plan.late) - Number(!b.plan.late) ||
        place(a.plan).localeCompare(place(b.plan)) ||
        b.aid.givenOn.localeCompare(a.aid.givenOn),
    );
}
export function readAdminAids(value: unknown): { today: string; rows: AdminAid[] } {
  const page = (value ?? {}) as { today: string; rows: AdminAid[] };
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(page.today) ||
    !Array.isArray(page.rows) ||
    !page.rows.every((row) => row.amountMinor > 0 && Array.isArray(row.payments))
  )
    throw new Error("Invalid aid list");
  return page;
}
