import assert from "node:assert/strict";
import test from "node:test";
import { previewBusinesses } from "../src/components/preview/data";
import { previewPublicBusiness } from "../src/components/preview/public-view";
import { directoryActorRequest, directoryRequest } from "../src/lib/directory-client";
import { DirectoryRequestError } from "../src/lib/directory-create-submission";
import { directorySearchSuffix } from "../src/lib/directory-navigation";
import { readNearbyBusinesses } from "../src/lib/home-nearby";
import { canonicalSavedSearch } from "../src/lib/saved-search";
import type { DirectoryService } from "../src/server/directory";
import { DirectoryAccessError } from "../src/server/directory";
import { pageInput, womenOnlyServiceInput } from "../src/server/directory/validation";
import { createDirectoryHttpHandler } from "../src/server/directory-http";
import { createPublicPersonBusinessesService } from "../src/server/public-person-businesses";

const baseURL = "https://women-only-fixture.invalid";
const id = "11111111-1111-4111-8111-111111111111";

function handler() {
  const calls: { id: string; input: unknown; account: string | null }[] = [];
  const lists: unknown[] = [];
  const other: string[] = [];
  const service = new Proxy(
    {
      async setWomenOnlyService(headers: Headers, businessId: string, input: unknown) {
        const value = womenOnlyServiceInput(input);
        calls.push({ id: businessId, input, account: headers.get("X-AhiBizz-Account-ID") });
        return {
          id: businessId,
          version: value.expectedVersion,
          womenOnlyService: value.womenOnlyService,
        };
      },
      async listPublic(input: unknown) {
        lists.push(input);
        return { items: [], page: 1, pageSize: 20, hasMore: false };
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
  return { calls, lists, other, handle: createDirectoryHttpHandler({ service, baseURL }) };
}
function post(route: string, body: unknown, headers: Record<string, string> = {}, method = "POST") {
  return new Request(new URL(route, baseURL), {
    method,
    headers: { origin: baseURL, "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("the Usluga samo za žene command has its own route, needs the app's origin and JSON", async () => {
  const f = handler();
  const route = `/api/directory/mine/${id}/zene`;
  const body = { expectedVersion: 4, womenOnlyService: true };
  const saved = await f.handle(post(route, body, { "X-AhiBizz-Account-ID": "actor-A" }));
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get("cache-control"), "no-store");
  assert.deepEqual(await saved.json(), { business: { id, version: 4, womenOnlyService: true } });
  assert.deepEqual(f.calls, [{ id, input: body, account: "actor-A" }]);

  const refused: [Request, number, string][] = [
    [post(route, body, { origin: "https://other.invalid" }), 403, "INVALID_ORIGIN"],
    [post(route, body, { "content-type": "text/plain" }), 415, "INVALID_CONTENT_TYPE"],
    [post(`${route}?womenOnlyService=1`, body), 400, "INVALID_DIRECTORY_INPUT"],
    [post(route, "{", {}), 400, "INVALID_DIRECTORY_INPUT"],
    [post(route, body, {}, "PATCH"), 404, "NOT_FOUND"],
    [post(route, body, {}, "DELETE"), 404, "NOT_FOUND"],
    [post(`/api/directory/review/${id}/zene`, body), 404, "NOT_FOUND"],
    [post(`/api/directory/businesses/${id}/zene`, body), 404, "NOT_FOUND"],
    [post(`${route}/x`, body), 404, "NOT_FOUND"],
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
  assert.deepEqual(womenOnlyServiceInput({ expectedVersion: 1, womenOnlyService: false }), {
    expectedVersion: 1,
    womenOnlyService: false,
  });
  for (const input of [
    null,
    [],
    {},
    { expectedVersion: 1 },
    { womenOnlyService: true },
    { expectedVersion: 0, womenOnlyService: true },
    { expectedVersion: "1", womenOnlyService: true },
    { expectedVersion: 1, womenOnlyService: "true" },
    { expectedVersion: 1, womenOnlyService: 1 },
    { expectedVersion: 1, womenOnlyService: null },
    { expectedVersion: 1, sisterLed: true },
    { expectedVersion: 1, womenOnlyService: true, sisterLed: true },
    { expectedVersion: 1, womenOnlyService: true, verified: true },
    { expectedVersion: 1, womenOnlyService: true, package: "business" },
  ])
    assert.throws(
      () => womenOnlyServiceInput(input),
      (error) => error instanceof DirectoryAccessError && error.status === 400,
      JSON.stringify(input),
    );
});

test("the public list filters by the statement only on the public read", async () => {
  assert.equal(pageInput({ womenOnlyService: true }, true).womenOnlyService, true);
  assert.equal(pageInput({}, true).womenOnlyService, false);
  for (const input of [{ womenOnlyService: "1" }, { womenOnlyService: 1 }])
    assert.throws(() => pageInput(input, true), DirectoryAccessError);
  assert.throws(() => pageInput({ womenOnlyService: true }), DirectoryAccessError);

  const f = handler();
  const listed = await f.handle(
    new Request(new URL("/api/directory/businesses?womenOnlyService=1", baseURL)),
  );
  assert.equal(listed.status, 200);
  assert.deepEqual(f.lists, [{ womenOnlyService: true }]);
  for (const value of ["true", "2", ""]) {
    const response = await f.handle(
      new Request(new URL(`/api/directory/businesses?womenOnlyService=${value}`, baseURL)),
    );
    assert.equal(response.status, 400, value);
  }
});

test("the search address keeps ?zene=1 and saves it as a filter", () => {
  assert.equal(directorySearchSuffix({ zene: "1" }), "?zene=1");
  assert.equal(directorySearchSuffix({ zene: "0" }), "");
  assert.equal(directorySearchSuffix({ sestre: "1", zene: "1" }), "?sestre=1&zene=1");
  assert.equal(canonicalSavedSearch("?zene=1"), "?zene=1");
  assert.equal(canonicalSavedSearch("?zene=2"), null);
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
      return Response.json({ business: { id, version: 2, womenOnlyService: true } });
    };
    const request = directoryActorRequest("actor-A", directoryRequest);
    const data = await request(`mine/${id}/zene`, { method: "POST", body: "{}" });
    assert.equal(data.business?.womenOnlyService, true);
    assert.deepEqual(seen, [
      { url: `/api/directory/mine/${id}/zene`, account: "actor-A", method: "POST" },
    ]);
    for (const path of [
      `review/${id}/zene`,
      `admin/${id}/zene`,
      `mine/${id}/zene?x=1`,
      `mine/${id}/zene/x`,
      `mine/${id}/zena`,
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

test("cards from the public list and a person's page carry the statement only when it is true", async () => {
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
  for (const [womenOnlyService, shown] of [
    [true, true],
    [false, false],
    [undefined, false],
    ["true", false],
    [1, false],
  ] as const) {
    const card = readNearbyBusinesses(page({ ...row, womenOnlyService }), [])[0];
    assert.equal(card?.womenOnlyService === true, shown, String(womenOnlyService));
    assert.equal(card?.verified, false);
    assert.equal(card?.package, undefined);
    const person = await createPublicPersonBusinessesService({
      async query() {
        return {
          rows: [{ ...row, categoryName: null, subcategoryName: null, womenOnlyService }],
        };
      },
    }).list("person-one");
    assert.equal(person.items[0]?.womenOnlyService === true, shown, String(womenOnlyService));
    assert.equal(person.items[0]?.verified, false);
  }
});

test("the preview has one made-up business with the statement, never verified or packaged", () => {
  for (const business of previewBusinesses) {
    const view = previewPublicBusiness(business);
    assert.equal(view.womenOnlyService === true, business.id === "forma");
    assert.equal(view.verified, false);
    assert.equal(view.package, undefined);
  }
});
