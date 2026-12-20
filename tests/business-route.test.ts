import assert from "node:assert/strict";
import test from "node:test";
import {
  type BusinessRouteOptions,
  clearRouteCache,
  createBusinessRouteHandler,
} from "../src/server/business-route";
import { DirectoryAccessError } from "../src/server/directory";

const business = "11111111-1111-4111-8111-111111111111";
const googleAnswer = {
  routes: [
    {
      distanceMeters: 1840,
      duration: "425s",
      polyline: {
        geoJsonLinestring: {
          type: "LineString",
          coordinates: [
            [18.4131, 43.8563],
            [18.4152, 43.8571],
            [18.4189, 43.8598],
          ],
        },
      },
      legs: [
        {
          steps: [
            {
              distanceMeters: 300,
              navigationInstruction: { maneuver: "DEPART", instructions: "Krenite na istok" },
            },
            {
              distanceMeters: 1540,
              navigationInstruction: {
                maneuver: "TURN_LEFT",
                instructions: "Skrenite lijevo\nna Ferhadiju",
              },
            },
            { distanceMeters: 0 },
          ],
        },
      ],
    },
  ],
};

function setup(overrides: Partial<BusinessRouteOptions> = {}) {
  clearRouteCache();
  const calls: { url: string; init: RequestInit }[] = [];
  let limited = 0;
  const handler = createBusinessRouteHandler({
    key: () => "AIzaFixtureFixtureFixtureFixtureFixture0",
    baseURL: () => "https://fixture.invalid",
    place: async () => ({ latitude: 43.8598, longitude: 18.4189 }),
    limit: async () => {
      limited++;
      return { allowed: true };
    },
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Response.json(googleAnswer);
    }) as typeof fetch,
    now: () => Date.parse("2026-12-20T10:00:00Z"),
    ...overrides,
  });
  const get = (query: string, id = business) =>
    handler(
      new Request(`https://fixture.invalid/api/directory/businesses/${id}/route?${query}`),
      id,
    );
  return { get, calls, limits: () => limited };
}

test("a route carries the line, the turns, the minutes and the arrival", async () => {
  const { get, calls } = setup();
  const response = await get("from=43.85631234,18.41312345&mode=walking&lang=bs");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    route: {
      mode: "walking",
      metres: 1840,
      seconds: 425,
      points: [
        { latitude: 43.8563, longitude: 18.4131 },
        { latitude: 43.8571, longitude: 18.4152 },
        { latitude: 43.8598, longitude: 18.4189 },
      ],
      steps: [
        { instruction: "Krenite na istok", maneuver: "DEPART", metres: 300 },
        { instruction: "Skrenite lijevo. na Ferhadiju", maneuver: "TURN_LEFT", metres: 1540 },
      ],
      minutes: 7,
      arrivesAt: "2026-12-20T10:07:05.000Z",
    },
  });
  const [call] = calls;
  assert.equal(call?.url, "https://routes.googleapis.com/directions/v2:computeRoutes");
  const headers = call?.init.headers as Record<string, string>;
  assert.equal(headers["X-Goog-Api-Key"], "AIzaFixtureFixtureFixtureFixtureFixture0");
  assert.equal(headers.Referer, "https://fixture.invalid/");
  const body = JSON.parse(String(call?.init.body));
  assert.equal(body.travelMode, "WALK");
  assert.equal(body.languageCode, "bs");
  // The start goes to Google rounded to about ten metres.
  assert.deepEqual(body.origin.location.latLng, { latitude: 43.8563, longitude: 18.4131 });
});

test("the same ask within minutes is answered from the cache without counting", async () => {
  const { get, calls, limits } = setup();
  await get("from=43.8563,18.4131");
  const again = await get("from=43.85631,18.41309");
  assert.equal(again.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(limits(), 1);
  const body = JSON.parse(String(calls[0]?.init.body));
  assert.equal(body.travelMode, "DRIVE");
});

test("without a key, or when Google fails, the app is told to fall back", async () => {
  assert.deepEqual(await (await setup({ key: () => null }).get("from=43.8,18.4")).json(), {
    code: "ROUTE_UNAVAILABLE",
  });
  const refused = setup({
    fetch: (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch,
  });
  const response = await refused.get("from=43.8,18.4");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "ROUTE_UNAVAILABLE" });
  const empty = setup({ fetch: (async () => Response.json({})) as unknown as typeof fetch });
  assert.deepEqual(await (await empty.get("from=43.8,18.4")).json(), { code: "NO_ROUTE" });
});

test("bad input, a full window and a missing business are refused before Google", async () => {
  const { get, calls } = setup();
  for (const query of [
    "",
    "from=43.8",
    "from=91,18",
    "from=43.8,18.4&mode=flying",
    "from=43.8,18.4&lang=fr",
    "from=43.8,18.4&extra=1",
  ])
    assert.equal((await get(query)).status, 400, query);
  const full = setup({ limit: async () => ({ allowed: false, retryAfter: 120 }) });
  const limited = await full.get("from=43.8,18.4");
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { code: "TOO_MANY_ROUTES", retryAfterSeconds: 120 });
  const gone = setup({
    place: async () => {
      throw new DirectoryAccessError(404, "BUSINESS_NOT_FOUND");
    },
  });
  assert.equal((await gone.get("from=43.8,18.4")).status, 404);
  const nowhere = setup({ place: async () => ({ latitude: null, longitude: null }) });
  assert.deepEqual(await (await nowhere.get("from=43.8,18.4")).json(), {
    code: "BUSINESS_HAS_NO_LOCATION",
  });
  assert.equal(calls.length, 0);
});
