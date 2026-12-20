import assert from "node:assert/strict";
import test from "node:test";
import {
  addonIdsInput,
  addonQuantity,
  addonsTotal,
  chosenAddons,
} from "../src/server/request-addons";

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

test("add-ons with a count: 1 to 9 each, never mixed with plain ids", () => {
  const towel = "8f3c1a52-1b2c-4d3e-8f40-123456789abd";
  assert.deepEqual(
    addonIdsInput(
      [
        { id: seat.toUpperCase(), count: 2 },
        { id: towel, count: 9 },
      ],
      bad,
    ),
    [
      { id: seat, count: 2 },
      { id: towel, count: 9 },
    ],
  );
  // The plain form stays a list of ids, so such a request hashes as it always did.
  assert.deepEqual(addonIdsInput([seat, towel], bad), [seat, towel]);
  for (const wrong of [
    [seat, { id: towel, count: 1 }],
    [{ id: seat, count: 1 }, towel],
    [{ id: seat, count: 0 }],
    [{ id: seat, count: 10 }],
    [{ id: seat, count: 1.5 }],
    [{ id: seat, count: "2" }],
    [{ id: seat }],
    [{ id: seat, count: 1, name: "x" }],
    [
      { id: seat, count: 1 },
      { id: seat, count: 2 },
    ],
    [null],
    [[seat]],
  ])
    assert.throws(() => addonIdsInput(wrong, bad), JSON.stringify(wrong));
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
  // With a count the stored total is already price × quantity × count.
  assert.equal(
    addonsTotal([
      {
        id: seat,
        name: "doručak",
        priceMinor: 1000,
        priceUnit: "night",
        quantity: 2,
        count: 2,
        totalMinor: 4000,
      },
    ]),
    4000,
  );
});

test("a chosen add-on's total is its price times the time times the count", async () => {
  const row = { id: seat, name: "Doručak", priceMinor: 1000, priceUnit: "night" };
  const client = { query: async () => ({ rows: [row] }) } as never;
  const pick = (choices: Parameters<typeof chosenAddons>[3]) =>
    chosenAddons(client, seat, seat, choices, "2027-01-10", "2027-01-12");
  assert.deepEqual(await pick([{ id: seat, count: 3 }]), [
    { ...row, quantity: 2, count: 3, totalMinor: 6000 },
  ]);
  assert.deepEqual(await pick([seat]), [{ ...row, quantity: 2, count: 1, totalMinor: 2000 }]);
  await assert.rejects(
    pick([{ id: "8f3c1a52-1b2c-4d3e-8f40-123456789abd", count: 1 }, seat] as never),
    {
      code: "ADDON_UNAVAILABLE",
    },
  );
});
