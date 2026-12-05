import assert from "node:assert/strict";
import test from "node:test";
import {
  judgeMapPoint,
  lookUpMapPoints,
  type MapPointBusiness,
  mapPointQuery,
  mapPointRefusal,
  plainPlace,
} from "../src/lib/map-points";
import { readGeocoderResults } from "../src/lib/place-search";

// Every address, street and business here is made up; the results have the shape of Google's
// Geocoder answers and are never fetched.
type Part = [long: string, short: string, ...types: string[]];
function result(change: {
  types?: string[];
  locationType?: string;
  partial?: boolean;
  parts?: Part[];
  formatted?: string;
  at?: [number, number];
}) {
  const [lat, lng] = change.at ?? [44.5384, 18.6671];
  return {
    types: change.types ?? ["street_address"],
    formatted_address: change.formatted ?? "Primjer ulica 12, Tuzla 75000, Bosna i Hercegovina",
    ...(change.partial ? { partial_match: true } : {}),
    address_components: (
      change.parts ?? [
        ["12", "12", "street_number"],
        ["Primjer ulica", "Primjer ul.", "route"],
        ["Tuzla", "Tuzla", "locality", "political"],
        ["Tuzlanski kanton", "TK", "administrative_area_level_2", "political"],
        ["Federacija Bosne i Hercegovine", "FBiH", "administrative_area_level_1", "political"],
        ["Bosna i Hercegovina", "BA", "country", "political"],
        ["75000", "75000", "postal_code"],
      ]
    ).map(([long_name, short_name, ...types]) => ({ long_name, short_name, types })),
    geometry: {
      // Google gives a LatLng with methods.
      location: { lat: () => lat, lng: () => lng },
      location_type: change.locationType ?? "ROOFTOP",
    },
  };
}
const geocoded = (...changes: Parameters<typeof result>[0][]) =>
  readGeocoderResults(changes.map(result));
const inCity = (
  city: string,
  country: [string, string] = ["Bosna i Hercegovina", "BA"],
): Part[] => [
  ["12", "12", "street_number"],
  ["Primjer ulica", "Primjer ulica", "route"],
  [city, city, "locality", "political"],
  [...country, "country", "political"],
];
const business = (change: Partial<MapPointBusiness> = {}): MapPointBusiness => ({
  id: "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
  title: "Stolarija Primjer QA",
  addressLine: "Primjer ulica 12",
  city: "Tuzla",
  countryCode: "BA",
  version: 2,
  ...change,
});
const reason = (stated: MapPointBusiness, ...found: Parameters<typeof result>[0][]) => {
  const verdict = judgeMapPoint(stated, geocoded(...found));
  return verdict.exact ? `exact ${verdict.precision}` : verdict.reason;
};

test("the Geocoder's results are read strictly", () => {
  const [first] = geocoded({});
  assert.deepEqual(first?.point, { latitude: 44.5384, longitude: 18.6671 });
  assert.equal(first?.locationType, "ROOFTOP");
  assert.equal(first?.partialMatch, false);
  assert.equal(first?.countryCode, "BA");
  assert.deepEqual(first?.places, [
    "Tuzla",
    "Tuzlanski kanton",
    "TK",
    "Federacija Bosne i Hercegovine",
    "FBiH",
  ]);
  // A plain pair is read too; a result without a usable position is not a result.
  const plain = { ...result({}), geometry: { location: { lat: 1, lng: 2 }, location_type: 7 } };
  assert.deepEqual(readGeocoderResults([plain])[0]?.point, { latitude: 1, longitude: 2 });
  assert.equal(readGeocoderResults([plain])[0]?.locationType, "");
  for (const broken of [
    null,
    "results",
    [null, {}, { geometry: {} }, { geometry: { location: { lat: "44", lng: 18 } } }],
    [{ ...result({}), geometry: { location: { lat: 91, lng: 0 } } }],
  ])
    assert.deepEqual(readGeocoderResults(broken), []);
});

