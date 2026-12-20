import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { activityLabel, activityTarget } from "../src/lib/activity";
import { JobInputError } from "../src/lib/jobs";
import {
  partnerRatingReference,
  partnerStars,
  readPartnerRatingInput,
  readPartnershipInput,
} from "../src/lib/partnerships";
import { supportTarget } from "../src/lib/support-requests";
import { AccountAccessError } from "../src/server/auth/accounts";
import { PartnershipsError, type PartnershipsService } from "../src/server/partnerships/service";
import {
  createPartnershipsAdminHandler,
  createPartnershipsHandler,
} from "../src/server/partnerships-http";

const id = "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10";
const other = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const proposal = { partnerBusinessId: other, role: "buyer", items: ["Junetina", "Teletina"] };
const rating = {
  expectedVersion: 0,
  quality: 5,
  reliability: 5,
  delivery: 4,
  communication: 5,
  recommends: true,
  comment: "Uvijek na vrijeme.",
};
const refused = (parse: () => unknown, field?: string) =>
  assert.throws(parse, (error) => error instanceof JobInputError && error.field === field);

test("a proposal keeps the contract's bounds and names the bad field", () => {
  assert.deepEqual(readPartnershipInput(proposal), proposal);
  assert.deepEqual(
    readPartnershipInput({
      ...proposal,
      partnerBusinessId: other.toUpperCase(),
      items: ["  Sir  "],
    }),
    { ...proposal, items: ["Sir"] },
  );
  const bad = (change: Record<string, unknown>, field: string) =>
    refused(() => readPartnershipInput({ ...proposal, ...change }), field);
  bad({ partnerBusinessId: "avlija" }, "partnerBusinessId");
  bad({ role: "partner" }, "role");
  bad({ items: [] }, "items");
  bad({ items: "Junetina" }, "items");
  bad({ items: Array(7).fill("Meso") }, "items");
  bad({ items: ["a"] }, "items");
  bad({ items: ["a".repeat(41)] }, "items");
  bad({ items: ["Meso\nSir"] }, "items");
  bad({ items: [5] }, "items");
  bad({ price: 5 }, "price");
  refused(() => readPartnershipInput(null));
});

test("a partner rating is four whole grades, a recommendation and a short comment", () => {
  assert.deepEqual(readPartnerRatingInput(rating), rating);
  assert.equal(readPartnerRatingInput({ ...rating, comment: "" }).comment, null);
  assert.equal(readPartnerRatingInput({ ...rating, comment: undefined }).comment, null);
  const bad = (change: Record<string, unknown>, field: string) =>
    refused(() => readPartnerRatingInput({ ...rating, ...change }), field);
  bad({ quality: 0 }, "quality");
  bad({ reliability: 6 }, "reliability");
  bad({ delivery: 4.5 }, "delivery");
  bad({ communication: "5" }, "communication");
  bad({ recommends: 1 }, "recommends");
  bad({ comment: "a".repeat(501) }, "comment");
  bad({ comment: "Prvi red\nDrugi red" }, "comment");
  bad({ expectedVersion: -1 }, "expectedVersion");
  bad({ stars: 5 }, "stars");
  // The mean of the four, one decimal.
  assert.equal(partnerStars(rating), 4.8);
  assert.equal(partnerStars({ quality: 5, reliability: 5, delivery: 5, communication: 5 }), 5);
  assert.equal(partnerStars({ quality: 1, reliability: 2, delivery: 2, communication: 2 }), 1.8);
});

