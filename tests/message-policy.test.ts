import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { catalog } from "../src/lib/i18n/catalog";
import {
  MessagePolicyRequestError,
  type MessagePolicyView,
  messagePolicyError,
  messagePolicyNotice,
  messagePolicyPath,
  messagePolicyRequest,
  readMessagePolicy,
  shortPersonName,
} from "../src/lib/message-policy";
import { AccountAccessError } from "../src/server/auth/accounts";
import {
  createMessagePolicyHttpHandler,
  handleMessagePolicyRequest,
  type MessagePolicyService,
  readPolicyAction,
  readPolicyChange,
} from "../src/server/message-policy";

const when = "2026-11-21T09:00:00.000Z";
const view: MessagePolicyView = {
  policy: "allowed",
  allowed: [{ id: "fixture-amra", name: "Amra Begić", since: when }],
  allowedCount: 1,
  requests: [{ id: "fixture-nejra", name: "Nejra Hadžić", since: when }],
  requestCount: 1,
  friends: [{ id: "fixture-lejla", name: "Lejla Kadić" }],
  blockedCount: 2,
};

test("the answer about who may write is read whole or not at all", () => {
  assert.deepEqual(readMessagePolicy({ ...view, email: "never-return" }), view);
  assert.deepEqual(
    readMessagePolicy({
      ...view,
      allowed: [{ ...view.allowed[0], email: "never-return" }],
      allowedCount: 240,
    }),
    { ...view, allowedCount: 240 },
  );
  const empty = { ...view, policy: "everyone", allowed: [], allowedCount: 0, requests: [] };
  assert.deepEqual(readMessagePolicy({ ...empty, requestCount: 0, friends: [] }), {
    ...empty,
    requestCount: 0,
    friends: [],
  });
  for (const changes of [
    { policy: "declined" },
    { policy: undefined },
    { allowed: null },
    { allowed: [{ id: "fixture-amra", name: "Amra Begić" }] },
    { allowed: [{ ...view.allowed[0], since: "21. 11." }] },
    { allowed: [{ ...view.allowed[0], id: "../amra" }] },
    { allowed: [view.allowed[0], view.allowed[0]], allowedCount: 2 },
    { allowedCount: 0 },
    { requestCount: 0 },
    { requestCount: "1" },
    { blockedCount: -1 },
    { requests: [{ ...view.requests[0], name: "" }] },
    // A name may not smuggle a message into a request without text.
    { requests: [{ ...view.requests[0], name: "Nejra\nNazovi me na 061" }] },
    { requests: [{ ...view.requests[0], name: "x".repeat(61) }] },
    { friends: [{ id: "fixture-lejla" }] },
    { friends: Array.from({ length: 101 }, (_, i) => ({ id: `f${i}`, name: "Ime" })) },
  ])
    assert.throws(() => readMessagePolicy({ ...view, ...changes }), JSON.stringify(changes));
  for (const bad of [null, [], "allowed", 1]) assert.throws(() => readMessagePolicy(bad));
});

test("a name shown with a request is one short plain line", () => {
  assert.equal(shortPersonName("  Nejra   Hadžić "), "Nejra Hadžić");
  assert.equal(shortPersonName("Nejra\r\nNazovi\tme"), "Nejra Nazovi me");
  assert.equal(shortPersonName("‮evil⁦"), "evil");
  assert.equal(shortPersonName("ž".repeat(200)).length, 60);
  assert.equal([...shortPersonName(`${"a".repeat(59)}😀😀`)].length, 59);
  for (const empty of ["", "   ", "\u0000", null, 7, undefined])
    assert.equal(shortPersonName(empty), "Korisnik");
  assert.equal(shortPersonName(shortPersonName("Amra  Begić")), "Amra Begić");
});

