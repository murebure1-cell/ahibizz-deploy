import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { activityLabel, activityTarget } from "../src/lib/activity";
import {
  JobInputError,
  readExpectedVersion,
  readJobAdInput,
  readJobProfileInput,
} from "../src/lib/jobs";
import { supportTarget } from "../src/lib/support-requests";
import { AccountAccessError } from "../src/server/auth/accounts";
import { JobsError, type JobsService } from "../src/server/jobs/service";
import { createJobsAdminHandler, createJobsHandler } from "../src/server/jobs-http";

const ad = {
  title: "Frizerka",
  workTime: "part",
  hoursNote: null,
  experience: "preferred",
  salary: null,
  description: "Tražimo sestru za rad popodne.",
  womenOnly: true,
};
const profile = {
  expectedVersion: 0,
  visible: true,
  headline: "Kozmetičarka",
  city: "Tuzla",
  experience: "3 godine",
  availability: ["full", "now"],
  categoryId: null,
  about: "Radila sam tri godine u salonu.",
};
const refused = (parse: () => unknown, field?: string) =>
  assert.throws(parse, (error) => error instanceof JobInputError && error.field === field);

test("a job ad keeps the contract's bounds and names the bad field", () => {
  assert.deepEqual(readJobAdInput(ad), ad);
  assert.deepEqual(
    readJobAdInput({ ...ad, title: "  Pekar  ", salary: "", description: "Prvi red\r\nDrugi red" }),
    { ...ad, title: "Pekar", description: "Prvi red\nDrugi red" },
  );
  assert.equal(readJobAdInput({ ...ad, womenOnly: undefined }).womenOnly, false);
  const bad = (change: Record<string, unknown>, field: string) =>
    refused(() => readJobAdInput({ ...ad, ...change }), field);
  bad({ title: "ab" }, "title");
  bad({ title: "a".repeat(81) }, "title");
  bad({ title: "Pekar\nPekarica" }, "title");
  bad({ workTime: "night" }, "workTime");
  bad({ experience: "some" }, "experience");
  bad({ hoursNote: "a".repeat(41) }, "hoursNote");
  bad({ salary: "a".repeat(61) }, "salary");
  bad({ salary: 1200 }, "salary");
  bad({ description: "kratko" }, "description");
  bad({ description: "a".repeat(2001) }, "description");
  bad({ description: "Rad u smjeni\u0007 i vikendom" }, "description");
  bad({ womenOnly: "da" }, "womenOnly");
  bad({ price: 5 }, "price");
  refused(() => readJobAdInput(null));
  refused(() => readJobAdInput([ad]));
});

test("a job profile keeps the contract's bounds", () => {
  assert.deepEqual(readJobProfileInput(profile), profile);
  assert.deepEqual(
    readJobProfileInput({
      expectedVersion: 3,
      visible: false,
      headline: "Pekar",
      city: "Zenica",
      availability: ["seasonal"],
    }),
    {
      expectedVersion: 3,
      visible: false,
      headline: "Pekar",
      city: "Zenica",
      experience: null,
      availability: ["seasonal"],
      categoryId: null,
      about: null,
    },
  );
  const bad = (change: Record<string, unknown>, field: string) =>
    refused(() => readJobProfileInput({ ...profile, ...change }), field);
  bad({ expectedVersion: -1 }, "expectedVersion");
  bad({ expectedVersion: "0" }, "expectedVersion");
  bad({ visible: 1 }, "visible");
  bad({ headline: "K" }, "headline");
  bad({ city: "a".repeat(81) }, "city");
  bad({ experience: "a".repeat(61) }, "experience");
  bad({ about: "a".repeat(1001) }, "about");
  bad({ availability: [] }, "availability");
  bad({ availability: ["full", "full"] }, "availability");
  bad({ availability: ["night"] }, "availability");
  bad({ availability: "full" }, "availability");
  bad({ categoryId: "beauty" }, "categoryId");
  bad({ phone: "061" }, "phone");
  assert.equal(readExpectedVersion({ expectedVersion: 2 }), 2);
  refused(() => readExpectedVersion({ expectedVersion: 0 }), "expectedVersion");
  refused(() => readExpectedVersion({ expectedVersion: 1, more: true }), "more");
});