test("an address found at the house in the stated city and country is exact", () => {
  assert.deepEqual(judgeMapPoint(business(), geocoded({}, { types: ["locality"] })), {
    exact: true,
    point: { latitude: 44.5384, longitude: 18.6671 },
    found: "Primjer ulica 12, Tuzla 75000, Bosna i Hercegovina",
    precision: "rooftop",
  });
  assert.equal(reason(business(), { types: ["premise"] }), "exact rooftop");
  assert.equal(reason(business(), { types: ["subpremise"] }), "exact rooftop");
  assert.equal(reason(business(), { types: ["establishment", "premise"] }), "exact rooftop");
});

test("an address estimated along the street is exact and named as interpolated", () => {
  assert.equal(reason(business(), { locationType: "RANGE_INTERPOLATED" }), "exact interpolated");
});

test("a street without the house, a place or anything coarser is not an address", () => {
  assert.equal(
    reason(business(), { types: ["route"], locationType: "GEOMETRIC_CENTER" }),
    "street-only",
  );
  for (const types of [
    ["locality", "political"],
    ["sublocality", "political"],
    ["administrative_area_level_1", "political"],
    ["country", "political"],
    ["postal_code"],
    ["establishment", "point_of_interest"],
    [],
  ])
    assert.equal(
      reason(business(), { types, locationType: "APPROXIMATE" }),
      "city-only",
      types.join(),
    );
  // Only the first result decides.
  assert.equal(reason(business(), { types: ["route"] }, {}), "street-only");
  assert.deepEqual(judgeMapPoint(business(), []), { exact: false, reason: "not-found" });
});

test("an address placed only roughly, or matched only in part, is not exact", () => {
  assert.equal(reason(business(), { locationType: "GEOMETRIC_CENTER" }), "imprecise");
  assert.equal(reason(business(), { locationType: "APPROXIMATE" }), "imprecise");
  assert.equal(reason(business(), { locationType: "" }), "imprecise");
  assert.equal(reason(business(), { partial: true }), "partial");
  assert.equal(
    reason(business(), { partial: true, locationType: "RANGE_INTERPOLATED" }),
    "partial",
  );
});

test("the wrong city or country is not exact", () => {
  assert.equal(reason(business(), { parts: inCity("Zenica") }), "city-mismatch");
  assert.equal(
    reason(business(), { parts: [["Primjer ulica", "Primjer ulica", "route"]] }),
    "city-mismatch",
  );
  assert.equal(
    reason(business(), { parts: inCity("Tuzla", ["Hrvatska", "HR"]) }),
    "country-mismatch",
  );
  assert.equal(
    reason(business(), { parts: inCity("Tuzla").filter((part) => !part.includes("country")) }),
    "country-mismatch",
  );
  // A business that states no country is not held to one.
  assert.equal(
    reason(business({ countryCode: null }), { parts: inCity("Tuzla", ["Hrvatska", "HR"]) }),
    "exact rooftop",
  );
  assert.equal(reason(business({ countryCode: "ba" }), {}), "exact rooftop");
  // The municipality or another administrative area Google names counts as the city.
  const ilidza: Part[] = [
    ...inCity("Sarajevo"),
    ["Ilidža", "Ilidža", "administrative_area_level_3", "political"],
  ];
  assert.equal(reason(business({ city: "Ilidža" }), { parts: ilidza }), "exact rooftop");
  assert.equal(reason(business({ city: "Općina Ilidza" }), { parts: ilidza }), "exact rooftop");
});

test("an address without a house number, or without a street, is never exact", () => {
  for (const addressLine of [
    "Primjer ulica",
    "Primjer ulica bb",
    "Ulica 1. maja",
    "Primjer ulica, 75000 Tuzla",
  ])
    assert.equal(mapPointRefusal(business({ addressLine })), "no-number", addressLine);
  // Only a city, a region or a number: no street is named.
  for (const addressLine of ["Tuzla 12", "12", "Ulica br. 12", "TUZLA, 5"])
    assert.equal(mapPointRefusal(business({ addressLine })), "no-street", addressLine);
  assert.equal(mapPointRefusal(business({ addressLine: "Ulica 1. maja 15" })), null);
  assert.equal(mapPointRefusal(business({ addressLine: "Primjer ulica 12 a" })), null);
  assert.equal(mapPointRefusal(business({ city: null })), "no-city");
  assert.equal(mapPointRefusal(business({ city: " " })), "no-city");
  // The rule holds whatever the Geocoder answers.
  assert.equal(reason(business({ addressLine: "Primjer ulica bb" }), {}), "no-number");
  assert.equal(reason(business({ addressLine: "Tuzla" }), {}), "no-number");
  assert.equal(reason(business({ addressLine: "Tuzla 12" }), {}), "no-street");
});

