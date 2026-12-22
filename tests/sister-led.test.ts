import assert from "node:assert/strict";
import test from "node:test";
import { previewBusinesses } from "../src/components/preview/data";
import { previewPublicBusiness } from "../src/components/preview/public-view";
import { directoryActorRequest, directoryRequest } from "../src/lib/directory-client";
import { DirectoryRequestError } from "../src/lib/directory-create-submission";
import { readNearbyBusinesses } from "../src/lib/home-nearby";
import type { DirectoryService } from "../src/server/directory";
import { DirectoryAccessError } from "../src/server/directory";
import { sisterLedInput } from "../src/server/directory/validation";
import { createDirectoryHttpHandler } from "../src/server/directory-http";
import { createPublicPersonBusinessesService } from "../src/server/public-person-businesses";

const baseURL = "https://sister-led-fixture.invalid";
const id = "11111111-1111-4111-8111-111111111111";

function handler() {
  const calls: { id: string; input: unknown; account: string | null }[] = [];
  const other: string[] = [];
  const service = new Proxy(
    {
      async setSisterLed(headers: Headers, businessId: string, input: unknown) {
        const value = sisterLedInput(input);
        calls.push({ id: businessId, input, account: headers.get("X-AhiBizz-Account-ID") });
        return { id: businessId, version: value.expectedVersion, sisterLed: value.sisterLed };
      },
    },
    {
      get(target, key: string) {
        if (key in target) return target[key as keyof typeof target];
        return async () => {
          other.push(key);
          return {};
        };
      },
    },
  ) as unknown as DirectoryService;
  return { calls, other, handle: createDirectoryHttpHandler({ service, baseURL }) };
}
function post(route: string, body: unknown, headers: Record<string, string> = {}, method = "POST") {
  return new Request(new URL(route, baseURL), {
    method,
    headers: { origin: baseURL, "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("the Vlasnica je sestra command has its own route, needs the app's origin and JSON, and returns the business", async () => {
  const f = handler();
  const route = `/api/directory/mine/${id}/sestra`;
  const saved = await f.handle(
    post(route, { expectedVersion: 4, sisterLed: true }, { "X-AhiBizz-Account-ID": "actor-A" }),
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get("cache-control"), "no-store");
  assert.deepEqual(await saved.json(), { business: { id, version: 4, sisterLed: true } });
  assert.deepEqual(f.calls, [
    { id, input: { expectedVersion: 4, sisterLed: true }, account: "actor-A" },
  ]);

  const refused: [Request, number, string][] = [
    [
      post(route, { expectedVersion: 4, sisterLed: true }, { origin: "https://other.invalid" }),
      403,
      "INVALID_ORIGIN",
    ],
    [
      post(route, { expectedVersion: 4, sisterLed: true }, { "content-type": "text/plain" }),
      415,
      "INVALID_CONTENT_TYPE",
    ],
    [
      post(`${route}?sisterLed=1`, { expectedVersion: 4, sisterLed: true }),
      400,
      "INVALID_DIRECTORY_INPUT",
    ],
    [post(route, "{", {}), 400, "INVALID_DIRECTORY_INPUT"],
    [post(route, { expectedVersion: 4, sisterLed: true }, {}, "PATCH"), 404, "NOT_FOUND"],
    [post(route, { expectedVersion: 4, sisterLed: true }, {}, "DELETE"), 404, "NOT_FOUND"],
    [
      post(`/api/directory/review/${id}/sestra`, { expectedVersion: 4, sisterLed: true }),
      404,
      "NOT_FOUND",
    ],
    [
      post(`/api/directory/businesses/${id}/sestra`, { expectedVersion: 4, sisterLed: true }),
      404,
      "NOT_FOUND",
    ],
    [post(`${route}/x`, { expectedVersion: 4, sisterLed: true }), 404, "NOT_FOUND"],
  ];
  for (const [request, status, code] of refused) {
    const response = await f.handle(request);
    assert.equal(response.status, status, `${request.method} ${request.url}`);
    assert.deepEqual(await response.json(), { code });
  }
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.other, []);
});

test("the command takes exactly a version and a boolean; nothing else can ride along", () => {
  assert.deepEqual(sisterLedInput({ expectedVersion: 1, sisterLed: false }), {
    expectedVersion: 1,
    sisterLed: false,
  });
  for (const input of [
    null,
    [],
    {},
    { expectedVersion: 1 },
    { sisterLed: true },
    { expectedVersion: 0, sisterLed: true },
    { expectedVersion: 1.5, sisterLed: true },
    { expectedVersion: "1", sisterLed: true },
    { expectedVersion: 1, sisterLed: "true" },
    { expectedVersion: 1, sisterLed: 1 },
    { expectedVersion: 1, sisterLed: null },
    { expectedVersion: 1, sisterLed: true, verified: true },
    { expectedVersion: 1, sisterLed: true, featured: true },
    { expectedVersion: 1, sisterLed: true, title: "Drugo ime" },
    { expectedVersion: 1, sisterLed: true, ownerId: "x" },
  ])
    assert.throws(
      () => sisterLedInput(input),
      (error) => error instanceof DirectoryAccessError && error.status === 400,
      JSON.stringify(input),
    );
});

test("the client sends the command only to a business of its own list, bound to the account", async () => {
  const original = globalThis.fetch;
  const seen: { url: string; account: string | null; method?: string }[] = [];
  try {
    globalThis.fetch = async (url, options) => {
      seen.push({
        url: String(url),
        account: new Headers(options?.headers).get("X-AhiBizz-Account-ID"),
        method: options?.method,
      });
      return Response.json({ business: { id, version: 2, sisterLed: true } });
    };
    const request = directoryActorRequest("actor-A", directoryRequest);
    const data = await request(`mine/${id}/sestra`, { method: "POST", body: "{}" });
    assert.equal(data.business?.sisterLed, true);
    assert.deepEqual(seen, [
      { url: `/api/directory/mine/${id}/sestra`, account: "actor-A", method: "POST" },
    ]);
    for (const path of [
      `review/${id}/sestra`,
      `admin/${id}/sestra`,
      `mine/${id}/sestra?x=1`,
      `mine/${id}/sestra/x`,
      `mine/${id}/sestre`,
    ])
      await assert.rejects(
        request(path, { method: "POST" }),
        (error) => error instanceof DirectoryRequestError && error.status === 400,
        path,
      );
    assert.equal(seen.length, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test("cards read from the public list and from a person's page carry the mark only when it is true", async () => {
  const row = {
    id,
    title: "Studio Lana",
    categoryId: "category",
    subcategoryId: null,
    description: null,
    contactEmail: null,
    contactPhone: null,
    websiteUrl: null,
    addressLine: null,
    city: "Sarajevo",
    countryCode: "BA",
    latitude: 0,
    longitude: 0,
    verified: false,
  };
  const page = (item: unknown) => ({ items: [item], page: 1, pageSize: 20, hasMore: false });
  for (const [sisterLed, shown] of [
    [true, true],
    [false, false],
    [undefined, false],
    ["true", false],
    [1, false],
  ] as const) {
    const card = readNearbyBusinesses(page({ ...row, sisterLed }), [])[0];
    assert.equal(card?.sisterLed === true, shown, String(sisterLed));
    assert.equal(card?.verified, false);
    assert.equal(card?.package, undefined);
    const person = await createPublicPersonBusinessesService({
      async query() {
        return {
          rows: [{ ...row, categoryName: null, subcategoryName: null, sisterLed }],
        };
      },
    }).list("person-one");
    assert.equal(person.items[0]?.sisterLed === true, shown, String(sisterLed));
    assert.equal(person.items[0]?.verified, false);
  }
});

test("the preview has one made-up marked business, so the card can be seen without a database", () => {
  const marked = previewBusinesses.filter((business) => business.sisterLed);
  assert.deepEqual(
    marked.map((business) => business.id),
    ["forma"],
  );
  for (const business of previewBusinesses) {
    const view = previewPublicBusiness(business);
    assert.equal(view.sisterLed === true, business.id === "forma");
    assert.equal(view.verified, false);
    assert.equal(view.package, undefined);
  }
});