const baseURL = "https://fixture.invalid";
const id = "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10";
function handler(calls: string[], fails?: Error) {
  const named = (name: string, result: unknown) => {
    return async (_h: Headers, ...rest: unknown[]) => {
      if (fails) throw fails;
      calls.push(`${name} ${JSON.stringify(rest)}`);
      return result;
    };
  };
  const service = {
    own: named("own", { application: null, saved: false, mine: false }),
    save: named("save", { saved: true }),
    saved: named("saved", { items: [], page: 1, hasMore: false }),
    apply: named("apply", { application: { id }, created: true }),
    applications: named("applications", { items: [], page: 1, hasMore: false }),
    withdraw: named("withdraw", { application: { id } }),
    profile: named("profile", { profile: null }),
    saveProfile: named("saveProfile", { profile }),
    people: named("people", { items: [], page: 1, hasMore: false }),
    businessAds: named("businessAds", { business: { id }, ads: [] }),
    createAd: named("createAd", { id, created: true }),
    editAd: named("editAd", { ad }),
    closeAd: named("closeAd", { closed: true }),
    candidates: named("candidates", { ad, items: [], page: 1, hasMore: false }),
    talk: named("talk", { application: { id }, threadId: id }),
    decline: named("decline", { application: { id } }),
    adminHide: named("adminHide", {}),
  } as unknown as JobsService;
  const options = { service: () => service, baseURL: () => baseURL };
  return {
    jobs: createJobsHandler({
      ...options,
      publicAds: async (query) => (calls.push(`publicAds ${JSON.stringify(query)}`), { items: [] }),
      publicAd: async (adId) => (calls.push(`publicAd ${adId}`), { ad }),
    }),
    admin: createJobsAdminHandler(options),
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
  const { jobs, admin } = handler(calls);
  const status = async (method: string, path: string, body?: unknown) =>
    (await call(jobs, method, `jobs/${path}`, { body })).status;
  assert.equal(await status("GET", "public?city=Tuzla&womenOnly=1"), 200);
  assert.equal(await status("GET", `public/${id}`), 200);
  assert.equal(await status("GET", `ads/${id}/own`), 200);
  assert.equal(await status("POST", `ads/${id}/save`, { saved: true }), 200);
  assert.equal(await status("GET", "saved?page=2"), 200);
  assert.equal(await status("POST", `ads/${id}/apply`, {}), 201);
  assert.equal(await status("GET", "applications"), 200);
  assert.equal(await status("POST", `applications/${id}/withdraw`, { expectedVersion: 1 }), 200);
  assert.equal(await status("GET", "profile"), 200);
  assert.equal(await status("POST", "profile", profile), 200);
  assert.equal(await status("GET", "people?now=1"), 200);
  assert.equal(await status("GET", `businesses/${id}`), 200);
  assert.equal(await status("POST", `businesses/${id}`, { key: id, ad }), 201);
  assert.equal(await status("POST", `ads/${id}`, { expectedVersion: 1, ad }), 200);
  assert.equal(await status("POST", `ads/${id}/close`, { expectedVersion: 1 }), 200);
  assert.equal(await status("GET", `ads/${id}/candidates?tab=talking`), 200);
  assert.equal(await status("POST", `applications/${id}/talk`, { expectedVersion: 1 }), 200);
  assert.equal(await status("POST", `applications/${id}/decline`, { expectedVersion: 2 }), 200);
  assert.equal(
    (await call(admin, "POST", "admin/jobs", { body: { action: "hide", adId: id } })).status,
    200,
  );
  assert.deepEqual(
    calls.map((line) => line.split(" ")[0]),
    [
      "publicAds",
      "publicAd",
      "own",
      "save",
      "saved",
      "apply",
      "applications",
      "withdraw",
      "profile",
      "saveProfile",
      "people",
      "businessAds",
      "createAd",
      "editAd",
      "closeAd",
      "candidates",
      "talk",
      "decline",
      "adminHide",
    ],
  );
  assert.equal(calls[0], 'publicAds {"city":"Tuzla","workTime":null,"womenOnly":"1","page":null}');
  assert.equal(calls[4], 'saved [{"page":2}]');
  assert.equal(calls[15], `candidates ["${id}",{"tab":"talking","page":1}]`);
});

