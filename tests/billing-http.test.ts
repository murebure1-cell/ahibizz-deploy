import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import test from "node:test";
import { AccountAccessError } from "../src/server/auth/accounts";
import { DodoError } from "../src/server/billing/dodo";
import {
  type BillingOrders,
  createMembershipHandler,
  createOrderStateHandler,
} from "../src/server/billing/http";
import { orderInput } from "../src/server/billing/orders";
import { administrationWhileClosed } from "../src/server/closed-api";

const origin = "https://ahibizz.example";
const orderId = "5a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11";
const body = {
  requestId: "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11",
  package: "startup",
  theme: "dark",
  retry: false,
};
function post(value: unknown, headers: Record<string, string> = {}) {
  return new Request(`${origin}/api/checkout/membership`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", ...headers },
    body: typeof value === "string" ? value : JSON.stringify(value),
  });
}
function orders(change: Partial<BillingOrders> = {}): BillingOrders {
  return {
    async createOrder(_headers, input) {
      orderInput(input);
      return {
        status: 201,
        body: {
          orderId,
          checkoutUrl: "https://test.checkout.dodopayments.com/session/cks_fixture_1",
          mode: "test",
        },
      };
    },
    async readOrder(_headers, id) {
      return { orderId: id, package: "startup", state: "pending", paidThrough: null };
    },
    ...change,
  };
}
const on = (change?: Partial<BillingOrders>) => () => ({ orders: orders(change), origin });
async function answer(response: Response) {
  assert.equal(response.headers.get("cache-control"), "no-store");
  return [response.status, await response.json()];
}

test("with billing off every interface answers 404 and reads nothing", async () => {
  const off = () => "off" as const;
  assert.deepEqual(await answer(await createMembershipHandler(off)(post(body))), [
    404,
    { code: "NOT_FOUND" },
  ]);
  assert.deepEqual(
    await answer(
      await createOrderStateHandler(off)(
        new Request(`${origin}/api/checkout/membership/orders/${orderId}`),
      ),
    ),
    [404, { code: "NOT_FOUND" }],
  );
  // Billing on, but the app's services are not there.
  assert.deepEqual(await answer(await createMembershipHandler(() => null)(post(body))), [
    503,
    { code: "BILLING_UNAVAILABLE" },
  ]);
});

test("an order needs the app's own origin, a JSON body and nothing but its four fields", async () => {
  const handler = createMembershipHandler(on());
  assert.deepEqual(await answer(await handler(post(body))), [
    201,
    {
      orderId,
      checkoutUrl: "https://test.checkout.dodopayments.com/session/cks_fixture_1",
      mode: "test",
    },
  ]);
  assert.deepEqual(await answer(await handler(post(body, { Origin: "https://evil.example" }))), [
    403,
    { code: "INVALID_ORIGIN" },
  ]);
  const noOrigin = post(body);
  noOrigin.headers.delete("origin");
  assert.deepEqual(await answer(await handler(noOrigin)), [403, { code: "INVALID_ORIGIN" }]);
  assert.deepEqual(await answer(await handler(post(body, { "Content-Type": "text/plain" }))), [
    415,
    { code: "INVALID_CONTENT_TYPE" },
  ]);
  assert.deepEqual(await answer(await handler(post({ ...body, amount: 1 }))), [
    400,
    { code: "INVALID_INPUT" },
  ]);
  assert.deepEqual(await answer(await handler(post("{not json"))), [
    400,
    { code: "INVALID_INPUT" },
  ]);
  assert.deepEqual(await answer(await handler(post({ ...body, note: "x".repeat(5000) }))), [
    413,
    { code: "REQUEST_TOO_LARGE" },
  ]);
  assert.deepEqual(await answer(await handler(new Request(`${origin}/api/checkout/membership`))), [
    405,
    { code: "METHOD_NOT_ALLOWED" },
  ]);
});