test("case, diacritics and blanks do not decide the city", () => {
  assert.equal(plainPlace("  ČAČAK-Šiđ,  Žepče "), "cacak sidj zepce");
  assert.equal(plainPlace("Đurđevik"), "djurdjevik");
  assert.equal(reason(business({ city: "  bihac " }), { parts: inCity("Bihać") }), "exact rooftop");
  assert.equal(reason(business({ city: "ŽEPČE" }), { parts: inCity("Zepce") }), "exact rooftop");
  assert.equal(reason(business({ city: "Grad Tuzla" }), {}), "exact rooftop");
});

test("the question is the address line, the city and the country", () => {
  assert.deepEqual(mapPointQuery(business({ addressLine: " Primjer ulica 12 " })), {
    address: "Primjer ulica 12, Tuzla, Bosna i Hercegovina",
    region: "ba",
  });
  assert.deepEqual(mapPointQuery(business({ city: null, countryCode: null })), {
    address: "Primjer ulica 12",
  });
  assert.deepEqual(mapPointQuery(business({ countryCode: "bosna" })), {
    address: "Primjer ulica 12, Tuzla",
  });
});

test("addresses are looked up one after another with a pause, and never when they cannot be exact", async () => {
  const list = [
    business({ id: "a", addressLine: "Primjer ulica 12" }),
    business({ id: "b", addressLine: "Primjer ulica bb" }),
    business({ id: "c", addressLine: "Druga ulica 4" }),
    business({ id: "d", addressLine: "Primjer ulica 12", city: "Zenica" }),
  ];
  const events: string[] = [];
  let running = 0;
  const verdicts = await lookUpMapPoints({
    businesses: list,
    signal: new AbortController().signal,
    wait: async (ms) => {
      assert.equal(running, 0);
      events.push(`wait ${ms}`);
    },
    search: async (query) => {
      assert.equal(++running, 1, "never two questions at once");
      events.push(`ask ${query.address} [${query.region}]`);
      await new Promise((resolve) => setImmediate(resolve));
      running--;
      if (query.address.startsWith("Druga")) throw new Error("fixture: no answer");
      return geocoded({});
    },
    onVerdict: (id, verdict, done) =>
      events.push(`${id} ${verdict.exact ? "exact" : verdict.reason} ${done}`),
  });
  assert.deepEqual(events, [
    "ask Primjer ulica 12, Tuzla, Bosna i Hercegovina [ba]",
    "a exact 1",
    "b no-number 2",
    "wait 300",
    "ask Druga ulica 4, Tuzla, Bosna i Hercegovina [ba]",
    "c unavailable 3",
    "wait 300",
    "ask Primjer ulica 12, Zenica, Bosna i Hercegovina [ba]",
    "d city-mismatch 4",
  ]);
  assert.deepEqual([...verdicts.keys()], ["a", "b", "c", "d"]);
});

test("after three questions in a row without an answer the rest is not asked; stopping rejects", async () => {
  let asked = 0;
  const list = ["a", "b", "c", "d", "e"].map((id) => business({ id }));
  const verdicts = await lookUpMapPoints({
    businesses: list,
    signal: new AbortController().signal,
    wait: async () => {},
    search: async () => {
      asked++;
      throw new Error("fixture: service down");
    },
  });
  assert.equal(asked, 3);
  assert.deepEqual([...verdicts.values()], Array(5).fill({ exact: false, reason: "unavailable" }));

  const controller = new AbortController();
  const seen: string[] = [];
  await assert.rejects(
    lookUpMapPoints({
      businesses: list,
      signal: controller.signal,
      wait: async () => {},
      search: async () => {
        controller.abort(new Error("fixture: stopped"));
        return [];
      },
      onVerdict: (id) => seen.push(id),
    }),
    /fixture: stopped/,
  );
  assert.deepEqual(seen, []);
});