test("a change from elsewhere, a wrong shape or an unknown address never reaches the service", async () => {
  const calls: string[] = [];
  const { jobs, admin } = handler(calls);
  const answer = async (
    method: string,
    path: string,
    init?: Parameters<typeof call>[3],
    http = jobs,
  ) => {
    const response = await call(http, method, path, init);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return [response.status, ((await response.json()) as { code: string }).code];
  };
  const body = { expectedVersion: 1 };
  assert.deepEqual(
    await answer("POST", `jobs/ads/${id}/close`, { body, origin: "https://evil.invalid" }),
    [403, "INVALID_ORIGIN"],
  );
  assert.deepEqual(await answer("POST", `jobs/ads/${id}/close`, { body, type: "text/plain" }), [
    415,
    "INVALID_CONTENT_TYPE",
  ]);
  assert.deepEqual(await answer("POST", `jobs/ads/${id}/close`, { raw: "{" }), [
    400,
    "INVALID_REQUEST",
  ]);
  assert.deepEqual(await answer("POST", "jobs/profile", { raw: `"${"a".repeat(4001)}"` }), [
    413,
    "REQUEST_TOO_LARGE",
  ]);
  assert.deepEqual(await answer("DELETE", `jobs/ads/${id}`), [405, "METHOD_NOT_ALLOWED"]);
  assert.deepEqual(await answer("POST", "jobs/public", { body: {} }), [405, "METHOD_NOT_ALLOWED"]);
  assert.deepEqual(await answer("GET", `jobs/ads/${id}/apply`), [404, "NOT_FOUND"]);
  assert.deepEqual(await answer("POST", `jobs/ads/${id}/own`, { body: {} }), [404, "NOT_FOUND"]);
  assert.deepEqual(await answer("GET", "jobs/unknown"), [404, "NOT_FOUND"]);
  assert.deepEqual(await answer("GET", "jobs/saved?strana=2"), [400, "INVALID_REQUEST"]);
  assert.deepEqual(await answer("GET", "jobs/saved?page=0"), [400, "INVALID_REQUEST"]);
  assert.deepEqual(await answer("GET", "jobs/public?city=a&city=b"), [400, "INVALID_REQUEST"]);
  assert.deepEqual(await answer("GET", "jobs/profile?x=1"), [400, "INVALID_REQUEST"]);
  assert.deepEqual(await answer("POST", `jobs/ads/${id}/close?x=1`, { body }), [
    400,
    "INVALID_REQUEST",
  ]);
  assert.deepEqual(await answer("GET", "admin/jobs", undefined, admin), [
    405,
    "METHOD_NOT_ALLOWED",
  ]);
  assert.deepEqual(
    await answer("POST", "admin/jobs", { body: {}, origin: "https://evil.invalid" }, admin),
    [403, "INVALID_ORIGIN"],
  );
  assert.deepEqual(calls, []);
});

