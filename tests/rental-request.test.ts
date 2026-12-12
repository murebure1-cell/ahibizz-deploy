import assert from "node:assert/strict";
import test from "node:test";
import {
  rentalChooseDay,
  rentalDay,
  rentalDayTaken,
  rentalDefaults,
  rentalInstant,
  rentalTimes,
  rentalUnits,
  rentalWhen,
  takenDays,
} from "../src/lib/rental-request";

const zone = "Europe/Sarajevo";

test("a chosen day and hour is an instant on the clock of the business", () => {
  assert.equal(rentalInstant("2026-11-27T09:00", zone), "2026-11-27T08:00:00.000Z");
  assert.equal(rentalInstant("2026-07-01T09:30", zone), "2026-07-01T07:30:00.000Z");
  // The night the clocks move forward has no 02:30.
  assert.equal(rentalInstant("2027-03-28T02:30", zone), null);
  for (const bad of ["", "2026-11-27", "2026-11-27 09:00", "27. 11. u 09:00"])
    assert.equal(rentalInstant(bad, zone), null);
});

test("a rental is counted in started hours or started 24-hour periods", () => {
  const from = "2026-11-27T08:00:00.000Z";
  assert.equal(rentalUnits("day", from, "2026-11-29T08:00:00.000Z"), 2);
  assert.equal(rentalUnits("day", from, "2026-11-29T08:01:00.000Z"), 3);
  assert.equal(rentalUnits("day", from, "2026-11-27T09:00:00.000Z"), 1);
  assert.equal(rentalUnits("hour", from, "2026-11-27T10:30:00.000Z"), 3);
  assert.equal(rentalUnits("hour", from, from), 0);
  assert.equal(rentalUnits("day", "2026-11-29T08:00:00.000Z", from), 0);
  assert.equal(rentalUnits("day", "nije", from), 0);
});

test("the hours offered are the half hours, and a time between them is kept", () => {
  const times = rentalTimes();
  assert.equal(times.length, 48);
  assert.equal(times[0], "00:00");
  assert.equal(times[19], "09:30");
  assert.equal(times.at(-1), "23:30");
  const kept = rentalTimes("09:15");
  assert.equal(kept.length, 49);
  assert.deepEqual(kept.slice(18, 21), ["09:00", "09:15", "09:30"]);
  assert.equal(rentalTimes("09:30").length, 48);
  assert.equal(rentalTimes("25:99").length, 48);
});

test("the first offer is tomorrow morning for a day, and the return stays after the pick-up", () => {
  const first = rentalDefaults("2026-11-30");
  assert.deepEqual(first, { pickup: "2026-12-01T09:00", dropoff: "2026-12-02T09:00" });
  // Moving the pick-up past the return carries the return to the same hour a day later.
  assert.deepEqual(rentalWhen(first, { pickup: "2026-12-05T14:00" }), {
    pickup: "2026-12-05T14:00",
    dropoff: "2026-12-06T14:00",
  });
  // An earlier pick-up leaves the return alone.
  assert.deepEqual(rentalWhen(first, { pickup: "2026-12-01T07:30" }), {
    pickup: "2026-12-01T07:30",
    dropoff: "2026-12-02T09:00",
  });
  // The return is the visitor's own choice, even a wrong one: the screen says so.
  assert.deepEqual(rentalWhen(first, { dropoff: "2026-11-30T09:00" }), {
    pickup: "2026-12-01T09:00",
    dropoff: "2026-11-30T09:00",
  });
});

test("taken days are named in order, joined where they touch, from today on", () => {
  const entries = [
    { startsAt: "2026-12-10T08:00:00.000Z", endsAt: "2026-12-11T08:00:00.000Z" },
    { startsAt: "2026-12-02T08:00:00.000Z", endsAt: "2026-12-04T08:00:00.000Z" },
    // Ends at midnight in Sarajevo: the 5th itself is free.
    { startsAt: "2026-12-04T10:00:00.000Z", endsAt: "2026-12-04T23:00:00.000Z" },
    { startsAt: "2026-11-20T08:00:00.000Z", endsAt: "2026-11-22T08:00:00.000Z" },
    { startsAt: "2026-12-30T08:00:00.000Z", endsAt: "2027-01-02T08:00:00.000Z" },
  ];
  assert.deepEqual(takenDays(entries, zone, "2026-11-26"), {
    periods: ["2.–4. 12.", "10.–11. 12.", "30. 12.–2. 1."],
    more: false,
  });
  assert.deepEqual(takenDays(entries, zone, "2026-11-26", "bs", 2), {
    periods: ["2.–4. 12.", "10.–11. 12."],
    more: true,
  });
  // A stretch that began before today is named from today.
  assert.deepEqual(takenDays(entries, zone, "2026-12-03", "bs", 1), {
    periods: ["3.–4. 12."],
    more: true,
  });
  assert.deepEqual(
    takenDays(
      [{ startsAt: "2026-12-02T08:00:00.000Z", endsAt: "2026-12-02T12:00:00.000Z" }],
      zone,
      "2026-11-26",
    ),
    { periods: ["2. 12."], more: false },
  );
  assert.match(takenDays(entries, zone, "2026-11-26", "en").periods[0] ?? "", /2.*–.*4/);
  assert.deepEqual(takenDays([], zone, "2026-11-26"), { periods: [], more: false });
  assert.deepEqual(takenDays([{ startsAt: "nije", endsAt: "ni ovo" }], zone, "2026-11-26"), {
    periods: [],
    more: false,
  });
});

