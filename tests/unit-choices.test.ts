import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  choiceList,
  STAY_AMENITIES,
  STAY_BED_TYPES,
  STAY_UNIT_TYPES,
  VEHICLE_BODIES,
  VEHICLE_EXTRAS,
} from "../src/lib/unit-choices";
import { settingsInput } from "../src/server/booking/validation";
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

test("the database checks of 0106 and 0122 hold the same lists", () => {
  const sql = readFileSync("db/migrations/0106_unit_choices.sql", "utf8");
  // Amenities and the bed were widened and added by 0122.
  const later = readFileSync("db/migrations/0122_stay_fields_reel_comments.sql", "utf8");
  const quoted = (values: readonly (string | number)[]) =>
    values.map((value) => `'${value}'`).join(",");
  assert.ok(sql.includes(quoted(VEHICLE_BODIES)));
  assert.ok(sql.includes(quoted(VEHICLE_EXTRAS)));
  assert.ok(sql.includes(quoted(STAY_UNIT_TYPES)));
  assert.ok(later.replace(/\s+/g, "").includes(quoted(STAY_AMENITIES)));
  assert.ok(later.includes(quoted(STAY_BED_TYPES)));
  assert.ok(later.includes(`cardinality(amenities) <= ${STAY_AMENITIES.length}`));
});

test("a stay unit says its guests, bed and area; left out they stay, null clears them", () => {
  for (const amenity of ["wifi", "parking", "klima", "dorucak", "bez_alkohola", "smjer_kible"])
    assert.ok((STAY_AMENITIES as readonly string[]).includes(amenity), amenity);
  assert.equal(new Set(STAY_AMENITIES).size, STAY_AMENITIES.length);
  const plain = unitInput(room);
  for (const key of ["guests", "bedType", "areaM2"]) assert.equal(key in plain, false, key);
  for (const bedType of STAY_BED_TYPES)
    assert.equal(unitInput({ ...room, bedType }).bedType, bedType);
  assert.deepEqual(
    (({ guests, bedType, areaM2 }) => ({ guests, bedType, areaM2 }))(
      unitInput({ ...room, guests: 20, bedType: "double", areaM2: 5 }),
    ),
    { guests: 20, bedType: "double", areaM2: 5 },
  );
  assert.deepEqual(
    (({ guests, bedType, areaM2 }) => ({ guests, bedType, areaM2 }))(
      unitInput({ ...room, guests: null, bedType: null, areaM2: null }),
    ),
    { guests: null, bedType: null, areaM2: null },
  );
  for (const wrong of [
    { guests: 0 },
    { guests: 21 },
    { guests: "2" },
    { bedType: "king" },
    { bedType: 1 },
    { areaM2: 4 },
    { areaM2: 1001 },
    { areaM2: 20.5 },
  ])
    assert.throws(
      () => unitInput({ ...room, ...wrong }),
      refused(400, "INVALID_STAY_INPUT"),
      JSON.stringify(wrong),
    );
});

test("a description of a service, a vehicle or a unit keeps its line breaks and nothing else unseen", () => {
  const service = { name: "Pregled", durationMinutes: 30, priceMinor: 1000, active: true };
  const settings = (row: object) =>
    settingsInput({
      expectedVersion: 0,
      enabled: true,
      timezone: "Europe/Sarajevo",
      windows: [],
      services: [{ ...service, ...row }],
    }).services[0];
  const forms = [
    { read: settings, code: "INVALID_BOOKING_INPUT" },
    { read: (row: object) => vehicleInput({ ...car, ...row }), code: "INVALID_RENTAL_INPUT" },
    { read: (row: object) => unitInput({ ...room, ...row }), code: "INVALID_STAY_INPUT" },
  ];
  for (const { read, code } of forms) {
    const description = (value: unknown) => read({ description: value })?.description;
    assert.equal(
      description("Prvi red.\r\n\r\nDrugi red.\nTreći.\n"),
      "Prvi red.\n\nDrugi red.\nTreći.",
    );
    assert.equal(description(""), null);
    assert.equal(description(null), null);
    assert.equal(description(`${"x".repeat(499)}\r\n${"x".repeat(500)}`)?.length, 1000);
    for (const wrong of ["\n", "a\rb", "a\tb", "a\u0000b", "a\u007fb", "x".repeat(1001), 5])
      assert.throws(() => description(wrong), refused(400, code), JSON.stringify(wrong));
    // One line stays one line everywhere else.
    assert.throws(() => read({ name: "Prvi\nDrugi" }), refused(400, code));
  }
});
