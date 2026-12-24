import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import type { SocialPost } from "../src/lib/social-posts";
import type { OwnQuestion } from "../src/lib/support-requests";
import { AccountAccessError } from "../src/server/auth/accounts";
import type { AuthService } from "../src/server/auth/service";
import { createOwnQuestionsHandler } from "../src/server/own-questions-http";
import { createSocialPosts } from "../src/server/social-posts";
import { createSocialPostsHandler } from "../src/server/social-posts-http";

const baseURL = "https://fixture.invalid";
const id = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";
const question: OwnQuestion = {
  id,
  reference: `nalog--${id}`,
  details: "Ne stiže mi email.",
  answer: "Provjeri neželjenu poštu.",
  askedAt: new Date("2026-12-20T10:00:00Z"),
  closedAt: new Date("2026-12-21T10:00:00Z"),
};
const post: SocialPost = {
  id,
  businessId: id,
  business: "Pekara Sunce",
  owner: "Amra",
  body: "Svježi somun.",
  status: "waiting",
  link: null,
  createdAt: "2026-12-20T10:00:00.000Z",
  publishedAt: null,
  image: null,
};

const authFor = (signedIn: boolean) =>
  ({
    api: {
      getSession: async () =>
        signedIn
          ? { user: { id: "u1" }, session: { id: "s1", userId: "u1", token: "secret" } }
          : null,
    },
  }) as unknown as AuthService;

function fixture(options: { signedIn?: boolean; fail?: Error; missing?: boolean } = {}) {
  const calls: unknown[][] = [];
  const ran = (headers: Headers, ...input: unknown[]) => {
    if (options.fail) throw options.fail;
    calls.push([headers.get("X-AhiBizz-Account-ID"), ...input]);
  };
  const shared = { auth: () => authFor(options.signedIn !== false), baseURL: () => baseURL };
  const questions = createOwnQuestionsHandler({
    ...shared,
    service: () =>
      options.missing
        ? null
        : {
            own: async (headers) => {
              ran(headers, "own");
              return [question];
            },
          },
  });
  const marketing = createSocialPostsHandler({
    ...shared,
    service: () =>
      options.missing
        ? null
        : {
            own: async (headers) => {
              ran(headers, "own");
              return { accountId: "u1", perMonth: 1, posts: [post] };
            },
            decide: async (headers, ...input) => ran(headers, ...input),
          },
  });
  return { questions, marketing, calls };
}

type Call = {
  body?: unknown;
  account?: string | null;
  origin?: string | null;
  type?: string;
  query?: string;
};

function call(http: (request: Request) => Promise<Response>, method: string, init: Call = {}) {
  const headers = new Headers({ Cookie: "session=fixture" });
  const account = init.account === undefined ? "u1" : init.account;
  if (account !== null) headers.set("X-AhiBizz-Account-ID", account);
  const origin = init.origin === undefined ? baseURL : init.origin;
  if (origin !== null) headers.set("Origin", origin);
  const body = init.body === undefined ? undefined : JSON.stringify(init.body);
  if (body !== undefined) headers.set("Content-Type", init.type ?? "application/json");
  return http(
    new Request(`${baseURL}/api/account/x${init.query ?? ""}`, { method, headers, body }),
  );
}

async function refused(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  assert.deepEqual(await response.json(), { code });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
}

test("the app reads the account's own questions with their answers", async () => {
  const { questions, calls } = fixture();
  const response = await call(questions, "GET");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), {
    questions: [
      {
        ...question,
        askedAt: "2026-12-20T10:00:00.000Z",
        closedAt: "2026-12-21T10:00:00.000Z",
      },
    ],
  });
  assert.deepEqual(calls, [["u1", "own"]]);
  await refused(await call(questions, "POST", { body: {} }), 405, "METHOD_NOT_ALLOWED");
});

test("the app reads the posts and sends the owner's decision as it was made", async () => {
  const { marketing, calls } = fixture();
  const response = await call(marketing, "GET");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { accountId: "u1", perMonth: 1, posts: [post] });
  const approved = await call(marketing, "POST", { body: { id, approve: true, text: "Novi." } });
  assert.equal(approved.status, 200);
  assert.deepEqual(await approved.json(), { decided: true });
  assert.equal((await call(marketing, "POST", { body: { id, approve: false } })).status, 200);
  // The longest text there is, in letters of three bytes, still fits in the request.
  const long = "€".repeat(1000);
  assert.equal(
    (await call(marketing, "POST", { body: { id, approve: true, text: long } })).status,
    200,
  );
  assert.deepEqual(calls, [
    ["u1", "own"],
    ["u1", id, true, "Novi."],
    ["u1", id, false, undefined],
    ["u1", id, true, long],
  ]);
});