const baseURL = "https://fixture.invalid";
function handler(calls: string[], fails?: Error) {
  const named = (name: string, result: unknown) => {
    return async (_h: Headers, ...rest: unknown[]) => {
      if (fails) throw fails;
      calls.push(`${name} ${JSON.stringify(rest)}`);
      return result;
    };
  };
  const partnership = { partnership: { id } };
  const service = {
    own: named("own", { business: { id }, confirmed: [], waiting: [] }),
    propose: named("propose", { id, created: true }),
    read: named("read", partnership),
    confirm: named("confirm", partnership),
    decline: named("decline", partnership),
    remind: named("remind", partnership),
    end: named("end", partnership),
    rate: named("rate", { rating }),
    adminHide: named("adminHide", {}),
  } as unknown as PartnershipsService;
  const options = { service: () => service, baseURL: () => baseURL };
  return {
    partnerships: createPartnershipsHandler({
      ...options,
      publicPartners: async (businessId) => {
        if (fails) throw fails;
        calls.push(`publicPartners ${businessId}`);
        return { supplies: [] };
      },
      publicRatings: async (businessId, page) => {
        calls.push(`publicRatings ${businessId} ${page}`);
        return { items: [] };
      },
    }),
    admin: createPartnershipsAdminHandler(options),
  };
}
function call(
  http: (request: Request) => Promise<Response>,
  method: string,
  path: string,
  init: { body?: unknown; origin?: string; type?: string; raw?: string } = {},
) {
  const headers = new Headers({ Origin: init.origin ?? baseURL });
  const body = init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body));
  if (body !== undefined) headers.set("Content-Type", init.type ?? "application/json");
  return http(new Request(`${baseURL}/api/${path}`, { method, headers, body }));
}

test("the interface routes every address of the contract", async () => {
  const calls: string[] = [];
  const { partnerships, admin } = handler(calls);
  const status = async (method: string, path: string, body?: unknown) =>
    (await call(partnerships, method, `partnerships/${path}`, { body })).status;
  const version = { expectedVersion: 1 };
  assert.equal(await status("GET", `public/${id}`), 200);
  assert.equal(await status("GET", `public/${id}/ratings?page=2`), 200);
  assert.equal(await status("GET", `businesses/${id}`), 200);
  assert.equal(await status("POST", `businesses/${id}`, proposal), 201);
  assert.equal(await status("GET", id), 200);
  for (const step of ["confirm", "decline", "remind", "end"])
    assert.equal(await status("POST", `${id}/${step}`, version), 200, step);
  assert.equal(await status("POST", `${id}/rating`, rating), 200);
  assert.equal((await call(admin, "POST", "admin/partnerships", { body: {} })).status, 200);
  assert.deepEqual(calls, [
    `publicPartners ${id}`,
    `publicRatings ${id} 2`,
    `own ["${id}"]`,
    `propose ["${id}",${JSON.stringify(proposal)}]`,
    `read ["${id}"]`,
    `confirm ["${id}",{"expectedVersion":1}]`,
    `decline ["${id}",{"expectedVersion":1}]`,
    `remind ["${id}",{"expectedVersion":1}]`,
    `end ["${id}",{"expectedVersion":1}]`,
    `rate ["${id}",${JSON.stringify(rating)}]`,
    "adminHide [{}]",
  ]);
});

