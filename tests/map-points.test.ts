import assert from "node:assert/strict";
import test from "node:test";
import { type BusinessLocationResult, parsePhotonResults } from "../src/lib/business-location";
import {
  judgeMapPoint,
  lookUpMapPoints,
  type MapPointBusiness,
  mapPointQuery,
  mapPointRefusal,
  plainPlace,
} from "../src/lib/map-points";

// Every address, street and business here is made up.
function photon(...features: { at: [number, number]; properties: Record<string, unknown> }[]) {
  return parsePhotonResults({
    type: "FeatureCollection",
    features: features.map(({ at, properties }) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: at },
      properties,
    })),
  });
}
const house = (change: Record<string, unknown> = {}) => ({
  at: [18.6671, 44.5384] as [number, number],
  properties: {
    osm_type: "N",
    osm_id: 9001,
    osm_key: "building",
    osm_value: "yes",
    type: "house",
    street: "Primjer ulica",
    housenumber: "12",
    city: "Tuzla",
    countrycode: "BA",
    country: "Bosna i Hercegovina",
    ...change,
  },
});
const street = (change: Record<string, unknown> = {}) => ({
  at: [18.67, 44.54] as [number, number],
  properties: {
    osm_type: "W",
    osm_id: 9002,
    osm_key: "highway",
    osm_value: "residential",
    type: "street",
    name: "Primjer ulica",
    city: "Tuzla",
    countrycode: "BA",
    ...change,
  },
});
const place = (change: Record<string, unknown> = {}) => ({
  at: [18.66, 44.53] as [number, number],
  properties: {
    osm_type: "R",
    osm_id: 9003,
    osm_key: "place",
    osm_value: "city",
    type: "city",
    name: "Tuzla",
    countrycode: "BA",
    ...change,
  },
});
const business = (change: Partial<MapPointBusiness> = {}): MapPointBusiness => ({
  id: "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
  title: "Stolarija Primjer QA",
  addressLine: "Primjer ulica 12",
  city: "Tuzla",
  countryCode: "BA",
  version: 2,
  ...change,
});

test("the parser names how fine a result is and never reads an unknown kind as an address", () => {
  const [atHouse, onStreet, settlement, shop, unknown, old] = photon(
    house({ district: "Slatina", county: "Tuzlanski kanton" }),
    street(),
    place(),
    // A place of business with a street but no house number is no address.
    house({ osm_id: 9004, housenumber: undefined, name: "Radnja Primjer" }),
    house({ osm_id: 9005, type: "locality" }),
    // An older answer without "type" is read from its own fields.
    house({ osm_id: 9006, type: undefined }),
  ) as [
    BusinessLocationResult,
    BusinessLocationResult,
    BusinessLocationResult,
    BusinessLocationResult,
    BusinessLocationResult,
    BusinessLocationResult,
  ];
  assert.equal(atHouse.level, "house");
  assert.equal(atHouse.street, "Primjer ulica");
  assert.deepEqual(atHouse.places, ["Tuzla", "Slatina", "Tuzlanski kanton"]);
  assert.equal(onStreet.level, "street");
  assert.equal(onStreet.street, "Primjer ulica");
  assert.equal(settlement.level, "other");
  assert.equal(settlement.street, null);
  assert.deepEqual(settlement.places, ["Tuzla"]);
  assert.equal(shop.level, "other");
  assert.equal(unknown.level, "other");
  assert.equal(old.level, "house");
});

test("a street and a house number in the stated city and country is an exact address", () => {
  assert.deepEqual(judgeMapPoint(business(), photon(house(), place())), {
    exact: true,
    point: { latitude: 44.5384, longitude: 18.6671 },
    found: "Primjer ulica 12, Tuzla, Bosna i Hercegovina",
  });
  // The street itself, without the house, still counts: the brief's "street or house".
  assert.equal(judgeMapPoint(business(), photon(street())).exact, true);
  // "Ul." and "ulica" name nothing; the stated street may be written shorter or longer.
  assert.equal(
    judgeMapPoint(business({ addressLine: "Ul. Primjer br. 12" }), photon(house())).exact,
    true,
  );
  assert.equal(
    judgeMapPoint(business({ addressLine: "TC Primjer, Primjer ulica 12a" }), photon(house()))
      .exact,
    true,
  );
});

test("only the first result decides", () => {
  assert.deepEqual(judgeMapPoint(business(), photon(place(), house())), {
    exact: false,
    reason: "city-only",
    found: "Tuzla",
  });
});

