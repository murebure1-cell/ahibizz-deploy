import assert from "node:assert/strict";
import test from "node:test";
import { addonIdsInput, addonQuantity, addonsTotal } from "../src/server/request-addons";

const bad = () => {
  throw new Error("bad");
};
const seat = "8f3c1a52-1b2c-4d3e-8f40-123456789abc";

test("add-on ids: absent or empty stays absent, at most 20 different ids", () => {
  assert.equal(addonIdsInput(undefined, bad), undefined);
  assert.equal(addonIdsInput([], bad), undefined);
  assert.deepEqual(addonIdsInput([seat.toUpperCase()], bad), [seat]);
  for (const wrong of ["x", [seat, seat], ["sjedalica"], Array(21).fill(seat), [1]])
    assert.throws(() => addonIdsInput(wrong, bad));
});

test("a piece counts once; hours, days and nights count each started one", () => {
  const from = "2027-01-10T10:15:00.000Z";
  assert.equal(addonQuantity("piece", from, "2027-01-13T10:15:00.000Z"), 1);
  assert.equal(addonQuantity("hour", from, "2027-01-10T12:45:00.000Z"), 3);
  assert.equal(addonQuantity("day", from, "2027-01-11T12:00:00.000Z"), 2);
  assert.equal(addonQuantity("night", "2027-01-10", "2027-01-13"), 3);
  assert.equal(addonQuantity("day", from, "2027-01-10T11:00:00.000Z"), 1);
  assert.equal(
    addonsTotal([
      { id: seat, name: "a", priceMinor: 500, priceUnit: "hour", quantity: 3, totalMinor: 1500 },
      { id: seat, name: "b", priceMinor: 900, priceUnit: "piece", quantity: 1, totalMinor: 900 },
    ]),
    2400,
  );
});
