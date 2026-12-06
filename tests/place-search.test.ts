import assert from "node:assert/strict";
import test from "node:test";
import type { BusinessLocationResult } from "../src/lib/business-location";
import {
  areaToShow,
  createPlaceSearch,
  type GooglePlaceApi,
  type GooglePlaceFields,
  type GoogleSuggestRequest,
  nextActiveOption,
  placeAddress,
  placeChoice,
  placeFields,
} from "../src/lib/place-search";

// Every place here is made up. Google and Photon are never asked: both are handed in.
const restaurant: GooglePlaceFields = {
  location: { lat: 44.5391, lng: 18.6712 },
  formattedAddress: "Primjer ulica 12, Tuzla 75000, Bosna i Hercegovina",
  displayName: "Restoran Primjer QA",
  addressComponents: [
    { longText: "12", shortText: "12", types: ["street_number"] },
    { longText: "Primjer ulica", shortText: "Primjer ul.", types: ["route"] },
    { longText: "Tuzla", shortText: "Tuzla", types: ["locality", "political"] },
    { longText: "Bosna i Hercegovina", shortText: "BA", types: ["country", "political"] },
  ],
  viewport: { south: 44.538, west: 18.67, north: 44.54, east: 18.672 },
};
const country: GooglePlaceFields = {
  location: { lat: 43.9, lng: 17.7 },
  formattedAddress: "Bosna i Hercegovina",
  displayName: "Bosna i Hercegovina",
  addressComponents: [
    { longText: "Bosna i Hercegovina", shortText: "BA", types: ["country", "political"] },
  ],
  viewport: { south: 42.5, west: 15.7, north: 45.3, east: 19.6 },
};
const photonResult: BusinessLocationResult = {
  id: "osm:N:1",
  label: "Primjer ulica 3, Tuzla",
  addressLine: "Primjer ulica 3",
  city: "Tuzla",
  countryCode: "BA",
  point: { latitude: 44.53, longitude: 18.66 },
};

function setup(options: { google?: "ok" | "missing" | "denied"; photonFails?: boolean } = {}) {
  const log: string[] = [];
  const requests: GoogleSuggestRequest[] = [];
  const fetched: (readonly string[])[] = [];
  let sessions = 0;
  let loads = 0;
  const waits: (() => void)[] = [];
  const api: GooglePlaceApi = {
    newSession: () => `session-${++sessions}`,
    async suggestions(request) {
      log.push(`google ${request.input}`);
      requests.push(request);
      if (options.google === "denied")
        throw Object.assign(new Error("denied"), { code: "REQUEST_DENIED" });
      return [
        {
          placeId: "place-restaurant",
          main: "Restoran Primjer QA",
          secondary: "Primjer ulica, Tuzla, Bosna i Hercegovina",
          async fetchFields(fields) {
            fetched.push(fields);
            return restaurant;
          },
        },
        {
          placeId: "place-country",
          main: "Bosna i Hercegovina",
          secondary: "",
          async fetchFields(fields) {
            fetched.push(fields);
            return country;
          },
        },
      ];
    },
    async geocode(request) {
      log.push(`geocode ${JSON.stringify(request)}`);
      if (options.google === "denied")
        throw Object.assign(new Error("denied"), { code: "REQUEST_DENIED" });
      return [
        {
          types: ["plus_code"],
          geometry: { location: { lat: 44.5, lng: 18.6 } },
          address_components: [],
        },
        {
          types: ["street_address"],
          geometry: { location: { lat: 44.5, lng: 18.6 }, location_type: "ROOFTOP" },
          address_components: [
            { long_name: "7", short_name: "7", types: ["street_number"] },
            { long_name: "Druga ulica", short_name: "Druga ul.", types: ["route"] },
            { long_name: "Tuzla", short_name: "Tuzla", types: ["locality"] },
            { long_name: "Bosna i Hercegovina", short_name: "BA", types: ["country"] },
          ],
        },
      ];
    },
  };
  const search = createPlaceSearch({
    google: async () => {
      loads++;
      if (options.google === "missing") throw new Error("Google Maps is off");
      return api;
    },
    photon: {
      async search(query) {
        log.push(`photon ${query}`);
        if (options.photonFails) throw new Error("fixture: photon down");
        return [photonResult];
      },
      async reverse(point) {
        log.push(`photon reverse ${point.latitude},${point.longitude}`);
        return { addressLine: "Photon ulica 1", city: "Tuzla", countryCode: "BA" };
      },
    },
    wait: (ms) =>
      new Promise<void>((resolve) => {
        log.push(`wait ${ms}`);
        waits.push(resolve);
      }),
  });
  /** Lets the pause of every keystroke so far run out. */
  const elapse = () => {
    for (const done of waits.splice(0)) done();
  };
  return { search, log, requests, fetched, elapse, loads: () => loads, sessions: () => sessions };
}

