import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { eraseAccountRows, forgetBillingTables } from "../src/server/account-erasure";
import type { AuthService } from "../src/server/auth/service";
import {
  createFcmSender,
  fcmAssertion,
  fcmRequest,
  readFcmConfiguration,
} from "../src/server/push/fcm";
import {
  applyNativePush,
  createNativePushHandler,
  readNativePushChange,
} from "../src/server/push/native";
import { dispatchDuePush, pushNotice } from "../src/server/push/worker";

// A key made here, for these tests only.
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privateKey = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const config = {
  projectId: "fixture-project",
  clientEmail: "push@fixture-project.iam.gserviceaccount.com",
  privateKey,
};
const token = `${"a".repeat(22)}:APA91b${"B_-9".repeat(30)}`;
const baseURL = "https://fixture.invalid";

test("only one of the three actions with a plausible FCM token is read", () => {
  for (const action of ["register", "unregister", "status"] as const)
    assert.deepEqual(readNativePushChange({ [action]: token }), { action, token });
  for (const refused of [
    null,
    [],
    {},
    { register: token, status: token },
    { subscribe: token },
    { register: 7 },
    { register: "short" },
    { register: `${token} ` },
    { register: `${token}/../x` },
    { register: "a".repeat(2049) },
  ])
    assert.equal(readNativePushChange(refused), null);
});

function database(state: { others?: number; present?: boolean } = {}) {
  const asked: { sql: string; values: unknown[] }[] = [];
  return {
    asked,
    async query(sql: string, values: unknown[] = []) {
      asked.push({ sql, values });
      if (sql.includes("count(*)")) return { rows: [{ n: state.others ?? 0 }], rowCount: 1 };
      if (sql.startsWith("SELECT 1 FROM native_push_device"))
        return {
          rows: state.present === false ? [] : [{}],
          rowCount: state.present === false ? 0 : 1,
        };
      return { rows: [], rowCount: 1 };
    },
  };
}