test("a replayed order is 200; refusals keep their code; Dodo's failure is 502, anything else 503", async () => {
  const replay = createMembershipHandler(
    on({
      async createOrder() {
        return { status: 200, body: { orderId, checkoutUrl: "https://x.example", mode: "test" } };
      },
    }),
  );
  assert.equal((await replay(post(body))).status, 200);
  const failing = (error: unknown) =>
    createMembershipHandler(
      on({
        async createOrder() {
          throw error;
        },
      }),
    )(post(body));
  for (const [status, code] of [
    [401, "AUTHENTICATION_REQUIRED"],
    [403, "ACCOUNT_SUSPENDED"],
    [409, "ALREADY_SUBSCRIBED"],
    [409, "BASIC_FREE"],
    [409, "PACKAGE_BELOW_CURRENT"],
    [409, "NOT_ELIGIBLE"],
    [502, "CHECKOUT_UNAVAILABLE"],
  ] as const)
    assert.deepEqual(await answer(await failing(new AccountAccessError(status, code))), [
      status,
      { code },
    ]);
  assert.deepEqual(await answer(await failing(new DodoError(500, "INTERNAL"))), [
    502,
    { code: "CHECKOUT_UNAVAILABLE" },
  ]);
  assert.deepEqual(await answer(await failing(new Error("database"))), [
    503,
    { code: "BILLING_UNAVAILABLE" },
  ]);
});

test("the state of an order is read by its id alone", async () => {
  const asked: string[] = [];
  const handler = createOrderStateHandler(
    on({
      async readOrder(_headers, id) {
        asked.push(id);
        if (id !== orderId) throw new AccountAccessError(404, "NOT_FOUND");
        return {
          orderId: id,
          package: "startup",
          state: "paid",
          paidThrough: "2027-01-05T10:00:00.000Z",
        };
      },
    }),
  );
  const read = (path: string) =>
    handler(new Request(`${origin}/api/checkout/membership/orders/${path}`));
  assert.deepEqual(await answer(await read(orderId)), [
    200,
    { orderId, package: "startup", state: "paid", paidThrough: "2027-01-05T10:00:00.000Z" },
  ]);
  assert.deepEqual(await answer(await read("0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11")), [
    404,
    { code: "NOT_FOUND" },
  ]);
  // Nothing else in the address is read: a query that claims an outcome is refused.
  assert.deepEqual(await answer(await read(`${orderId}?state=paid`)), [
    400,
    { code: "INVALID_INPUT" },
  ]);
  assert.deepEqual(await answer(await read(`${orderId}/extra`)), [400, { code: "INVALID_INPUT" }]);
  assert.deepEqual(asked, [orderId, "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11"]);
});

test("while the app is closed the member's interfaces answer 403 to all but the administration", async () => {
  let reached = 0;
  const handler = createMembershipHandler(() => {
    reached++;
    return { orders: orders(), origin };
  });
  const closed = (administration: boolean) =>
    administrationWhileClosed(handler, {
      closed: () => true,
      administration: async () => administration,
    });
  const refused = await closed(false)(post(body));
  assert.equal(refused.status, 403);
  assert.deepEqual(await refused.json(), { code: "APP_CLOSED" });
  assert.equal(reached, 0);
  assert.equal((await closed(true)(post(body))).status, 201);
});

test("every route under /api/checkout runs on Node, uncached, and all but the webhook close with the app", () => {
  const root = join(import.meta.dirname, "..", "src", "app", "api", "checkout");
  const routes = (directory: string): string[] =>
    readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return routes(path);
      return entry.name === "route.ts" ? [path] : [];
    });
  const found = routes(root);
  assert.ok(found.length >= 3);
  for (const file of found) {
    const name = relative(root, join(file, "..")).split(sep).join("/");
    const source = readFileSync(file, "utf8");
    assert.match(source, /^export const runtime = "nodejs";$/m, name);
    assert.match(source, /^export const dynamic = "force-dynamic";$/m, name);
    // The webhook answers to its signature; the administration's two ask for the administrator.
    if (name === "webhook" || name === "admin" || name === "admin/resolve") {
      assert.ok(!source.includes("administrationWhileClosed"), name);
      continue;
    }
    const methods = [...source.matchAll(/^export const (?:GET|POST|PUT|PATCH|DELETE) = (.*)$/gm)];
    assert.ok(methods.length > 0, name);
    for (const [, value] of methods)
      assert.ok(value?.startsWith("administrationWhileClosed("), name);
    // Closed only while billing is on: with billing off the answer stays 404.
    assert.ok(source.includes("closed: closedForBilling"), name);
  }
});