test("a change from elsewhere, a wrong shape or an unknown address never reaches the service", async () => {
  const calls: string[] = [];
  const { partnerships, admin } = handler(calls);
  const answer = async (
    method: string,
    path: string,
    init?: Parameters<typeof call>[3],
    http = partnerships,
  ) => {
    const response = await call(http, method, path, init);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return [response.status, ((await response.json()) as { code: string }).code];
  };
  const body = { expectedVersion: 1 };
  const confirm = `partnerships/${id}/confirm`;
  assert.deepEqual(await answer("POST", confirm, { body, origin: "https://evil.invalid" }), [
    403,
    "INVALID_ORIGIN",
  ]);
  assert.deepEqual(await answer("POST", confirm, { body, type: "text/plain" }), [
    415,
    "INVALID_CONTENT_TYPE",
  ]);
  assert.deepEqual(await answer("POST", confirm, { raw: "{" }), [400, "INVALID_REQUEST"]);
  assert.deepEqual(await answer("POST", confirm, { raw: `"${"a".repeat(4001)}"` }), [
    413,
    "REQUEST_TOO_LARGE",
  ]);
  assert.deepEqual(await answer("POST", `${confirm}?x=1`, { body }), [400, "INVALID_REQUEST"]);
  assert.deepEqual(await answer("DELETE", `partnerships/${id}`), [405, "METHOD_NOT_ALLOWED"]);
  assert.deepEqual(await answer("POST", `partnerships/public/${id}`, { body: {} }), [
    405,
    "METHOD_NOT_ALLOWED",
  ]);
  assert.deepEqual(await answer("GET", confirm), [404, "NOT_FOUND"]);
  assert.deepEqual(await answer("POST", `partnerships/${id}`, { body }), [404, "NOT_FOUND"]);
  assert.deepEqual(await answer("POST", `partnerships/${id}/approve`, { body }), [
    404,
    "NOT_FOUND",
  ]);
  assert.deepEqual(await answer("GET", "partnerships/businesses"), [404, "NOT_FOUND"]);
  assert.deepEqual(await answer("GET", "partnerships"), [404, "NOT_FOUND"]);
  assert.deepEqual(await answer("GET", `partnerships/public/${id}?page=2`), [
    400,
    "INVALID_REQUEST",
  ]);
  assert.deepEqual(await answer("GET", `partnerships/public/${id}/ratings?page=0`), [
    400,
    "INVALID_REQUEST",
  ]);
  assert.deepEqual(await answer("GET", `partnerships/${id}?x=1`), [400, "INVALID_REQUEST"]);
  assert.deepEqual(await answer("GET", "admin/partnerships", undefined, admin), [
    405,
    "METHOD_NOT_ALLOWED",
  ]);
  assert.deepEqual(
    await answer("POST", "admin/partnerships", { body: {}, origin: "https://evil.invalid" }, admin),
    [403, "INVALID_ORIGIN"],
  );
  assert.deepEqual(calls, []);
});

test("a public reading needs no sign-in service and a refusal keeps its status and code", async () => {
  const open = createPartnershipsHandler({
    service: () => null,
    baseURL: () => null,
    publicPartners: async () => ({ supplies: [] }),
    publicRatings: async () => ({ items: [] }),
  });
  assert.equal((await call(open, "GET", `partnerships/public/${id}`)).status, 200);
  assert.equal((await call(open, "GET", `partnerships/${id}`)).status, 503);
  const answer = async (error: Error, path = `partnerships/${id}`) => {
    const response = await call(handler([], error).partnerships, "GET", path);
    return [response.status, await response.json()];
  };
  assert.deepEqual(await answer(new AccountAccessError(401, "ACCOUNT_IDENTITY_CHANGED")), [
    401,
    { code: "ACCOUNT_IDENTITY_CHANGED" },
  ]);
  assert.deepEqual(await answer(new PartnershipsError(409, "PARTNERSHIP_EXISTS")), [
    409,
    { code: "PARTNERSHIP_EXISTS" },
  ]);
  assert.deepEqual(await answer(new PartnershipsError(400, "INVALID_REQUEST", "items")), [
    400,
    { code: "INVALID_REQUEST", field: "items" },
  ]);
  assert.deepEqual(
    await answer(new PartnershipsError(404, "NOT_FOUND"), `partnerships/public/${id}`),
    [404, { code: "NOT_FOUND" }],
  );
  assert.deepEqual(await answer(new Error("database")), [
    503,
    { code: "PARTNERSHIPS_UNAVAILABLE" },
  ]);
});

