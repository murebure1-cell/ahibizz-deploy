import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../src/lib/i18n/catalog";
import {
  findingKinds,
  moderationRuleIds,
  moderationRules,
  readAccountWarnings,
  readInspectionTasks,
  readModerationQueue,
  readOwnWarnings,
  readWarningResult,
  warningLimit,
  warningSources,
} from "../src/lib/moderation";
import { reportUrl, supportSubjects, supportTarget } from "../src/lib/support-requests";
import { AccountAccessError } from "../src/server/auth/accounts";
import { initials } from "../src/server/moderation/service";
import { moderationFailure } from "../src/server/moderation/transaction";
import {
  ModerationError,
  readAreas,
  readDay,
  readFindingRequest,
  readInspectionRequest,
  readReportRequest,
  readWarningRequest,
  refuse,
} from "../src/server/moderation/validation";
import {
  createInspectionHandler,
  createModerationAdminHandler,
  createModerationPublicHandler,
} from "../src/server/moderation-http";

const base = "https://ahibizz.example";
const business = "2f1c7a52-4d0a-4c3b-9a51-6f1d2b3c4d5e";
const other = "7a9e1b20-3c4d-4e5f-8a6b-7c8d9e0f1a2b";
const key = "0b6f2c1e-8d7a-4f3b-9c2d-1e0f9a8b7c6d";

test("the six rules, the limit and the labels are fixed and translated", () => {
  assert.deepEqual(moderationRuleIds, [
    "islamic_principles",
    "forbidden_offer",
    "meat_standard",
    "false_review",
    "inaccurate_data",
    "other",
  ]);
  assert.equal(warningLimit, 3);
  for (const label of [
    ...Object.values(moderationRules),
    ...Object.values(findingKinds),
    ...Object.values(warningSources),
    supportSubjects.warning,
  ])
    assert.ok(catalog[label], `missing translation: ${label}`);
});

test("inputs are checked as the tables check them", () => {
  assert.deepEqual(
    readReportRequest({
      businessId: business,
      rule: "meat_standard",
      details: "  Meso bez oznake porijekla.  ",
    }),
    { businessId: business, rule: "meat_standard", details: "Meso bez oznake porijekla." },
  );
  const refused = (action: () => unknown, code = "INVALID_REQUEST") =>
    assert.throws(action, (error) => error instanceof ModerationError && error.code === code);
  refused(() =>
    readReportRequest({ businessId: business, rule: "meat_standard", details: "kratko" }),
  );
  refused(() =>
    readReportRequest({ businessId: business, rule: "alcohol", details: "x".repeat(30) }),
  );
  refused(() =>
    readReportRequest({ businessId: business, rule: "other", details: "x".repeat(30), extra: 1 }),
  );
  refused(() => readReportRequest({ businessId: "nope", rule: "other", details: "x".repeat(30) }));
  refused(() =>
    readReportRequest({
      businessId: business,
      rule: "other",
      details: `ab\u0007${"x".repeat(30)}`,
    }),
  );
  // Counted as code points, like char_length: twenty emoji are twenty letters.
  assert.equal(
    readReportRequest({ businessId: business, rule: "other", details: "😀".repeat(20) }).details,
    "😀".repeat(20),
  );
  refused(() =>
    readReportRequest({ businessId: business, rule: "other", details: "😀".repeat(1001) }),
  );

  assert.deepEqual(readAreas([" Sarajevo ", "sarajevo", "Ilidža"]), ["Sarajevo", "Ilidža"]);
  refused(() => readAreas([]));
  refused(() => readAreas(Array.from({ length: 11 }, (_, i) => `Grad ${i}`)));
  refused(() => readAreas(["S"]));
  refused(() => readAreas(["Novi\nGrad"]));

  assert.equal(readDay("2026-12-03"), "2026-12-03");
  for (const day of ["2026-02-30", "2019-12-31", "03.12.2026", "2026-13-01"])
    refused(() => readDay(day), "VISIT_DATE_INVALID");
  assert.deepEqual(
    readFindingRequest({
      finding: "all_fine",
      observed: "Sve je bilo uredno.",
      visitedOn: "2026-12-01",
    }),
    { finding: "all_fine", observed: "Sve je bilo uredno.", visitedOn: "2026-12-01" },
  );
  refused(() =>
    readFindingRequest({
      finding: "maybe",
      observed: "Sve je bilo uredno.",
      visitedOn: "2026-12-01",
    }),
  );

  const inspection = readInspectionRequest({
    businessId: business,
    rule: "forbidden_offer",
    brief: "Provjeri ponudu pića u lokalu.",
    inspectorId: "inspector_1",
    idempotencyKey: key,
  });
  assert.equal(inspection.reportId, null);
  refused(() =>
    readInspectionRequest({
      businessId: business,
      rule: "forbidden_offer",
      brief: "kratko",
      inspectorId: "x",
      idempotencyKey: key,
    }),
  );

  const warning = {
    businessId: business,
    rule: "meat_standard",
    finding: "Meso bez oznake porijekla.",
    source: "administration",
    idempotencyKey: key,
  };
  assert.equal(readWarningRequest(warning).confirmSuspension, false);
  // "Inspektor" exactly when the inspection is named.
  refused(() => readWarningRequest({ ...warning, source: "inspector" }));
  refused(() => readWarningRequest({ ...warning, inspectionId: other }));
  assert.equal(
    readWarningRequest({ ...warning, source: "inspector", inspectionId: other }).inspectionId,
    other,
  );
  refused(() => readWarningRequest({ ...warning, confirmSuspension: "yes" }));
  refused(() => readWarningRequest({ ...warning, sequence: 3 }));
});