test("typing asks once after the pause, for the last text only", async () => {
  const { search, log, elapse } = setup();
  const first = search.suggest("Re");
  const second = search.suggest("Rest");
  const third = search.suggest(" Restoran ");
  elapse();
  assert.equal(await first, null);
  assert.equal(await second, null);
  assert.deepEqual(await third, [
    {
      id: "google:place-restaurant",
      main: "Restoran Primjer QA",
      secondary: "Primjer ulica, Tuzla, Bosna i Hercegovina",
    },
    { id: "google:place-country", main: "Bosna i Hercegovina", secondary: "" },
  ]);
  assert.deepEqual(log, ["wait 250", "wait 250", "wait 250", "google Restoran"]);
});

test("fewer than two characters ask nobody; Enter does not wait", async () => {
  const { search, log, loads } = setup();
  assert.deepEqual(await search.suggest(" R ", {}, true), []);
  assert.deepEqual(log, []);
  assert.equal(loads(), 0);
  assert.equal((await search.suggest("Re", {}, true))?.length, 2);
  assert.deepEqual(log, ["google Re"]);
});

test("one session token runs from the first suggestion to the choice; the next search opens a new one", async () => {
  const { search, requests, fetched, sessions } = setup();
  await search.suggest("Res", {}, true);
  await search.suggest("Resto", {}, true);
  assert.deepEqual(
    requests.map((request) => request.sessionToken),
    ["session-1", "session-1"],
  );
  const chosen = await search.choose("google:place-restaurant");
  // Only the fields the picker needs are fetched.
  assert.deepEqual(fetched, [placeFields]);
  assert.deepEqual(
    [...placeFields],
    ["location", "formattedAddress", "addressComponents", "displayName", "viewport"],
  );
  assert.deepEqual(chosen, {
    point: { latitude: 44.5391, longitude: 18.6712 },
    label: "Restoran Primjer QA, Primjer ulica 12, Tuzla 75000, Bosna i Hercegovina",
    addressLine: "Primjer ulica 12",
    city: "Tuzla",
    countryCode: "BA",
    viewport: { south: 44.538, west: 18.67, north: 44.54, east: 18.672 },
  });
  await search.suggest("Bosna", {}, true);
  assert.equal(requests.at(-1)?.sessionToken, "session-2");
  assert.equal(sessions(), 2);
  // Clearing the field ends a session too.
  await search.suggest("", {}, true);
  await search.suggest("Bos", {}, true);
  assert.equal(requests.at(-1)?.sessionToken, "session-3");
  await assert.rejects(search.choose("google:unknown"), /unknown_suggestion/);
});

test("a search leans to the map's view and the business's country, without being held to them", async () => {
  const { search, requests } = setup();
  const bias = { south: 44, west: 18, north: 45, east: 19 };
  await search.suggest("Restoran", { bias, country: "BA" }, true);
  assert.deepEqual(requests[0], {
    input: "Restoran",
    sessionToken: "session-1",
    locationBias: bias,
    region: "ba",
  });
  await search.suggest("Restoran", { bias: null, country: "Bosna" }, true);
  assert.deepEqual(Object.keys(requests[1] ?? {}), ["input", "sessionToken"]);
});

test("a country is found and chosen like any place, with its area and no street", async () => {
  const { search } = setup();
  await search.suggest("Bosna", {}, true);
  const chosen = await search.choose("google:place-country");
  assert.deepEqual(chosen, {
    point: { latitude: 43.9, longitude: 17.7 },
    label: "Bosna i Hercegovina",
    addressLine: null,
    city: null,
    countryCode: "BA",
    viewport: country.viewport,
  });
  assert.deepEqual(areaToShow(chosen.viewport), country.viewport);
  // A house is small: the usual close-up of its point serves better.
  assert.equal(areaToShow(restaurant.viewport), null);
  assert.equal(areaToShow(null), null);
});

