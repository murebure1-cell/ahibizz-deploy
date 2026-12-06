import assert from "node:assert/strict";
import test from "node:test";
import { DirectoryAccessError } from "../src/server/directory";
import { mapPointItems } from "../src/server/directory/validation";
import { createMapPointsHttpHandler } from "../src/server/map-points-http";

const baseURL = "https://ahibizz.example";
const id = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const item = { businessId: id, latitude: 44.5384, longitude: 18.6671, version: 3 };

function setup(refuse?: DirectoryAccessError) {
  const calls: unknown[] = [];
  const handler = createMapPointsHttpHandler(
    {
      async listWithoutMapPoint() {
        if (refuse) throw refuse;
        calls.push("list");
        return { businesses: [], more: false };
      },
      async setMapPoints(_headers, input) {
        if (refuse) throw refuse;
        calls.push(input);
        return { results: [{ businessId: id, result: "set", version: 4 }] };
      },
    },
    baseURL,
  );
  const ask = (method: string, body?: unknown, headers: Record<string, string> = {}, path = "") =>
    handler(
      new Request(`${baseURL}/api/admin/map-points${path}`, {
        method,
        headers: {
          origin: baseURL,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  return { calls, ask };
}

test("the list and a write reach the service; answers are never stored", async () => {
  const { calls, ask } = setup();
  const listed = await ask("GET");
  assert.equal(listed.status, 200);
  assert.equal(listed.headers.get("cache-control"), "no-store");
  assert.deepEqual(await listed.json(), { businesses: [], more: false });
  const written = await ask("POST", { items: [item] });
  assert.equal(written.status, 200);
  assert.deepEqual(await written.json(), {
    results: [{ businessId: id, result: "set", version: 4 }],
  });
  assert.deepEqual(calls, ["list", { items: [item] }]);
});

test("a write comes from this site as JSON; other addresses and methods are refused", async () => {
  const { calls, ask } = setup();
  assert.equal(
    (await ask("POST", { items: [item] }, { origin: "https://other.example" })).status,
    403,
  );
  assert.equal(
    (await ask("POST", { items: [item] }, { "content-type": "text/plain" })).status,
    415,
  );
  assert.equal((await ask("DELETE")).status, 405);
  assert.equal((await ask("GET", undefined, {}, "?sve=1")).status, 404);
  assert.equal((await ask("GET", undefined, {}, "/drugo")).status, 404);
  const large = await ask("POST", { items: [item], filler: "x".repeat(17000) });
  assert.equal(large.status, 413);
  assert.deepEqual(calls, []);
});

test("the service's refusal is answered with its code and no detail", async () => {
  const { ask } = setup(new DirectoryAccessError(403, "OWNER_REQUIRED"));
  for (const response of [await ask("GET"), await ask("POST", { items: [item] })]) {
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { code: "OWNER_REQUIRED" });
  }
});

test("a write names up to fifty businesses, each once, with a real point and a version", () => {
  assert.deepEqual(mapPointItems({ items: [item] }), [item]);
  assert.deepEqual(
    mapPointItems({
      items: [{ ...item, businessId: id.toUpperCase(), latitude: -90, longitude: 180 }],
    }),
    [{ ...item, latitude: -90, longitude: 180 }],
  );
  for (const input of [
    null,
    {},
    { items: [] },
    { items: [item, item] },
    { items: [{ ...item, latitude: 90.0001 }] },
    { items: [{ ...item, longitude: -180.0001 }] },
    { items: [{ ...item, latitude: null, longitude: null }] },
    { items: [{ ...item, latitude: "44.5" }] },
    { items: [{ ...item, latitude: Number.POSITIVE_INFINITY }] },
    { items: [{ ...item, version: 0 }] },
    { items: [{ ...item, version: 1.5 }] },
    { items: [{ ...item, businessId: "1" }] },
    { items: [{ ...item, verified: true }] },
    { items: [{ businessId: id, version: 3 }] },
    { items: Array.from({ length: 51 }, () => item) },
    { items: [item], notify: true },
  ])
    assert.throws(
      () => mapPointItems(input),
      (error) => error instanceof DirectoryAccessError && error.status === 400,
      JSON.stringify(input),
    );
});