test("the bell names a partnership notification and a report names the rating", () => {
  assert.equal(activityLabel({ kind: "partnership", action: "request" }), "Potvrdi saradnju");
  assert.equal(activityLabel({ kind: "partnership", action: "confirm" }), "Saradnja je potvrđena");
  assert.equal(
    activityLabel({ kind: "partnership", action: "hidden" }),
    "Tvoja ocjena partnera je sakrivena",
  );
  assert.equal(
    activityTarget({ kind: "partnership", action: "request", subjectId: id } as never),
    "/nalog/obavijesti",
  );
  const reference = `${id}_${other}`;
  assert.deepEqual(partnerRatingReference(reference), [id, other]);
  assert.deepEqual(supportTarget("partner_rating", reference), {
    subject: "partner_rating",
    reference,
  });
  for (const wrong of [id, `${id}_${other}_${other}`, `${id}_avlija`, `${id}-${other}`])
    assert.equal(supportTarget("partner_rating", wrong), null, wrong);
});

test("migration 0113 adds partnerships without dropping anything the earlier ones allowed", () => {
  const sql = readFileSync("db/migrations/0113_partnerships.sql", "utf8");
  const before = readFileSync("db/migrations/0112_jobs.sql", "utf8");
  // Every kind and every action rule of 0112 is still allowed.
  const kinds = /kind IN\s*\(([^)]+)\)\),\s*ADD CONSTRAINT account_activity_action_check/;
  const earlier = (before.match(kinds)?.[1] ?? "").split(",").map((kind) => kind.trim());
  assert.ok(earlier.length >= 11);
  for (const kind of [...earlier, "'partnership'"])
    assert.ok(sql.match(kinds)?.[1]?.includes(kind), `kind ${kind}`);
  const rules = (text: string) => text.match(/\(kind(?:=| IN )[^\n]+ AND action[^\n]+\)/g) ?? [];
  assert.ok(rules(before).length >= 9);
  for (const rule of rules(before)) assert.ok(sql.includes(rule), rule);
  assert.match(sql, /kind='partnership' AND action IN \('request','confirm','hidden'\)/);
  // The push choice for connections covers partnerships, in the browser's queue and the app's.
  assert.equal(
    sql.match(/NEW\.kind IN \('connection','job','partnership'\) AND NOT ap\.push_connections/g)
      ?.length,
    2,
  );
  const subjects = (text: string) =>
    (text.match(/support_request_subject_check\s+CHECK \(subject IN \(([^;]+)\)\);/)?.[1] ?? "")
      .split(",")
      .map((subject) => subject.trim());
  assert.ok(subjects(before).length >= 10);
  for (const subject of [...subjects(before), "'partner_rating'"])
    assert.ok(subjects(sql).includes(subject), subject);
  // One open row a pair, whichever side proposed and whichever is the buyer.
  assert.match(
    sql,
    /CREATE UNIQUE INDEX \w+ ON business_partnership\s+\(LEAST\(buyer_business_id, supplier_business_id\), GREATEST\(buyer_business_id, supplier_business_id\)\)\s+WHERE status IN \('pending','confirmed'\)/,
  );
  assert.match(sql, /PRIMARY KEY \(partnership_id, rater_business_id\)/);
  assert.match(sql, /people_contact_blocked\(sender_owner, target_owner\)/);
  // Additive only, and nothing of the customer reviews is touched: a partner rating can never
  // reach their average.
  assert.doesNotMatch(
    sql,
    /DROP (?:TABLE|COLUMN|FUNCTION|TRIGGER|INDEX)|^\s*(?:UPDATE|DELETE FROM) (?!business_partner)/im,
  );
  assert.doesNotMatch(sql, /business_review|FUNCTION erase_(?:account|business)_content/);
  assert.match(sql, /AFTER UPDATE OF deleted_at ON directory_business/);
  // The customer-review projection reads its own table only.
  assert.doesNotMatch(readFileSync("src/server/reviews/projection.ts", "utf8"), /partner/i);
  // No membership rule and no mark anywhere in the feature.
  for (const file of ["src/server/partnerships/service.ts", "src/lib/partnerships.ts"])
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /is_verified|profile_verified|halal_|package_|credit_/,
    );
});
