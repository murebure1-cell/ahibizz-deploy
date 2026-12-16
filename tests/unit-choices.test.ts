import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  choiceList,
  STAY_AMENITIES,
  STAY_UNIT_TYPES,
  VEHICLE_BODIES,
  VEHICLE_EXTRAS,
} from "../src/lib/unit-choices";
import { vehicleInput } from "../src/server/rentals/validation";
import { unitInput } from "../src/server/stays/validation";

const car = {
  expectedVersion: 0,
  name: "Golf",
  brand: "Volkswagen",
  model: "Golf 8",
  year: 2022,
  seats: 5,
  fuel: "diesel",
  transmission: "automatic",
  priceMinor: 5000,
  priceUnit: "day",
  enabled: true,
};
const room = {
  expectedVersion: 0,
  name: "Soba",
  type: "room",
  beds: 2,
  priceMinor: 7000,
  enabled: true,
};
const refused = (status: number, code: string) => ({ status, code });

test("a vehicle takes body, doors and extras from the fixed lists", () => {
  for (const body of VEHICLE_BODIES) assert.equal(vehicleInput({ ...car, body }).body, body);
  for (const doors of [2, 3, 4, 5]) assert.equal(vehicleInput({ ...car, doors }).doors, doors);
  assert.deepEqual(vehicleInput({ ...car, extras: [...VEHICLE_EXTRAS].reverse() }).extras, [
    ...VEHICLE_EXTRAS,
  ]);
  const cleared = vehicleInput({ ...car, body: null, doors: null, extras: [] });
  assert.deepEqual([cleared.body, cleared.doors, cleared.extras], [null, null, []]);
});

test("a vehicle outside the lists is refused with 400", () => {
  for (const wrong of [
    { body: "limuzina" },
    { body: "SUV" },
    { body: 1 },
    { doors: 1 },
    { doors: 6 },
    { doors: 4.5 },
    { doors: "4" },
    { extras: ["sauna"] },
    { extras: ["gps", "gps"] },
    { extras: "gps" },
    { extras: [null] },
  ])
    assert.throws(() => vehicleInput({ ...car, ...wrong }), refused(400, "INVALID_RENTAL_INPUT"));
});

test("an older client that sends no body, doors or extras leaves them out, so the stored ones stay", () => {
  const input = vehicleInput(car);
  assert.equal("body" in input, false);
  assert.equal("doors" in input, false);
  assert.equal("extras" in input, false);
});

test("a stay unit takes its type and amenities from the fixed lists", () => {
  for (const type of STAY_UNIT_TYPES) assert.equal(unitInput({ ...room, type }).type, type);
  assert.deepEqual(unitInput({ ...room, amenities: ["wifi", "jacuzzi"] }).amenities, [
    "jacuzzi",
    "wifi",
  ]);
  assert.deepEqual(unitInput({ ...room, amenities: [...STAY_AMENITIES] }).amenities, [
    ...STAY_AMENITIES,
  ]);
  assert.equal("amenities" in unitInput(room), false);
  for (const wrong of [
    { type: "villa" },
    { type: null },
    { amenities: ["sauna"] },
    { amenities: ["wifi", "wifi"] },
    { amenities: null },
  ])
    assert.throws(() => unitInput({ ...room, ...wrong }), refused(400, "INVALID_STAY_INPUT"));
});

test("choiceList keeps the list's order and refuses anything else", () => {
  assert.deepEqual(choiceList(["b", "a"], ["a", "b", "c"] as const), ["a", "b"]);
  assert.equal(choiceList(["a", "a"], ["a"] as const), null);
  assert.equal(choiceList({}, ["a"] as const), null);
});

test("the database checks of 0106 hold the same lists", () => {
  const sql = readFileSync("db/migrations/0106_unit_choices.sql", "utf8");
  const quoted = (values: readonly (string | number)[]) =>
    values.map((value) => `'${value}'`).join(",");
  assert.ok(sql.includes(quoted(VEHICLE_BODIES)));
  assert.ok(sql.includes(quoted(VEHICLE_EXTRAS)));
  assert.ok(sql.includes(quoted(STAY_UNIT_TYPES)));
  assert.ok(sql.replace(/\s+/g, "").includes(quoted(STAY_AMENITIES)));
});
