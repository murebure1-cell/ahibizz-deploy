import assert from "node:assert/strict";
import test from "node:test";
import { dayRange, rentalInstant } from "../src/lib/rental-request";

const zone = "Europe/Sarajevo";

test("a chosen day and hour is an instant on the clock of the business", () => {
  assert.equal(rentalInstant("2026-11-27T09:00", zone), "2026-11-27T08:00:00.000Z");
  assert.equal(rentalInstant("2026-07-01T09:30", zone), "2026-07-01T07:30:00.000Z");
  // The night the clocks move forward has no 02:30.
  assert.equal(rentalInstant("2027-03-28T02:30", zone), null);
  for (const bad of ["", "2026-11-27", "2026-11-27 09:00", "27. 11. u 09:00"])
    assert.equal(rentalInstant(bad, zone), null);
});

test("a stretch of days is written short, once for a month it stays in", () => {
  assert.equal(dayRange("2026-12-02", "2026-12-04", "bs"), "2.–4. 12.");
  assert.equal(dayRange("2026-12-30", "2027-01-02", "bs"), "30. 12.–2. 1.");
  assert.equal(dayRange("2026-12-02", "2026-12-02", "bs"), "2. 12.");
  assert.match(dayRange("2026-12-02", "2026-12-04", "en"), /2.*–.*4/);
});