test("when Google cannot be loaded the older address search answers, and Google is not tried again", async () => {
  const { search, log, loads } = setup({ google: "missing" });
  assert.deepEqual(await search.suggest("Primjer ulica", {}, true), [
    { id: "photon:osm:N:1", main: "Primjer ulica 3, Tuzla", secondary: "" },
  ]);
  assert.equal(search.source, "photon");
  assert.deepEqual(await search.choose("photon:osm:N:1"), {
    point: { latitude: 44.53, longitude: 18.66 },
    label: "Primjer ulica 3, Tuzla",
    addressLine: "Primjer ulica 3",
    city: "Tuzla",
    countryCode: "BA",
    viewport: null,
  });
  await search.suggest("Druga", {}, true);
  // The older search needs three characters; two find nothing and ask nobody.
  assert.deepEqual(await search.suggest("Dr", {}, true), []);
  assert.equal(loads(), 1);
  assert.deepEqual(log, ["photon Primjer ulica", "photon Druga"]);
});

test("a denial from Google falls back the same way, for suggestions and for the address at a point", async () => {
  const denied = setup({ google: "denied" });
  assert.equal(denied.search.source, "google");
  assert.equal((await denied.search.suggest("Primjer", {}, true))?.[0]?.id, "photon:osm:N:1");
  assert.equal(denied.search.source, "photon");
  assert.deepEqual(denied.log, ["google Primjer", "photon Primjer"]);

  const reverse = setup({ google: "denied" });
  const signal = new AbortController().signal;
  assert.deepEqual(await reverse.search.reverse({ latitude: 44.5, longitude: 18.6 }, signal), {
    addressLine: "Photon ulica 1",
    city: "Tuzla",
    countryCode: "BA",
  });
  assert.equal(reverse.search.source, "photon");

  // Only when the older search fails too is there nothing to show.
  const both = setup({ google: "denied", photonFails: true });
  await assert.rejects(both.search.suggest("Primjer", {}, true), /photon down/);
});

test("the address at a moved marker comes from Google's Geocoder, skipping a bare plus code", async () => {
  const { search, log } = setup();
  const signal = new AbortController().signal;
  assert.deepEqual(await search.reverse({ latitude: 44.5, longitude: 18.6 }, signal), {
    addressLine: "Druga ulica 7",
    city: "Tuzla",
    countryCode: "BA",
  });
  assert.deepEqual(log, ['geocode {"location":{"lat":44.5,"lng":18.6}}']);
});

test("a choice or a cancel drops suggestions still on their way", async () => {
  const { search, elapse } = setup();
  await search.suggest("Restoran", {}, true);
  const late = search.suggest("Restoran P");
  await search.choose("google:place-restaurant");
  elapse();
  assert.equal(await late, null);
  const dropped = search.suggest("Restoran Pr");
  search.cancel();
  elapse();
  assert.equal(await dropped, null);
});

test("a place's parts become the editor's address fields; a place without a position is refused", () => {
  assert.deepEqual(placeAddress(restaurant.addressComponents), {
    addressLine: "Primjer ulica 12",
    city: "Tuzla",
    countryCode: "BA",
  });
  assert.deepEqual(
    placeAddress([
      { longText: "Primjer ulica", shortText: "Primjer ul.", types: ["route"] },
      { longText: "Gradić", shortText: "Gradić", types: ["postal_town"] },
      { longText: "Zemlja", shortText: "Zemlja", types: ["country"] },
    ]),
    { addressLine: "Primjer ulica", city: "Gradić", countryCode: null },
  );
  // A house number without a street is no address line.
  assert.equal(
    placeAddress([{ longText: "12", shortText: "12", types: ["street_number"] }]).addressLine,
    null,
  );
  const suggestion = { id: "google:x", main: "Restoran Primjer QA", secondary: "Tuzla" };
  assert.equal(placeChoice({ ...restaurant, location: null }, suggestion), null);
  assert.equal(placeChoice({ ...restaurant, location: { lat: 95, lng: 0 } }, suggestion), null);
  // Without the fetched texts the suggestion's own words are the label.
  assert.equal(
    placeChoice({ ...restaurant, displayName: null, formattedAddress: null }, suggestion)?.label,
    "Restoran Primjer QA, Tuzla",
  );
});