test("a warning can be taken to support by its owner", () => {
  assert.deepEqual(supportTarget("warning", business), { subject: "warning", reference: business });
  assert.equal(supportTarget("warning", "not-a-warning"), null);
  assert.equal(reportUrl("warning", business), `/prijavi-sadrzaj?vrsta=warning&oznaka=${business}`);
});

test("database refusals become codes only by known names", () => {
  const named = (message: string, constraint?: string) =>
    moderationFailure(Object.assign(new Error(message), { code: "23514", constraint }));
  assert.equal(named("business_warning_invalid").code, "WARNING_CONFLICT");
  assert.equal(named("x", "directory_business_suspended_hidden").code, "BUSINESS_SUSPENDED");
  assert.equal(named("inspector_account_invalid").code, "INSPECTOR_ACCOUNT_INVALID");
  const unknown = named("relation secret_table does not exist");
  assert.equal(unknown.status, 503);
  assert.equal(unknown.code, "MODERATION_UNAVAILABLE");
  assert.equal(initials("emir  primjerović hodžić"), "EP");
});

test("answers are read strictly", () => {
  const queue = readModerationQueue({
    state: "open",
    page: 0,
    hasMore: false,
    openCount: 2,
    operatorId: "admin_1",
    items: [
      {
        type: "report",
        id: key,
        businessId: business,
        businessTitle: "Studio",
        city: null,
        rule: "other",
        details: "Opis prijave je ovdje.",
        fromGuest: true,
        reporterName: null,
        status: "open",
        createdAt: "2026-11-30T10:00:00.000Z",
        decidedAt: null,
      },
      {
        type: "inspection",
        id: other,
        businessId: business,
        businessTitle: "Studio",
        city: "Sarajevo",
        rule: "meat_standard",
        brief: "Provjeri meso u vitrini.",
        status: "reported",
        inspectorName: "Inspektor Primjer",
        reportId: key,
        assignedAt: "2026-11-30T10:00:00.000Z",
        finding: "confirmed",
        observed: "Meso bez oznake.",
        visitedOn: "2026-12-01",
        reportedAt: "2026-12-01T10:00:00.000Z",
        images: 2,
        decidedAt: null,
      },
    ],
  });
  assert.equal(queue.items.length, 2);
  assert.throws(() =>
    readModerationQueue({ ...queue, items: [{ ...queue.items[0], rule: "alcohol" }] }),
  );
  assert.throws(() =>
    readModerationQueue({ ...queue, items: [{ ...queue.items[0], type: "review" }] }),
  );
  assert.deepEqual(readWarningResult({ id: key, sequence: 3, suspended: true }), {
    id: key,
    sequence: 3,
    suspended: true,
  });
  assert.throws(() => readWarningResult({ id: key, sequence: 4, suspended: true }));
  const own = readOwnWarnings({
    items: [
      {
        businessId: business,
        title: "Studio",
        suspended: false,
        count: 1,
        warnings: [
          {
            id: key,
            sequence: 1,
            rule: "meat_standard",
            finding: "Meso bez oznake.",
            issuedAt: "2026-11-30T10:00:00.000Z",
            checkedOn: "2026-11-29",
          },
        ],
      },
    ],
  });
  assert.equal(own[0]?.warnings[0]?.checkedOn, "2026-11-29");
  assert.throws(() =>
    readOwnWarnings({
      items: [{ ...own[0], warnings: [{ ...own[0]?.warnings[0], checkedOn: "29.11." }] }],
    }),
  );
  const tasks = readInspectionTasks({
    accountId: "inspector_1",
    items: [
      {
        id: key,
        businessTitle: "Studio",
        addressLine: null,
        city: "Sarajevo",
        rule: "other",
        brief: "Provjeri ponudu.",
        status: "assigned",
        assignedAt: "2026-11-30T10:00:00.000Z",
        finding: null,
        observed: null,
        visitedOn: null,
        images: [1, 3],
      },
    ],
  });
  assert.deepEqual(tasks.items[0]?.images, [1, 3]);
  assert.throws(() =>
    readInspectionTasks({ ...tasks, items: [{ ...tasks.items[0], status: "cancelled" }] }),
  );
  assert.throws(() =>
    readAccountWarnings({
      id: "u1",
      name: "Emir",
      initials: "E",
      approval: "approved",
      operatorId: "a1",
      businesses: [
        { id: business, title: "S", city: null, count: 4, suspended: true, warnings: [] },
      ],
    }),
  );
});

