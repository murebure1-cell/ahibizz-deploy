import assert from "node:assert/strict";
import test from "node:test";
import type { RentalBooking } from "../src/lib/rentals";
import type { StayBooking } from "../src/lib/stays";
import {
  closePlan,
  daySummary,
  openPlan,
  rentalDayInstants,
  rentalSpan,
  splitAfter,
  staySpan,
  type UnitSpan,
  unitDayState,
} from "../src/lib/unit-calendar";

const today = "2026-12-12";
function span(
  id: string,
  from: string,
  to: string,
  kind: UnitSpan["kind"] = "block",
  status: UnitSpan["status"] = "confirmed",
): UnitSpan {
  return { id, kind, status, version: 1, from, to, begun: from < today };
}
const stay = (over: Partial<StayBooking>): StayBooking => ({
  id: "s",
  businessId: "b",
  businessTitle: "Apartmani",
  unitId: "u",
  unitName: "Soba 1",
  timezone: "Europe/Sarajevo",
  kind: "customer",
  status: "confirmed",
  version: 3,
  customerName: "Gost",
  totalMinor: 0,
  checkIn: "2026-12-14",
  checkOut: "2026-12-16",
  adults: null,
  children: null,
  cancelDays: null,
  cancelNote: null,
  ...over,
});
const rental = (over: Partial<RentalBooking>): RentalBooking => ({
  id: "r",
  businessId: "b",
  businessTitle: "Rent a car",
  vehicleId: "v",
  vehicleName: "Golf",
  timezone: "Europe/Sarajevo",
  kind: "block",
  status: "confirmed",
  version: 2,
  customerName: null,
  totalMinor: 0,
  startsAt: "2026-12-13T23:00:00.000Z",
  endsAt: "2026-12-15T23:00:00.000Z",
  ...over,
});

test("a day says what holds it: a guest before a request before a closed period", () => {
  const spans = [
    span("a", "2026-12-14", "2026-12-16"),
    span("b", "2026-12-16", "2026-12-18", "customer", "requested"),
    span("c", "2026-12-18", "2026-12-20", "customer"),
    span("d", "2026-12-20", "2026-12-22", "customer", "declined"),
    span("e", "2026-12-22", "2026-12-24", "block", "cancelled"),
  ];
  assert.equal(unitDayState("2026-12-13", spans), "free");
  assert.equal(unitDayState("2026-12-14", spans), "closed");
  assert.equal(unitDayState("2026-12-15", spans), "closed");
  assert.equal(unitDayState("2026-12-16", spans), "requested");
  assert.equal(unitDayState("2026-12-19", spans), "booked");
  // A night ends on the morning of the day after: that day is free again.
  assert.equal(unitDayState("2026-12-20", spans), "free");
  assert.equal(unitDayState("2026-12-23", spans), "free");
  // A vehicle's day can hold both a closed morning and a guest's afternoon: the guest shows.
  assert.equal(
    unitDayState("2026-12-14", [...spans, span("f", "2026-12-14", "2026-12-15", "customer")]),
    "booked",
  );
});

test("closing writes one period for each run of free days and leaves the rest alone", () => {
  const spans = [
    span("guest", "2026-12-15", "2026-12-17", "customer"),
    span("closed", "2026-12-19", "2026-12-20"),
  ];
  assert.deepEqual(closePlan("2026-12-13", "2026-12-21", spans, today), [
    { from: "2026-12-13", to: "2026-12-15" },
    { from: "2026-12-17", to: "2026-12-19" },
    { from: "2026-12-20", to: "2026-12-22" },
  ]);
  // Days behind today are never closed, and a choice of held days closes nothing.
  assert.deepEqual(closePlan("2026-12-10", "2026-12-13", [], today), [
    { from: "2026-12-12", to: "2026-12-14" },
  ]);
  assert.deepEqual(closePlan("2026-12-15", "2026-12-16", spans, today), []);
  assert.deepEqual(closePlan("2026-12-01", "2026-12-05", [], today), []);
});

test("opening withdraws the closed periods it touches and closes again what lies outside", () => {
  const long = span("long", "2026-12-14", "2026-12-24");
  const short = span("short", "2026-12-26", "2026-12-27");
  const guest = span("guest", "2026-12-24", "2026-12-26", "customer");
  const plan = openPlan("2026-12-17", "2026-12-18", [long, short, guest], today);
  assert.deepEqual(
    plan.cancel.map((s) => s.id),
    ["long"],
  );
  assert.deepEqual(plan.keep, [
    { from: "2026-12-14", to: "2026-12-17", of: long, side: "before" },
    { from: "2026-12-19", to: "2026-12-24", of: long, side: "after" },
  ]);
  // The whole period inside the choice leaves nothing to close again; a guest is never touched.
  const whole = openPlan("2026-12-13", "2026-12-30", [long, short, guest], today);
  assert.deepEqual(
    whole.cancel.map((s) => s.id),
    ["long", "short"],
  );
  assert.deepEqual(whole.keep, []);
  // The edge of the choice on the edge of the period keeps only the other side.
  assert.deepEqual(openPlan("2026-12-14", "2026-12-15", [long], today).keep, [
    { from: "2026-12-16", to: "2026-12-24", of: long, side: "after" },
  ]);
  assert.deepEqual(openPlan("2026-12-25", "2026-12-25", [long, short], today).cancel, []);
});

