import { addDays, dateKey, localInstant } from "./booking-time";
import type { RentalBooking } from "./rentals";
import type { StayBooking } from "./stays";

/**
 * The owner's calendar of one unit (a room, an apartment or a vehicle), counted in whole local
 * days: what each day holds, and what closing or opening the chosen days asks of the server.
 * Closing writes one closed period for every run of free days; opening withdraws the closed
 * periods the choice touches and closes again what lies outside it. Days a guest asked for or
 * holds are never touched, and a closed period that has begun stays (the server's rule).
 */
export type UnitSpan = {
  id: string;
  kind: "customer" | "block";
  status: "requested" | "confirmed" | "declined" | "cancelled";
  version: number;
  /** The first local day it touches and the first one after it. */
  from: string;
  to: string;
  /** Begun already: the server no longer lets the owner withdraw it. */
  begun: boolean;
};
export type UnitDayState = "free" | "closed" | "requested" | "booked";
/** `to` is the first day after the range. */
export type DayRange = { from: string; to: string };
export type KeptRange = DayRange & { of: UnitSpan; side: "before" | "after" };
export type OpenPlan = {
  /** Closed periods to withdraw. */
  cancel: UnitSpan[];
  /** What of them lies outside the chosen days and is closed again. */
  keep: KeptRange[];
};
export type DaySummary = {
  free: number;
  /** Closed days that can be opened. */
  closed: number;
  /** Closed days of a period that has begun. */
  locked: number;
  /** Days a guest asked for or holds. */
  taken: number;
};

const live = (span: UnitSpan) => span.status === "requested" || span.status === "confirmed";
const covers = (span: UnitSpan, day: string) => span.from <= day && span.to > day;

export function staySpan(entry: StayBooking, today: string): UnitSpan {
  return {
    id: entry.id,
    kind: entry.kind,
    status: entry.status,
    version: entry.version,
    from: entry.checkIn,
    to: entry.checkOut,
    begun: entry.checkIn < today,
  };
}

export function rentalSpan(entry: RentalBooking, zone: string, now: number): UnitSpan {
  return {
    id: entry.id,
    kind: entry.kind,
    status: entry.status,
    version: entry.version,
    from: dateKey(new Date(entry.startsAt), zone),
    to: addDays(dateKey(new Date(Date.parse(entry.endsAt) - 1), zone), 1),
    begun: Date.parse(entry.startsAt) <= now,
  };
}

export function unitDayState(day: string, spans: readonly UnitSpan[]): UnitDayState {
  let state: UnitDayState = "free";
  for (const span of spans) {
    if (!live(span) || !covers(span, day)) continue;
    if (span.kind === "block") {
      if (state === "free") state = "closed";
    } else if (span.status === "confirmed") return "booked";
    else state = "requested";
  }
  return state;
}

/** The chosen days from `from` to `until`, both counted, never before today. */
function chosen(from: string, until: string, today: string) {
  const days: string[] = [];
  for (let day = from < today ? today : from; day <= until; day = addDays(day, 1)) days.push(day);
  return days;
}

export function daySummary(
  from: string,
  until: string,
  spans: readonly UnitSpan[],
  today: string,
): DaySummary {
  const summary: DaySummary = { free: 0, closed: 0, locked: 0, taken: 0 };
  for (const day of chosen(from, until, today)) {
    const state = unitDayState(day, spans);
    if (state === "free") summary.free++;
    else if (state !== "closed") summary.taken++;
    else if (
      spans.some((span) => live(span) && span.kind === "block" && covers(span, day) && !span.begun)
    )
      summary.closed++;
    else summary.locked++;
  }
  return summary;
}

/** One closed period for every run of free days among the chosen ones. */
export function closePlan(
  from: string,
  until: string,
  spans: readonly UnitSpan[],
  today: string,
): DayRange[] {
  const runs: DayRange[] = [];
  for (const day of chosen(from, until, today)) {
    if (unitDayState(day, spans) !== "free") continue;
    const last = runs.at(-1);
    if (last?.to === day) last.to = addDays(day, 1);
    else runs.push({ from: day, to: addDays(day, 1) });
  }
  return runs;
}

/**
 * A run that starts on `day` and goes on after it, as two: that day and the rest. A vehicle's
 * closed period begins within minutes when it starts today, and one that has begun can no longer
 * be opened; written apart, the days after today stay free to open until they come.
 */
export function splitAfter(runs: readonly DayRange[], day: string): DayRange[] {
  const next = addDays(day, 1);
  return runs.flatMap((run) =>
    run.from === day && run.to > next
      ? [
          { from: day, to: next },
          { from: next, to: run.to },
        ]
      : [run],
  );
}

/** The closed periods the chosen days touch, and what of them stays closed around the choice. */
export function openPlan(
  from: string,
  until: string,
  spans: readonly UnitSpan[],
  today: string,
): OpenPlan {
  const start = from < today ? today : from;
  const end = addDays(until, 1);
  const plan: OpenPlan = { cancel: [], keep: [] };
  if (start >= end) return plan;
  for (const span of spans) {
    if (!live(span) || span.kind !== "block" || span.begun) continue;
    if (span.from >= end || span.to <= start) continue;
    plan.cancel.push(span);
    if (span.from < start) plan.keep.push({ from: span.from, to: start, of: span, side: "before" });
    if (span.to > end) plan.keep.push({ from: end, to: span.to, of: span, side: "after" });
  }
  return plan;
}

/**
 * A closed period of a vehicle in whole local days, as the instants the server takes. Today
 * starts at the next full minute, because a period may not begin in the past.
 */
export function rentalDayInstants(range: DayRange, zone: string, now: number) {
  const startsAt = localInstant(range.from, 0, zone);
  const endsAt = localInstant(range.to, 0, zone);
  if (!startsAt || !endsAt) return null;
  const earliest = (Math.floor(now / 60_000) + 2) * 60_000;
  const begin = new Date(Math.max(Date.parse(startsAt), earliest)).toISOString();
  return begin < endsAt ? { startsAt: begin, endsAt } : null;
}