test("the first press on the month is the pick-up, the second the return", () => {
  const today = "2026-12-12";
  const start = { pickup: "2026-12-13T09:00", dropoff: "2026-12-14T09:00", choosingEnd: false };
  // The pick-up moves and the return keeps its length after it.
  const picked = rentalChooseDay(start, "2026-12-20", today);
  assert.deepEqual(picked, {
    pickup: "2026-12-20T09:00",
    dropoff: "2026-12-21T09:00",
    choosingEnd: true,
  });
  // The return takes the pressed day and keeps its hour.
  assert.deepEqual(rentalChooseDay(picked, "2026-12-23", today), {
    pickup: "2026-12-20T09:00",
    dropoff: "2026-12-23T09:00",
    choosingEnd: false,
  });
  // On the pick-up's own day the return comes an hour after it, or the next day near midnight.
  assert.equal(rentalChooseDay(picked, "2026-12-20", today).dropoff, "2026-12-20T10:00");
  const late = { ...picked, pickup: "2026-12-20T23:30", dropoff: "2026-12-21T23:30" };
  assert.equal(rentalChooseDay(late, "2026-12-20", today).dropoff, "2026-12-21T23:30");
  // A day before the pick-up starts again from there, and the return that still comes after
  // it keeps its place until the next press; a day behind us changes nothing.
  assert.deepEqual(rentalChooseDay(picked, "2026-12-15", today), {
    pickup: "2026-12-15T09:00",
    dropoff: "2026-12-21T09:00",
    choosingEnd: true,
  });
  assert.equal(rentalChooseDay(picked, "2026-12-11", today), picked);
});

test("a day of the month is free, taken for a part or taken whole", () => {
  const entries = [
    // 2. 12. 09:00 to 4. 12. 09:00 on Sarajevo's clock.
    { startsAt: "2026-12-02T08:00:00.000Z", endsAt: "2026-12-04T08:00:00.000Z" },
    // Two bookings that meet at noon and cover the 10th between them.
    { startsAt: "2026-12-09T23:00:00.000Z", endsAt: "2026-12-10T11:00:00.000Z" },
    { startsAt: "2026-12-10T11:00:00.000Z", endsAt: "2026-12-10T23:00:00.000Z" },
  ];
  assert.equal(rentalDayTaken(entries, "2026-12-01", zone), null);
  assert.equal(rentalDayTaken(entries, "2026-12-02", zone), "part");
  assert.equal(rentalDayTaken(entries, "2026-12-03", zone), "all");
  assert.equal(rentalDayTaken(entries, "2026-12-04", zone), "part");
  assert.equal(rentalDayTaken(entries, "2026-12-10", zone), "all");
  assert.equal(rentalDayTaken([{ startsAt: "nije", endsAt: "ni ovo" }], "2026-12-03", zone), null);
  assert.equal(rentalDayTaken(entries, "nije dan", zone), null);

  const choice = { pickup: "2026-12-05T09:00", dropoff: "2026-12-08T09:00", choosingEnd: false };
  const day = (value: string) => rentalDay(choice, value, entries, zone, "2026-12-02");
  assert.deepEqual(day("2026-12-05"), {
    role: "arrival",
    taken: false,
    part: false,
    disabled: false,
  });
  assert.equal(day("2026-12-06").role, "between");
  assert.equal(day("2026-12-08").role, "departure");
  assert.equal(day("2026-12-09").role, null);
  // Taken whole is closed; taken for a part stays open, and the server checks the exact hours.
  assert.deepEqual(day("2026-12-03"), { role: null, taken: true, part: false, disabled: true });
  assert.deepEqual(day("2026-12-04"), { role: null, taken: false, part: true, disabled: false });
  assert.equal(day("2026-12-01").disabled, true);
});