test("both answer only the signed-in account the screen was showing", async () => {
  const { questions, marketing, calls } = fixture();
  const decision = { id, approve: false };
  for (const account of ["u2", null]) {
    await refused(await call(questions, "GET", { account }), 401, "ACCOUNT_IDENTITY_CHANGED");
    await refused(await call(marketing, "GET", { account }), 401, "ACCOUNT_IDENTITY_CHANGED");
    await refused(
      await call(marketing, "POST", { account, body: decision }),
      401,
      "ACCOUNT_IDENTITY_CHANGED",
    );
  }
  const guest = fixture({ signedIn: false });
  await refused(await call(guest.questions, "GET"), 401, "AUTHENTICATION_REQUIRED");
  await refused(await call(guest.marketing, "GET"), 401, "AUTHENTICATION_REQUIRED");
  await refused(
    await call(guest.marketing, "POST", { body: decision }),
    401,
    "AUTHENTICATION_REQUIRED",
  );
  await refused(await call(questions, "GET", { query: "?account=u2" }), 400, "INVALID_REQUEST");
  await refused(await call(marketing, "GET", { query: "?account=u2" }), 400, "INVALID_REQUEST");
  assert.deepEqual([...calls, ...guest.calls], []);
});

test("a decision comes from this site, as JSON, whole and with nothing more", async () => {
  const { marketing, calls } = fixture();
  const good = { id, approve: true, text: "Tekst." };
  for (const origin of ["https://untrusted.invalid", null])
    await refused(await call(marketing, "POST", { body: good, origin }), 403, "INVALID_ORIGIN");
  await refused(
    await call(marketing, "POST", { body: good, type: "text/plain" }),
    415,
    "INVALID_CONTENT_TYPE",
  );
  for (const body of [
    {},
    { id, approve: true },
    { id, text: "Tekst." },
    { ...good, approve: "true" },
    { ...good, account: "u2" },
    { ...good, approve: false },
    [good],
    null,
  ])
    await refused(await call(marketing, "POST", { body }), 400, "INVALID_REQUEST");
  await refused(
    await call(marketing, "POST", { body: { ...good, text: "x".repeat(5000) } }),
    413,
    "REQUEST_TOO_LARGE",
  );
  await refused(await call(marketing, "DELETE"), 405, "METHOD_NOT_ALLOWED");
  assert.deepEqual(calls, []);
});

test("the service's refusals keep their code; anything unexpected is only unavailable", async () => {
  const body = { id, approve: false };
  const decided = fixture({ fail: new AccountAccessError(409, "POST_DECIDED") });
  await refused(await call(decided.marketing, "POST", { body }), 409, "POST_DECIDED");
  for (const { questions, marketing } of [
    fixture({ missing: true }),
    fixture({ fail: new Error("relation support_request") }),
  ]) {
    await refused(await call(questions, "GET"), 503, "ACCOUNT_UNAVAILABLE");
    await refused(await call(marketing, "GET"), 503, "ACCOUNT_UNAVAILABLE");
    await refused(await call(marketing, "POST", { body }), 503, "ACCOUNT_UNAVAILABLE");
  }
});

test("a wrong id or text is refused by the service before it reaches the database", async () => {
  const pool = {
    connect: () => assert.fail("the database was asked"),
    query: () => assert.fail("the database was asked"),
  } as unknown as Pool;
  const auth = authFor(true);
  const http = createSocialPostsHandler({
    auth: () => auth,
    baseURL: () => baseURL,
    service: () => createSocialPosts(auth, pool),
  });
  for (const body of [
    { id: "nije-id", approve: false },
    { id: 5, approve: false },
    { id, approve: true, text: "  " },
    { id, approve: true, text: 5 },
    { id, approve: true, text: "x".repeat(1001) },
    { id, approve: true, text: "a\u0000b" },
  ])
    await refused(await call(http, "POST", { body }), 400, "INVALID_POST");
});
