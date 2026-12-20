import assert from "node:assert/strict";
import test from "node:test";
import { reminderDue } from "../src/server/booking/reminder-worker";

const at = (iso: string) => new Date(iso);

test("a reminder is due the evening before, from 17 to 20 h on the appointment's own clock", () => {
  // Sarajevo is UTC+1 in December: 17:00 there is 16:00 UTC.
  const appointment = at("2026-12-21T13:30:00.000Z");
  assert.equal(reminderDue(at("2026-12-20T15:59:00.000Z"), appointment, "Europe/Sarajevo"), false);
  assert.equal(reminderDue(at("2026-12-20T16:00:00.000Z"), appointment, "Europe/Sarajevo"), true);
  assert.equal(reminderDue(at("2026-12-20T18:59:00.000Z"), appointment, "Europe/Sarajevo"), true);
  assert.equal(reminderDue(at("2026-12-20T19:00:00.000Z"), appointment, "Europe/Sarajevo"), false);
  // Two evenings before, and the evening of the same day, are not the day before.
  assert.equal(reminderDue(at("2026-12-19T17:00:00.000Z"), appointment, "Europe/Sarajevo"), false);
  assert.equal(
    reminderDue(at("2026-12-21T16:30:00.000Z"), at("2026-12-21T19:00:00.000Z"), "Europe/Sarajevo"),
    false,
  );
});

test("the day before is counted on the appointment's clock, across midnight, summer time and a bad zone", () => {
  // 00:30 on the 22nd in Sarajevo is still the 21st in UTC.
  const late = at("2026-12-21T23:30:00.000Z");
  assert.equal(reminderDue(at("2026-12-21T17:00:00.000Z"), late, "Europe/Sarajevo"), true);
  assert.equal(reminderDue(at("2026-12-20T17:00:00.000Z"), late, "Europe/Sarajevo"), false);
  // Summer: UTC+2, so 17:00 is 15:00 UTC.
  const summer = at("2026-07-10T08:00:00.000Z");
  assert.equal(reminderDue(at("2026-07-09T15:00:00.000Z"), summer, "Europe/Sarajevo"), true);
  assert.equal(reminderDue(at("2026-07-09T14:59:00.000Z"), summer, "Europe/Sarajevo"), false);
  // The same moments on another clock.
  assert.equal(reminderDue(at("2026-07-09T15:00:00.000Z"), summer, "America/New_York"), false);
  assert.equal(reminderDue(at("2026-07-09T21:00:00.000Z"), summer, "America/New_York"), true);
  assert.equal(reminderDue(at("2026-07-09T15:00:00.000Z"), summer, "Nowhere/Zone"), false);
});