type Call = { name: string; args: unknown[] };
function fakeAdmin(calls: Call[], override: Record<string, (...args: unknown[]) => unknown> = {}) {
  const record =
    (name: string, value: unknown = { ok: true }) =>
    async (...args: unknown[]) => {
      calls.push({ name, args });
      if (override[name]) return override[name](...args);
      return value;
    };
  return {
    queue: record("queue", {}),
    dismissReport: record("dismissReport"),
    inspectors: record("inspectors", []),
    inspectorList: record("inspectorList", []),
    markInspector: record("markInspector"),
    unmarkInspector: record("unmarkInspector"),
    sendInspector: record("sendInspector", { id: key }),
    cancelInspection: record("cancelInspection"),
    closeInspection: record("closeInspection"),
    account: record("account", {}),
    warn: record("warn", { id: key, sequence: 1, suspended: false }),
    putWarningImage: async (...args: [unknown, unknown, unknown, () => Promise<Uint8Array>]) => {
      await args[3]();
      return record("putWarningImage", { slot: 1 })(...args);
    },
    image: record("image", { bytes: Buffer.from("RIFF"), mime: "image/webp" }),
    suspendAccount: record("suspendAccount", { suspended: true }),
  } as never;
}
function request(
  path: string,
  init: { method?: string; body?: BodyInit; headers?: Record<string, string> } = {},
) {
  return new Request(new URL(path, base), {
    method: init.method ?? "GET",
    headers: init.headers,
    body: init.body,
  });
}
const write = (extra: Record<string, string> = {}) => ({
  origin: base,
  "content-type": "application/json",
  "X-AhiBizz-Account-ID": "admin_1",
  ...extra,
});