test("every account sees who may write, with the options for sisters on or off", () => {
  const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  // Postavke > Privatnost: the row stands in "Poruke" with no condition before it.
  const settings = source("../src/components/account/AccountSettings.tsx");
  const messages = settings.slice(
    settings.indexOf('<RowGroup title={t("Poruke")}>'),
    settings.indexOf('title={t("Ko ti može pisati")}'),
  );
  assert.ok(messages.length > 0, "the row is in the group Poruke");
  assert.doesNotMatch(messages, /&&|benefits|\?\s*\(/);
  // …and nothing closes a condition after it.
  assert.match(
    settings,
    /href=\{messagePolicyPath\}\s*\/>\s*<ListRow title=\{t\("Blokirani korisnici"\)\}/,
  );
  // The screen draws the three choices right after the switch, whatever the switch says.
  const screen = source("../src/components/account/PrivacyScreens.tsx");
  const policy = screen.slice(screen.indexOf("export function MessagePolicyScreen"));
  const between = policy.slice(policy.indexOf("<Switch"), policy.indexOf('name="ko-moze-pisati"'));
  assert.ok(between.includes("<fieldset"), "the choice follows the switch");
  assert.doesNotMatch(between, /&&|\?\s*\(/);
  assert.equal(messagePolicyPath, "/nalog/ko-moze-pisati");
});

test("a change names one choice or one action and nothing else", () => {
  for (const policy of ["everyone", "allowed", "nobody"])
    assert.equal(readPolicyChange({ policy }), policy);
  for (const action of ["allow", "decline", "remove", "add"])
    assert.equal(readPolicyAction({ action }), action);
  for (const bad of [
    null,
    [],
    {},
    { policy: "declined" },
    { policy: true },
    { policy: "nobody", sistersBenefits: true },
    { action: "allow" },
    { message_policy: "nobody" },
  ])
    assert.throws(() => readPolicyChange(bad), { status: 400, code: "INVALID_REQUEST" });
  for (const bad of [
    null,
    {},
    { action: "block" },
    { action: "allow", status: "allowed" },
    { action: ["allow"] },
    { policy: "nobody" },
  ])
    assert.throws(() => readPolicyAction(bad), { status: 400, code: "INVALID_REQUEST" });
});

const baseURL = "https://message-policy-fixture.invalid";
function fixture(failure?: Error) {
  const calls: unknown[][] = [];
  const answer =
    (name: string) =>
    async (_headers: Headers, ...args: unknown[]) => {
      calls.push([name, ...args]);
      if (failure) throw failure;
      return view;
    };
  const service = {
    read: answer("read"),
    change: answer("change"),
    person: answer("person"),
  } as unknown as MessagePolicyService;
  const http = createMessagePolicyHttpHandler({ service, baseURL });
  const send = (
    method: string,
    path: string,
    body?: string,
    headers: Record<string, string> = {},
  ) =>
    http(
      new Request(new URL(path, baseURL), {
        method,
        headers: {
          cookie: "fixture-session=only",
          ...(body === undefined ? {} : { origin: baseURL, "content-type": "application/json" }),
          ...headers,
        },
        ...(body === undefined ? {} : { body }),
      }),
    );
  return { calls, send };
}

test("the endpoint reads, changes the choice and answers one person, each through its own verb", async () => {
  const f = fixture();
  let response = await f.send("GET", "/api/account/message-policy");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), view);
  response = await f.send("PATCH", "/api/account/message-policy", '{"policy":"nobody"}');
  assert.equal(response.status, 200);
  response = await f.send(
    "POST",
    "/api/account/message-policy/people/fixture-nejra",
    '{"action":"allow"}',
    { "content-type": "application/json; charset=utf-8" },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(f.calls, [
    ["read"],
    ["change", { policy: "nobody" }],
    ["person", "fixture-nejra", { action: "allow" }],
  ]);
});

test("wrong paths, verbs, origins, types and bodies never reach the service", async () => {
  const f = fixture();
  for (const [method, path, body, headers, status] of [
    ["GET", "/api/account/message-policy/people/fixture-nejra", undefined, {}, 404],
    ["GET", "/api/account/message-policy/people", undefined, {}, 404],
    ["GET", "/api/account/message-policy/requests", undefined, {}, 404],
    ["GET", "/api/account/message-policy?policy=nobody", undefined, {}, 400],
    ["POST", "/api/account/message-policy", '{"policy":"nobody"}', {}, 404],
    ["PUT", "/api/account/message-policy", '{"policy":"nobody"}', {}, 404],
    ["DELETE", "/api/account/message-policy/people/fixture-nejra", undefined, {}, 404],
    ["PATCH", "/api/account/message-policy/people/fixture-nejra", '{"action":"allow"}', {}, 404],
    ["POST", "/api/account/message-policy/people/..%2Fx", '{"action":"allow"}', {}, 404],
    [
      "PATCH",
      "/api/account/message-policy",
      '{"policy":"nobody"}',
      { origin: "https://untrusted.invalid" },
      403,
    ],
    [
      "PATCH",
      "/api/account/message-policy",
      '{"policy":"nobody"}',
      { "content-type": "text/plain" },
      415,
    ],
    ["PATCH", "/api/account/message-policy", "{", {}, 400],
    ["PATCH", "/api/account/message-policy", '{"policy":"nobody","policy":"everyone"}', {}, 400],
    ["PATCH", "/api/account/message-policy", JSON.stringify({ policy: "x".repeat(5000) }), {}, 413],
  ] as const) {
    const response = await f.send(method, path, body, headers);
    assert.equal(response.status, status, `${method} ${path}`);
  }
  assert.deepEqual(f.calls, []);
});

test("typed refusals keep their code and anything else fails closed", async () => {
  for (const error of [
    new AccountAccessError(401, "ACCOUNT_IDENTITY_CHANGED"),
    new AccountAccessError(409, "FRIENDSHIP_REQUIRED"),
    new AccountAccessError(409, "MESSAGE_REQUEST_GONE"),
  ]) {
    const response = await fixture(error).send(
      "POST",
      "/api/account/message-policy/people/fixture-nejra",
      '{"action":"add"}',
    );
    assert.equal(response.status, error.status);
    assert.deepEqual(await response.json(), { code: error.code });
  }
  const response = await fixture(new Error("private SQL details")).send(
    "GET",
    "/api/account/message-policy",
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "ACCOUNT_UNAVAILABLE" });
});