test("an address without a house number, or without a street, is never looked up", () => {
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
  // The rule holds whatever the search answers.
  assert.deepEqual(judgeMapPoint(business({ addressLine: "Primjer ulica bb" }), photon(house())), {
    exact: false,
    reason: "no-number",
  });
  assert.deepEqual(judgeMapPoint(business({ addressLine: "Tuzla" }), photon(place())), {
    exact: false,
    reason: "no-number",
  });
});

test("a city, district, region or country is no address", () => {
  for (const found of [
    place(),
    place({ type: "district", osm_value: "suburb", name: "Slatina", city: "Tuzla" }),
    place({ type: "state", osm_value: "state", name: "Tuzlanski kanton" }),
    place({ type: "country", osm_value: "country", name: "Bosna i Hercegovina" }),
  ]) {
    const verdict = judgeMapPoint(business(), photon(found));
    assert.equal(verdict.exact, false);
    assert.equal(!verdict.exact && verdict.reason, "city-only");
  }
  assert.deepEqual(judgeMapPoint(business(), []), { exact: false, reason: "not-found" });
});

test("the wrong city, street or country is not exact", () => {
  const reason = (stated: MapPointBusiness, found: ReturnType<typeof house>) => {
    const verdict = judgeMapPoint(stated, photon(found));
    return verdict.exact ? "exact" : verdict.reason;
  };
  assert.equal(reason(business(), house({ city: "Zenica" })), "city-mismatch");
  assert.equal(reason(business(), house({ city: undefined })), "city-mismatch");
  assert.equal(reason(business(), house({ street: "Druga ulica" })), "street-mismatch");
  assert.equal(reason(business(), house({ countrycode: "HR" })), "country-mismatch");
  assert.equal(reason(business(), house({ countrycode: undefined })), "country-mismatch");
  // A business that states no country is not held to one.
  assert.equal(reason(business({ countryCode: null }), house({ countrycode: "HR" })), "exact");
  assert.equal(reason(business({ countryCode: "ba" }), house()), "exact");
  // The municipality or district the provider names counts as the city.
  assert.equal(
    reason(business({ city: "Ilidža" }), house({ city: "Sarajevo", district: "Ilidža" })),
    "exact",
  );
  assert.equal(
    reason(business({ city: "Općina Ilidža" }), house({ city: "Sarajevo", county: "Ilidza" })),
    "exact",
  );
});

test("case, diacritics and blanks do not decide a match", () => {
  assert.equal(plainPlace("  ČAČAK-Šiđ,  Žepče "), "cacak sidj zepce");
  assert.equal(plainPlace("Đurđevik"), "djurdjevik");
  const verdict = judgeMapPoint(
    business({ addressLine: " ŠEĆERANSKA  čaršija 7 ", city: "  bihac " }),
    photon(house({ street: "Šećeranska Čaršija", housenumber: "7", city: "Bihać" })),
  );
  assert.equal(verdict.exact, true);
  assert.equal(
    judgeMapPoint(
      business({ addressLine: "Djure Djakovica 3", city: "Zepce" }),
      photon(house({ street: "Đure Đakovića", housenumber: "3", city: "Žepče" })),
    ).exact,
    true,
  );
});

test("the question is the stated address and city, within what the search accepts", () => {
  assert.equal(
    mapPointQuery(business({ addressLine: " Primjer ulica 12 " })),
    "Primjer ulica 12, Tuzla",
  );
  assert.equal(mapPointQuery(business({ city: null })), "Primjer ulica 12");
  assert.equal(mapPointQuery(business({ addressLine: `${"a".repeat(170)} 1` })), null);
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
    pauseMs: 700,
    wait: async (ms) => {
      assert.equal(running, 0);
      events.push(`wait ${ms}`);
    },
    search: async (query) => {
      assert.equal(++running, 1, "never two questions at once");
      events.push(`ask ${query}`);
      await new Promise((resolve) => setImmediate(resolve));
      running--;
      if (query.startsWith("Druga")) throw new Error("fixture: no answer");
      return photon(house());
    },
    onVerdict: (id, verdict, done) =>
      events.push(`${id} ${verdict.exact ? "exact" : verdict.reason} ${done}`),
  });
  assert.deepEqual(events, [
    "ask Primjer ulica 12, Tuzla",
    "a exact 1",
    "b no-number 2",
    "wait 700",
    "ask Druga ulica 4, Tuzla",
    "c unavailable 3",
    "wait 700",
    "ask Primjer ulica 12, Zenica",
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
      search: async (_query, signal) => {
        controller.abort(new Error("fixture: stopped"));
        signal.throwIfAborted();
        return [];
      },
      onVerdict: (id) => seen.push(id),
    }),
    /fixture: stopped/,
  );
  assert.deepEqual(seen, []);
});