test("a closed period that has begun stays closed and is counted as locked", () => {
  const begun = span("begun", "2026-12-10", "2026-12-15");
  const ahead = span("ahead", "2026-12-16", "2026-12-18");
  const guest = span("guest", "2026-12-18", "2026-12-19", "customer", "requested");
  assert.equal(begun.begun, true);
  const plan = openPlan("2026-12-12", "2026-12-19", [begun, ahead, guest], today);
  assert.deepEqual(
    plan.cancel.map((s) => s.id),
    ["ahead"],
  );
  assert.deepEqual(daySummary("2026-12-10", "2026-12-19", [begun, ahead, guest], today), {
    free: 2,
    closed: 2,
    locked: 3,
    taken: 1,
  });
});

test("a stay is counted in nights and has begun once its first night is behind", () => {
  assert.deepEqual(staySpan(stay({}), today), {
    id: "s",
    kind: "customer",
    status: "confirmed",
    version: 3,
    from: "2026-12-14",
    to: "2026-12-16",
    begun: false,
  });
  assert.equal(staySpan(stay({ checkIn: "2026-12-12" }), today).begun, false);
  assert.equal(staySpan(stay({ checkIn: "2026-12-11" }), today).begun, true);
});

test("a rental touches every local day between its two instants", () => {
  const now = Date.parse("2026-12-12T10:00:00.000Z");
  // Midnight to midnight in Sarajevo: the 14th and the 15th, not the 16th.
  assert.deepEqual(rentalSpan(rental({}), "Europe/Sarajevo", now), {
    id: "r",
    kind: "block",
    status: "confirmed",
    version: 2,
    from: "2026-12-14",
    to: "2026-12-16",
    begun: false,
  });
  // A few hours of one afternoon hold that day alone.
  const hours = rental({
    startsAt: "2026-12-14T13:00:00.000Z",
    endsAt: "2026-12-14T17:00:00.000Z",
  });
  assert.deepEqual(
    [rentalSpan(hours, "Europe/Sarajevo", now).from, rentalSpan(hours, "Europe/Sarajevo", now).to],
    ["2026-12-14", "2026-12-15"],
  );
  assert.equal(
    rentalSpan(rental({ startsAt: "2026-12-12T10:00:00.000Z" }), "Europe/Sarajevo", now).begun,
    true,
  );
});

test("a vehicle's closed days become instants, and today starts at the next full minute", () => {
  const now = Date.parse("2026-12-12T10:00:30.000Z");
  assert.deepEqual(
    rentalDayInstants({ from: "2026-12-14", to: "2026-12-16" }, "Europe/Sarajevo", now),
    { startsAt: "2026-12-13T23:00:00.000Z", endsAt: "2026-12-15T23:00:00.000Z" },
  );
  assert.deepEqual(
    rentalDayInstants({ from: "2026-12-12", to: "2026-12-13" }, "Europe/Sarajevo", now),
    { startsAt: "2026-12-12T10:02:00.000Z", endsAt: "2026-12-12T23:00:00.000Z" },
  );
  // Nothing is left of a day whose last minute is passing.
  assert.equal(
    rentalDayInstants(
      { from: "2026-12-12", to: "2026-12-13" },
      "Europe/Sarajevo",
      Date.parse("2026-12-12T22:59:10.000Z"),
    ),
    null,
  );
  assert.equal(
    rentalDayInstants({ from: "2026-12-14", to: "2026-12-16" }, "Nowhere/Zone", now),
    null,
  );
});

test("a vehicle's run that starts today is written as today and the days after it", () => {
  assert.deepEqual(
    splitAfter(
      [
        { from: "2026-12-12", to: "2026-12-15" },
        { from: "2026-12-18", to: "2026-12-20" },
      ],
      today,
    ),
    [
      { from: "2026-12-12", to: "2026-12-13" },
      { from: "2026-12-13", to: "2026-12-15" },
      { from: "2026-12-18", to: "2026-12-20" },
    ],
  );
  // Today alone stays one period.
  assert.deepEqual(splitAfter([{ from: "2026-12-12", to: "2026-12-13" }], today), [
    { from: "2026-12-12", to: "2026-12-13" },
  ]);
});