test("registering binds the token to this account and sign-in, and moves it from an account no longer on the phone", async () => {
  const db = database();
  assert.deepEqual(await applyNativePush(db as never, "u1", "s1", { action: "register", token }), {
    enabled: true,
  });
  const [cleared, counted, written, read] = db.asked;
  // Another account's row for this phone goes first, with whatever was queued for it.
  assert.match(
    cleared?.sql ?? "",
    /DELETE FROM native_push_device d WHERE \(d\.token=\$2 AND d\.user_id<>\$1 AND/,
  );
  assert.match(cleared?.sql ?? "", /"expiresAt"<=now\(\)/);
  assert.match(cleared?.sql ?? "", /AND NOT d\.session_id=ANY\(\$3::text\[\]\)/);
  assert.deepEqual(cleared?.values, ["u1", token, []]);
  assert.deepEqual(counted?.values, ["u1", token]);
  assert.match(
    written?.sql ?? "",
    /ON CONFLICT\(token,user_id\) DO UPDATE SET session_id=EXCLUDED\.session_id,enabled=true/,
  );
  assert.deepEqual(written?.values, [token, "u1", "s1"]);
  assert.deepEqual(read?.values, [token, "u1", "s1"]);
});

test("a thirteenth device is refused and nothing is written", async () => {
  const db = database({ others: 12 });
  await assert.rejects(
    applyNativePush(db as never, "u1", "s1", { action: "register", token }),
    (error) => (error as { code?: string; status?: number }).code === "TOO_MANY_DEVICES",
  );
  assert.ok(!db.asked.some((entry) => entry.sql.includes("INSERT")));
  // The phone's own row does not count against it, so registering again always works.
  assert.match(db.asked[1]?.sql ?? "", /user_id=\$1 AND token<>\$2/);
});

test("status only reads, and unregistering silences the phone for the accounts signed in on it", async () => {
  const absent = database({ present: false });
  assert.deepEqual(
    await applyNativePush(absent as never, "u1", "s1", { action: "status", token }),
    { enabled: false },
  );
  assert.equal(absent.asked.length, 1);
  assert.match(absent.asked[0]?.sql ?? "", /^SELECT 1 .* AND enabled$/);
  const db = database();
  assert.deepEqual(
    await applyNativePush(db as never, "u1", "s1", { action: "unregister", token }, ["s1", "s2"]),
    { enabled: false },
  );
  assert.deepEqual(db.asked, [
    {
      sql: "DELETE FROM native_push_device WHERE token=$1 AND (user_id=$2 OR session_id=ANY($3::text[]))",
      values: [token, "u1", ["s1", "s2"]],
    },
  ]);
});

test("the interface refuses before the database: wrong method, origin, type, account, body", async () => {
  let connected = 0;
  const handler = createNativePushHandler({
    auth: () =>
      ({
        api: {
          getSession: async () => ({
            user: { id: "u1" },
            session: { id: "s1", userId: "u1", token: "secret" },
          }),
        },
      }) as unknown as AuthService,
    baseURL: () => baseURL,
    pool: () =>
      ({
        connect: async () => {
          connected++;
          throw new Error("no database in this test");
        },
      }) as never,
  });
  const call = (init: { method?: string; headers?: Record<string, string>; body?: string }) =>
    handler(
      new Request(`${baseURL}/api/account/native-push`, {
        method: init.method ?? "POST",
        headers: {
          Origin: baseURL,
          "Content-Type": "application/json",
          "X-AhiBizz-Account-ID": "u1",
          ...init.headers,
        },
        ...(init.method === "GET"
          ? {}
          : { body: init.body ?? JSON.stringify({ register: token }) }),
      }),
    );
  const refused = async (response: Promise<Response>, status: number, code: string) => {
    const answer = await response;
    assert.equal(answer.status, status);
    assert.deepEqual(await answer.json(), { code });
    assert.equal(answer.headers.get("cache-control"), "private, no-store");
  };
  await refused(call({ method: "GET" }), 405, "METHOD_NOT_ALLOWED");
  await refused(call({ headers: { Origin: "https://elsewhere.invalid" } }), 403, "INVALID_ORIGIN");
  await refused(call({ headers: { "Content-Type": "text/plain" } }), 415, "INVALID_CONTENT_TYPE");
  await refused(
    call({ headers: { "X-AhiBizz-Account-ID": "u2" } }),
    401,
    "ACCOUNT_IDENTITY_CHANGED",
  );
  await refused(call({ body: JSON.stringify({ register: "short" }) }), 400, "INVALID_REQUEST");
  assert.equal(connected, 0);
  // A well-formed request is the first to reach the database.
  await refused(call({}), 503, "ACCOUNT_UNAVAILABLE");
  assert.equal(connected, 1);
});

test("without all three values native sending is off", () => {
  const env = {
    FCM_PROJECT_ID: config.projectId,
    FCM_CLIENT_EMAIL: config.clientEmail,
    FCM_PRIVATE_KEY: privateKey.replaceAll("\n", "\\n"),
  };
  // A key pasted on one line is read back with its line breaks.
  assert.deepEqual(readFcmConfiguration(env), config);
  assert.equal(readFcmConfiguration({}), null);
  for (const name of Object.keys(env))
    assert.equal(readFcmConfiguration({ ...env, [name]: " " }), null);
  assert.equal(readFcmConfiguration({ ...env, FCM_PROJECT_ID: "a/b" }), null);
});

function jobs(row: Record<string, unknown>) {
  const statements: { sql: string; values: unknown[] }[] = [];
  const pool = {
    async query(sql: string, values: unknown[] = []) {
      statements.push({ sql, values });
      if (sql.includes("FOR UPDATE SKIP LOCKED"))
        return { rows: [{ id: "job-1", kind: "message", device_id: null, attempts: 1 }] };
      if (sql.includes("FROM push_delivery q")) return { rows: [row] };
      return { rows: [], rowCount: 1 };
    },
  };
  return { pool: pool as never, statements };
}
const nativeRow = {
  token,
  native_id: "device-1",
  thread_id: "thread-1",
  activity_id: "activity-1",
};
const never = async () => {
  throw new Error("a native device is not sent a browser push");
};

test("an unconfigured server drops a native delivery without calling anyone", async () => {
  const { pool, statements } = jobs(nativeRow);
  assert.equal(await dispatchDuePush(pool, "no-reply@fixture.invalid", never as never, null), 1);
  assert.deepEqual(statements.at(-1), {
    sql: "DELETE FROM push_delivery WHERE id=$1 AND attempts=$2",
    values: ["job-1", 1],
  });
  assert.ok(!statements.some((entry) => entry.sql.includes("DELETE FROM native_push_device")));
});

test("a native delivery goes to FCM; an unregistered token removes the device, a busy service keeps the job", async () => {
  const sent: unknown[] = [];
  const outcome = async (answer: "accepted" | "unregistered" | "retry") => {
    const { pool, statements } = jobs(nativeRow);
    await dispatchDuePush(pool, "no-reply@fixture.invalid", never as never, async (to, payload) => {
      sent.push([to, payload]);
      return answer;
    });
    return statements.at(-1);
  };
  assert.match((await outcome("accepted"))?.sql ?? "", /^DELETE FROM push_delivery/);
  assert.deepEqual(sent[0], [
    token,
    { kind: "message", id: "job-1", activityId: "activity-1", threadId: "thread-1" },
  ]);
  assert.deepEqual(await outcome("unregistered"), {
    sql: "DELETE FROM native_push_device WHERE id=$1",
    values: ["device-1"],
  });
  // Left in the queue: the claim's one-minute delay is the wait before the next attempt.
  assert.match((await outcome("retry"))?.sql ?? "", /FROM push_delivery q/);
});

test("a friend request and its acceptance are named to the phone, and only while they still stand", async () => {
  for (const [action, about, words] of [
    ["request", "friend-request", "Imaš novi zahtjev za prijateljstvo."],
    ["accept", "friend-accepted", "Tvoj zahtjev za prijateljstvo je prihvaćen."],
  ] as const) {
    const sent: Parameters<typeof fcmRequest>[2][] = [];
    const { pool, statements } = jobs({
      token,
      native_id: "device-1",
      activity_id: "activity-1",
      connection_action: action,
    });
    await dispatchDuePush(
      pool,
      "no-reply@fixture.invalid",
      never as never,
      async (_to, payload) => {
        sent.push(payload);
        return "accepted";
      },
    );
    assert.equal(sent[0]?.about, about);
    assert.equal(sent[0]?.activityId, "activity-1");
    assert.equal(
      fcmRequest(config.projectId, token, sent[0] as never).body.message.data.message,
      words,
    );
    // The request must still be the connection's current state, and the pair not blocked.
    const read = statements.find((entry) => entry.sql.includes("FROM push_delivery q"))?.sql ?? "";
    assert.match(read, /activity\.kind<>'connection' OR EXISTS/);
    assert.match(read, /c\.version=activity\.version/);
    assert.match(read, /NOT people_contact_blocked\(c\.left_user_id,c\.right_user_id\)/);
  }
  // No name and no other text: the payload says only which sentence to show.
  assert.equal(
    fcmRequest(config.projectId, token, { kind: "activity", id: "job-3", about: "friend-request" })
      .body.message.data.title,
    "AhiBizz",
  );
});

test("the statement is signed with the service account's key and names only FCM", () => {
  const [head, claims, signature] = fcmAssertion(config, 1_800_000_000).split(".");
  const decode = (text = "") => JSON.parse(Buffer.from(text, "base64url").toString());
  assert.deepEqual(decode(head), { alg: "RS256", typ: "JWT" });
  assert.deepEqual(decode(claims), {
    iss: config.clientEmail,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: 1_800_000_000,
    exp: 1_800_003_600,
  });
  assert.ok(
    createVerify("RSA-SHA256")
      .update(`${head}.${claims}`)
      .verify(pair.publicKey, signature ?? "", "base64url"),
  );
});

test("the message carries the browser's generic words and where a tap leads, nothing else", () => {
  const payload = { kind: "message", id: "job-1", threadId: "thread-1" };
  assert.deepEqual(fcmRequest(config.projectId, token, payload), {
    url: "https://fcm.googleapis.com/v1/projects/fixture-project/messages:send",
    body: {
      message: {
        token,
        data: {
          title: "AhiBizz",
          message: "Imaš novu poruku.",
          channelId: "ahibizz-obavijesti",
          body: JSON.stringify(payload),
        },
        android: { priority: "HIGH", ttl: "86400s" },
      },
    },
  });
  assert.equal(
    fcmRequest(config.projectId, token, { kind: "activity", id: "job-2" }).body.message.data
      .message,
    "Imaš novu obavijest.",
  );
  // The same two sentences the service worker shows for a browser.
  const worker = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.ok(worker.includes('"Imaš novu obavijest." : "Imaš novu poruku."'));
});

test("one access token serves many sends; FCM's answers become outcomes", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const answers: Response[] = [];
  const send = createFcmSender(
    config,
    async (url, init) => {
      calls.push({ url, init });
      if (url === "https://oauth2.googleapis.com/token")
        return Response.json({ access_token: "access-fixture", expires_in: 3600 });
      return answers.shift() ?? Response.json({ name: "projects/fixture-project/messages/1" });
    },
    () => 1_800_000_000_000,
  );
  const payload = { kind: "activity", id: "job-1", activityId: "activity-1" };
  assert.equal(await send(token, payload), "accepted");
  assert.equal(calls.length, 2);
  const exchange = new URLSearchParams(String(calls[0]?.init.body));
  assert.equal(exchange.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  assert.equal(exchange.get("assertion"), fcmAssertion(config, 1_800_000_000));
  assert.equal(
    calls[1]?.url,
    "https://fcm.googleapis.com/v1/projects/fixture-project/messages:send",
  );
  assert.equal(new Headers(calls[1]?.init.headers).get("authorization"), "Bearer access-fixture");
  assert.deepEqual(
    JSON.parse(String(calls[1]?.init.body)),
    fcmRequest(config.projectId, token, payload).body,
  );

  const fault = (status: number, errorCode?: string) =>
    Response.json(
      { error: { code: status, details: errorCode ? [{ errorCode }] : [] } },
      { status },
    );
  answers.push(fault(404, "UNREGISTERED"), fault(404), fault(400, "INVALID_ARGUMENT"), fault(503));
  assert.equal(await send(token, payload), "unregistered");
  // A 404 that does not name the token (a wrong project) removes nothing.
  assert.equal(await send(token, payload), "failed");
  assert.equal(await send(token, payload), "failed");
  assert.equal(await send(token, payload), "retry");
  // Still the first access token: one exchange, five sends.
  assert.equal(calls.filter((call) => call.url.includes("oauth2")).length, 1);

  const refusedExchange = createFcmSender(config, async () => new Response("{}", { status: 400 }));
  assert.equal(await refusedExchange(token, payload), "retry");
  const offline = createFcmSender(config, async () => {
    throw new Error("offline");
  });
  assert.equal(await offline(token, payload), "retry");
});

test("erasing an account removes the phones it registered", async () => {
  forgetBillingTables();
  const statements: { sql: string; values: unknown[] }[] = [];
  await eraseAccountRows(
    {
      async query(sql: string, values: unknown[] = []) {
        statements.push({ sql, values });
        if (sql.includes("to_regclass")) return { rows: [{ present: false }], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      },
    } as never,
    { id: "member-1", email: "member@fixture.invalid" },
    "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11",
    "owner-1",
    null,
  );
  forgetBillingTables();
  assert.deepEqual(
    statements.find((entry) => entry.sql.includes("native_push_device")),
    { sql: "DELETE FROM native_push_device WHERE user_id=$1", values: ["member-1"] },
  );
  // And by the schema: the row goes with the account and with the sign-in that registered it.
  const migration = readFileSync(
    new URL("../db/migrations/0081_native_push_devices.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /user_id text NOT NULL REFERENCES auth_user\(id\) ON DELETE CASCADE/);
  assert.match(
    migration,
    /session_id text NOT NULL REFERENCES auth_session\(id\) ON DELETE CASCADE/,
  );
});

test("the phone shows the bell's title and sentence, and of a message only who writes", () => {
  const row = {
    id: "a1",
    version: 1,
    subjectId: "s1",
    businessId: "b1",
    subjectName: null,
    personId: null,
    startsAt: null,
    timezone: null,
    ownerSide: false,
    happenedAt: "",
    unread: true,
  };
  assert.deepEqual(
    pushNotice({ ...row, kind: "admin", action: "business", businessTitle: "Pekara Zrno" }),
    { title: "Nova djelatnost čeka pregled", text: "Pekara Zrno" },
  );
  assert.deepEqual(
    pushNotice({
      ...row,
      kind: "message",
      action: "message",
      businessTitle: null,
      personName: "Faruk",
      preview: "Tajna",
    }),
    { title: "Nova poruka", text: "Piše ti Faruk." },
  );
  assert.deepEqual(
    pushNotice({
      ...row,
      kind: "offer",
      action: "published",
      businessTitle: "Pekara Zrno",
      subjectName: "−20% na kolače",
    }),
    { title: "Nova akcija", text: "Pekara Zrno: −20% na kolače." },
  );
  const { message } = fcmRequest(config.projectId, token, {
    kind: "activity",
    id: "job-1",
    accountId: "u-admin",
    admin: "business",
    notice: { title: "Nova djelatnost čeka pregled", text: "Pekara Zrno" },
  }).body;
  assert.equal(message.data.title, "Nova djelatnost čeka pregled");
  assert.equal(message.data.message, "Pekara Zrno");
  assert.deepEqual(JSON.parse(message.data.body), {
    kind: "activity",
    id: "job-1",
    accountId: "u-admin",
    admin: "business",
  });
});