test("an unconfigured endpoint stays unavailable without a database", async (t) => {
  const prior = process.env.BETTER_AUTH_SECRET;
  delete process.env.BETTER_AUTH_SECRET;
  t.after(() => {
    if (prior === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = prior;
  });
  const response = await handleMessagePolicyRequest(
    new Request(`${baseURL}/api/account/message-policy`),
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "ACCOUNT_UNAVAILABLE" });
});

test("the browser sends the account, one change and reads back the whole state", async (t) => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  let answer: () => Response = () => Response.json(view);
  t.mock.method(
    globalThis,
    "fetch",
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return answer();
    },
  );
  assert.deepEqual(await messagePolicyRequest("fixture-self"), view);
  await messagePolicyRequest("fixture-self", { policy: "nobody" });
  await messagePolicyRequest("fixture-self", { personId: "fixture-nejra", action: "decline" });
  assert.deepEqual(
    calls.map(({ url, init }) => [init?.method, url, init?.body]),
    [
      ["GET", "/api/account/message-policy", undefined],
      ["PATCH", "/api/account/message-policy", '{"policy":"nobody"}'],
      ["POST", "/api/account/message-policy/people/fixture-nejra", '{"action":"decline"}'],
    ],
  );
  for (const { init } of calls) {
    assert.equal(new Headers(init?.headers).get("X-AhiBizz-Account-ID"), "fixture-self");
    assert.equal(init?.credentials, "same-origin");
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
  }
  const before = calls.length;
  await assert.rejects(messagePolicyRequest("../self"), MessagePolicyRequestError);
  await assert.rejects(
    messagePolicyRequest("fixture-self", { personId: "../../choices", action: "allow" }),
    MessagePolicyRequestError,
  );
  assert.equal(calls.length, before);
  answer = () => Response.json({ code: "FRIENDSHIP_REQUIRED" }, { status: 409 });
  await assert.rejects(
    messagePolicyRequest("fixture-self", { personId: "fixture-nejra", action: "add" }),
    (error) =>
      error instanceof MessagePolicyRequestError &&
      error.status === 409 &&
      error.code === "FRIENDSHIP_REQUIRED",
  );
  answer = () => Response.json({ ...view, policy: "declined" });
  await assert.rejects(messagePolicyRequest("fixture-self"), /invalid_message_policy/);
});

test("every line said about a change is in the catalog", () => {
  const lines = [
    messagePolicyError(new MessagePolicyRequestError(401, "AUTHENTICATION_REQUIRED")),
    messagePolicyError(new MessagePolicyRequestError(429, "")),
    messagePolicyError(new MessagePolicyRequestError(409, "FRIENDSHIP_REQUIRED")),
    messagePolicyError(new Error("offline")),
    ...(["allow", "decline", "remove", "add"] as const).map(messagePolicyNotice),
  ];
  assert.deepEqual(lines, [
    "Prijavi se ponovo.",
    "Previše zahtjeva. Pokušaj uskoro.",
    "Postavka nije sačuvana. Pokušaj ponovo.",
    "Postavka nije sačuvana. Pokušaj ponovo.",
    "Osoba je dodana među dopuštene.",
    "Zahtjev je odbijen.",
    "Osoba je uklonjena iz dopuštenih.",
    "Osoba je dodana među dopuštene.",
  ]);
  for (const line of lines) assert.ok(catalog[line], line);
});