test("the address line is Google's formatted address up to the city, not the parts it names", () => {
  // The values Google gave for a real kind of address: the street arrives unnamed, "br" is the
  // route. Building "route number" would write "br 1".
  const components = [
    { longText: "Nesiba Malkića do", shortText: "Nesiba Malkića do", types: [] },
    { longText: "1", shortText: "1", types: ["street_number"] },
    { longText: "br", shortText: "br", types: ["route"] },
    { longText: "Ši Selo", shortText: "Ši Selo", types: ["sublocality_level_1", "sublocality"] },
    { longText: "Tuzla", shortText: "Tuzla", types: ["locality", "political"] },
  ];
  const formatted = "Nesiba Malkića do, br 1, Tuzla 75000";
  assert.deepEqual(placeAddress(components, formatted), {
    addressLine: "Nesiba Malkića do, br 1",
    city: "Tuzla",
    countryCode: null,
  });
  assert.equal(
    placeChoice(
      { ...restaurant, addressComponents: components, formattedAddress: formatted },
      { id: "google:x", main: "Restoran Primjer QA", secondary: "" },
    )?.addressLine,
    "Nesiba Malkića do, br 1",
  );
  // The Geocoder names the settlement "Tuzla Grad"; the form gets "Tuzla".
  const geocoded = components.map((part) =>
    part.longText === "Tuzla" ? { ...part, longText: "Tuzla Grad", shortText: "Tuzla Grad" } : part,
  );
  assert.deepEqual(placeAddress(geocoded, formatted), {
    addressLine: "Nesiba Malkića do, br 1",
    city: "Tuzla",
    countryCode: null,
  });
  // A town whose name ends in "Grad" keeps it.
  assert.deepEqual(
    placeAddress(
      [
        { longText: "Primjer ulica", shortText: "Primjer ul.", types: ["route"] },
        { longText: "3", shortText: "3", types: ["street_number"] },
        { longText: "Novi Grad", shortText: "Novi Grad", types: ["locality"] },
      ],
      "Primjer ulica 3, Novi Grad 79220",
    ),
    { addressLine: "Primjer ulica 3", city: "Novi Grad", countryCode: null },
  );
  // Cut at the postal code when the city is not in the address; a street that merely begins
  // like the city ("Tuzlanska") is no city.
  assert.equal(
    placeAddress(
      [
        { longText: "Tuzla", shortText: "Tuzla", types: ["locality"] },
        { longText: "75000", shortText: "75000", types: ["postal_code"] },
      ],
      "Tuzlanska 5, 75000",
    ).addressLine,
    "Tuzlanska 5",
  );
  // A city or a country has nothing before its own name.
  assert.equal(
    placeAddress(restaurant.addressComponents.slice(2), "Tuzla, Bosna i Hercegovina").addressLine,
    null,
  );
  assert.equal(placeAddress(country.addressComponents, "Bosna i Hercegovina").addressLine, null);
  // Without a formatted address, or one that cannot be read, the parts decide.
  assert.equal(placeAddress(restaurant.addressComponents).addressLine, "Primjer ulica 12");
  assert.equal(
    placeAddress(restaurant.addressComponents, "Negdje drugo").addressLine,
    "Primjer ulica 12",
  );
});

test("the address at a moved marker follows the same rule", async () => {
  const search = createPlaceSearch({
    google: async () => ({
      newSession: () => ({}),
      suggestions: async () => [],
      geocode: async () => [
        {
          types: ["street_address"],
          formatted_address: "Nesiba Malkića do, br 1, Tuzla 75000",
          geometry: { location: { lat: 44.53, lng: 18.69 }, location_type: "ROOFTOP" },
          address_components: [
            { long_name: "1", short_name: "1", types: ["street_number"] },
            { long_name: "br", short_name: "br", types: ["route"] },
            { long_name: "Tuzla Grad", short_name: "Tuzla Grad", types: ["locality", "political"] },
            { long_name: "Bosna i Hercegovina", short_name: "BA", types: ["country", "political"] },
          ],
        },
      ],
    }),
    photon: { search: async () => [], reverse: async () => null },
  });
  assert.deepEqual(
    await search.reverse({ latitude: 44.53, longitude: 18.69 }, new AbortController().signal),
    { addressLine: "Nesiba Malkića do, br 1", city: "Tuzla", countryCode: "BA" },
  );
});

test("the arrow keys walk the list and wrap around", () => {
  assert.equal(nextActiveOption(-1, 3, "ArrowDown"), 0);
  assert.equal(nextActiveOption(0, 3, "ArrowDown"), 1);
  assert.equal(nextActiveOption(2, 3, "ArrowDown"), 0);
  assert.equal(nextActiveOption(-1, 3, "ArrowUp"), 2);
  assert.equal(nextActiveOption(0, 3, "ArrowUp"), 2);
  assert.equal(nextActiveOption(2, 3, "ArrowUp"), 1);
  assert.equal(nextActiveOption(1, 3, "Home"), 0);
  assert.equal(nextActiveOption(1, 3, "End"), 2);
  assert.equal(nextActiveOption(1, 3, "a"), 1);
  assert.equal(nextActiveOption(1, 0, "ArrowDown"), -1);
});