test("a refusal keeps its status and code, with the field when one is named", async () => {
  const answer = async (error: Error) => {
    const response = await call(handler([], error).jobs, "GET", "jobs/profile");
    return [response.status, await response.json()];
  };
  assert.deepEqual(await answer(new AccountAccessError(401, "ACCOUNT_IDENTITY_CHANGED")), [
    401,
    { code: "ACCOUNT_IDENTITY_CHANGED" },
  ]);
  assert.deepEqual(await answer(new JobsError(409, "JOB_PROFILE_REQUIRED")), [
    409,
    { code: "JOB_PROFILE_REQUIRED" },
  ]);
  assert.deepEqual(await answer(new JobsError(400, "INVALID_REQUEST", "city")), [
    400,
    { code: "INVALID_REQUEST", field: "city" },
  ]);
  assert.deepEqual(await answer(new Error("database")), [503, { code: "JOBS_UNAVAILABLE" }]);
});

test("the bell names a job notification and a report names its target", () => {
  const row = { kind: "job", action: "applied" } as const;
  assert.equal(activityLabel(row), "Nova prijava na oglas za posao");
  assert.equal(activityLabel({ kind: "job", action: "declined" }), "Nisi izabran/a za ovaj posao");
  assert.equal(
    activityTarget({ ...row, subjectId: id, businessId: id } as never),
    "/nalog/obavijesti",
  );
  assert.deepEqual(supportTarget("job_ad", id), { subject: "job_ad", reference: id });
  assert.equal(supportTarget("job_ad", "not-an-ad"), null);
  assert.deepEqual(supportTarget("job_profile", "u_81"), {
    subject: "job_profile",
    reference: "u_81",
  });
});

test("migration 0112 adds jobs without dropping anything the earlier ones allowed", () => {
  const sql = readFileSync("db/migrations/0112_jobs.sql", "utf8");
  const before = readFileSync("db/migrations/0110_work_notifications.sql", "utf8");
  // Every kind and every action rule of 0110 is still allowed.
  const kinds = /kind IN\s*\(([^)]+)\)\),\s*ADD CONSTRAINT account_activity_action_check/;
  const earlier = (before.match(kinds)?.[1] ?? "").split(",").map((kind) => kind.trim());
  assert.ok(earlier.length >= 10);
  for (const kind of [...earlier, "'job'"])
    assert.ok(sql.match(kinds)?.[1]?.includes(kind), `kind ${kind}`);
  const rules = (text: string) => text.match(/\(kind(?:=| IN )[^\n]+ AND action[^\n]+\)/g) ?? [];
  assert.ok(rules(before).length >= 8);
  for (const rule of rules(before)) assert.ok(sql.includes(rule), rule);
  assert.match(sql, /kind='job' AND action IN \('applied','answered','declined','hidden'\)/);
  // The push choice for connections covers jobs, in the browser's queue and the app's.
  assert.equal(
    sql.match(/NEW\.kind IN \('connection','job'\) AND NOT ap\.push_connections/g)?.length,
    2,
  );
  for (const subject of [
    "deletion",
    "person",
    "business",
    "review",
    "conversation",
    "help",
    "reel",
    "warning",
    "job_ad",
    "job_profile",
  ])
    assert.ok(
      sql
        .match(/support_request_subject_check\s+CHECK \(subject IN \(([^;]+)\)\);/)?.[1]
        ?.includes(`'${subject}'`),
      subject,
    );
  // Additive only: no table, column or row of an earlier migration is removed or rewritten, and
  // the erasure functions (in one of two bodies since 0101) are left as they are.
  assert.doesNotMatch(
    sql,
    /DROP (?:TABLE|COLUMN|FUNCTION|TRIGGER|INDEX)|^\s*(?:UPDATE|DELETE FROM) (?!job_)/im,
  );
  assert.doesNotMatch(sql, /FUNCTION erase_(?:account|business)_content/);
  assert.match(sql, /AFTER UPDATE OF erased_at ON auth_user/);
  assert.match(sql, /people_contact_blocked\(NEW\.user_id, ad_owner\)/);
  assert.match(sql, /UNIQUE \(ad_id, user_id\)/);
  assert.match(sql, /UNIQUE \(business_id, create_key\)/);
});