test("administration endpoints: origin, operator, JSON and passthrough of the third warning", async () => {
  const calls: Call[] = [];
  const handler = createModerationAdminHandler({
    service: () =>
      fakeAdmin(calls, {
        warn: () => refuse(409, "SUSPENSION_CONFIRMATION_REQUIRED", { sequence: 3 }),
        account: () => {
          throw new AccountAccessError(403, "OWNER_REQUIRED");
        },
        inspectorList: () => {
          throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
        },
        queue: () => {
          throw new Error("connection to 10.0.0.1 refused");
        },
      }),
    baseURL: () => base,
  });
  const body = JSON.stringify({ businessId: business });
  const sent = (path: string, headers: Record<string, string>, method = "POST", payload = body) =>
    handler(request(`/api/admin/moderation${path}`, { method, headers, body: payload }));

  let response = await sent("/warnings", write({ origin: "https://other.example" }));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "INVALID_ORIGIN");
  response = await sent("/warnings", write({ "X-AhiBizz-Account-ID": "" }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "ACCOUNT_IDENTITY_CHANGED");
  response = await sent("/warnings", write({ "content-type": "text/plain" }));
  assert.equal(response.status, 415);
  response = await sent("/warnings", write(), "POST", '{"a":1,"a":2}');
  assert.equal(response.status, 400);
  response = await sent("/warnings", write());
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    sequence: 3,
    code: "SUSPENSION_CONFIRMATION_REQUIRED",
  });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  response = await sent(`/reports/${business}/dismiss`, write(), "POST", '{"x":1}');
  assert.equal(response.status, 400);
  response = await sent(`/inspectors/member_1`, write(), "PUT", '{"areas":["Tuzla"],"x":1}');
  assert.equal(response.status, 400);
  response = await sent(`/inspectors/member_1`, write(), "PUT", '{"areas":["Tuzla"]}');
  assert.equal(response.status, 200);
  assert.deepEqual(calls.at(-1)?.args.slice(1), ["member_1", ["Tuzla"]]);

  response = await handler(request(`/api/admin/moderation/accounts/user_1`));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "OWNER_REQUIRED");
  response = await handler(request(`/api/admin/moderation/inspectors/list`));
  assert.equal(response.status, 401);
  response = await handler(request(`/api/admin/moderation/queue?state=open`));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "MODERATION_UNAVAILABLE" });
  response = await handler(request(`/api/admin/moderation/queue?state=open&state=resolved`));
  assert.equal(response.status, 400);
  response = await handler(request(`/api/admin/moderation/queue?state=open&page=x`));
  assert.equal(response.status, 400);

  response = await handler(request(`/api/admin/moderation/images/warning/${key}/2`));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/webp");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("image uploads refuse a wrong type and more than 4 MB", async () => {
  const calls: Call[] = [];
  const handler = createModerationAdminHandler({
    service: () => fakeAdmin(calls),
    baseURL: () => base,
  });
  const path = `/api/admin/moderation/warnings/${key}/images/1`;
  const headers = (type: string) => ({ ...write(), "content-type": type });
  let response = await handler(
    request(path, { method: "PUT", headers: headers("image/gif"), body: new Uint8Array(10) }),
  );
  assert.equal(response.status, 415);
  response = await handler(
    request(path, {
      method: "PUT",
      headers: headers("image/jpeg"),
      body: new Uint8Array(4 * 1024 * 1024 + 1),
    }),
  );
  assert.equal(response.status, 413);
  response = await handler(
    request(`/api/admin/moderation/warnings/${key}/images/5`, {
      method: "PUT",
      headers: headers("image/jpeg"),
      body: new Uint8Array(10),
    }),
  );
  assert.equal(response.status, 404);
  assert.equal(calls.length, 0);
  response = await handler(
    request(path, { method: "PUT", headers: headers("image/png"), body: new Uint8Array(10) }),
  );
  assert.equal(response.status, 200);
  assert.equal(calls[0]?.name, "putWarningImage");
  // Whoever has no right to the upload is refused with the picture still unread.
  const unread = request(path, {
    method: "PUT",
    headers: headers("image/png"),
    body: new Uint8Array(10),
  });
  const refusing = {
    putWarningImage: async () => {
      throw new AccountAccessError(403, "OWNER_REQUIRED");
    },
  };
  response = await createModerationAdminHandler({
    service: () => refusing as never,
    baseURL: () => base,
  })(unread);
  assert.equal(response.status, 403);
  assert.equal(unread.bodyUsed, false);

  const inspection = createInspectionHandler({
    service: () =>
      ({
        tasks: async () => ({ accountId: "i1", items: [] }),
        task: async () => {
          throw new ModerationError(403, "INSPECTOR_REQUIRED");
        },
        putImage: async (_: Headers, __: string, slot: number, upload: () => Promise<unknown>) => {
          await upload();
          return { slot };
        },
        deleteImage: async () => ({ slot: 1 }),
        finding: async () => ({ status: "reported" }),
      }) as never,
    baseURL: () => base,
  });
  response = await inspection(
    request(`/api/inspection/tasks/${key}/images/1`, {
      method: "PUT",
      headers: { origin: base, "content-type": "application/pdf" },
      body: new Uint8Array(10),
    }),
  );
  assert.equal(response.status, 415);
  response = await inspection(request(`/api/inspection/tasks/${key}`));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "INSPECTOR_REQUIRED");
  response = await inspection(
    request(`/api/inspection/tasks/${key}/finding`, {
      method: "POST",
      headers: { origin: "https://other.example", "content-type": "application/json" },
      body: "{}",
    }),
  );
  assert.equal(response.status, 403);
});

test("a report is refused while the app is closed and nothing is stored", async () => {
  const submitted: unknown[] = [];
  let closed = true;
  const handler = createModerationPublicHandler({
    own: () => ({ own: async () => [] }),
    reports: () => ({
      submit: async (_headers: Headers, input: unknown, sender: string | null) => {
        submitted.push({ input, sender });
        return { sent: true as const };
      },
    }),
    baseURL: () => base,
    closed: () => closed,
    sender: () => "198.51.100.7",
  });
  const report = () =>
    handler(
      request("/api/moderation/reports", {
        method: "POST",
        headers: { origin: base, "content-type": "application/json" },
        body: JSON.stringify({ businessId: business, rule: "other", details: "x".repeat(30) }),
      }),
    );
  let response = await report();
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "APP_CLOSED");
  assert.equal(submitted.length, 0);
  closed = false;
  response = await report();
  assert.deepEqual(await response.json(), { sent: true });
  assert.equal((submitted[0] as { sender: string }).sender, "198.51.100.7");
  response = await handler(request("/api/moderation/own"));
  assert.deepEqual(await response.json(), { items: [] });
});
