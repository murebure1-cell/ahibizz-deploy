import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../src/lib/i18n/catalog";
import { readModerationQueue } from "../src/lib/moderation";
import {
  createReviewReportsAdminApi,
  createReviewReportsApi,
  type ReviewReportItem,
  ReviewsClientError,
  readOwnReviewReports,
  readReviewReportPage,
  reviewReportReason,
  reviewReportReasonIds,
  reviewReportReasons,
} from "../src/lib/reviews";
import { moderationFailure } from "../src/server/moderation/transaction";
import { ModerationError } from "../src/server/moderation/validation";
import { createReviewReportsAdminHandler } from "../src/server/moderation-http";
import type { ReviewsService } from "../src/server/reviews";
import {
  readKeepRequest,
  readRemoveRequest,
  readReviewInspectionRequest,
  readReviewReportRequest,
  readReviewReportState,
} from "../src/server/reviews/reports";
import { createReviewsHttpHandler } from "../src/server/reviews-http";

const baseURL = "https://review-report-fixture.invalid";
const review = "00000000-0000-4000-8000-0000000000a1";
const business = "00000000-0000-4000-8000-0000000000b1";
const report = "00000000-0000-4000-8000-0000000000c1";
const key = "00000000-0000-4000-8000-0000000000d1";

function refusal(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof ModerationError) return `${error.status}:${error.code}`;
    throw error;
  }
  return "accepted";
}

test("the four reasons of a review report are fixed and translated once", () => {
  assert.deepEqual(reviewReportReasonIds, ["no_such_guest", "inaccurate", "insult", "competitor"]);
  assert.deepEqual(Object.values(reviewReportReasons), [
    "Nismo imali ovog gosta",
    "Netačni podaci",
    "Uvreda",
    "Konkurencija",
  ]);
  for (const label of Object.values(reviewReportReasons)) {
    const row = catalog[label];
    assert.ok(row, label);
    assert.ok(row.en && row.de && row.ar && row.tr, label);
  }
  assert.equal(reviewReportReason("insult"), true);
  assert.equal(reviewReportReason("toString"), false);
  assert.equal(reviewReportReason("false_review"), false);
});

test("the owner's report is validated as the table wants it", () => {
  const valid = {
    reason: "no_such_guest",
    explanation: "  Tog dana smo bili zatvoreni.  ",
    idempotencyKey: key,
  };
  assert.deepEqual(readReviewReportRequest(valid), {
    reason: "no_such_guest",
    explanation: "Tog dana smo bili zatvoreni.",
    requestId: key,
  });
  assert.equal(
    refusal(() => readReviewReportRequest({ ...valid, reason: "spam" })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readReviewReportRequest({ ...valid, explanation: "kratko" })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readReviewReportRequest({ ...valid, explanation: "x".repeat(801) })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readReviewReportRequest({ ...valid, explanation: "Zatvoreni\u0007 tog dana" })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readReviewReportRequest({ ...valid, extra: 1 })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readReviewReportRequest({ reason: "insult", explanation: valid.explanation })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readReviewReportRequest({ ...valid, idempotencyKey: "x" })),
    "400:INVALID_REQUEST",
  );
  // Counted in code points, as char_length counts.
  assert.equal(
    readReviewReportRequest({ ...valid, explanation: "😀".repeat(800) }).explanation.length,
    1600,
  );
});

test("removing needs a reason of 2 to 500 letters; keeping takes an optional note", () => {
  assert.deepEqual(readRemoveRequest({ reason: " Lažna. " }), { reason: "Lažna." });
  assert.equal(
    refusal(() => readRemoveRequest({ reason: "x" })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readRemoveRequest({ reason: "x".repeat(501) })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readRemoveRequest({})),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readRemoveRequest({ reason: "Lažna", note: "x" })),
    "400:INVALID_REQUEST",
  );
  assert.deepEqual(readKeepRequest({}), { note: null });
  assert.deepEqual(readKeepRequest({ note: null }), { note: null });
  assert.deepEqual(readKeepRequest({ note: " Gost je bio. " }), { note: "Gost je bio." });
  assert.equal(
    refusal(() => readKeepRequest({ note: "x" })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readKeepRequest({ reason: "Gost je bio" })),
    "400:INVALID_REQUEST",
  );
  assert.equal(readReviewReportState("open"), "open");
  assert.equal(
    refusal(() => readReviewReportState("all")),
    "400:INVALID_REQUEST",
  );
});

test("an inspection from a review report follows the rules of every inspection", () => {
  const valid = {
    rule: "meat_standard",
    brief: "Provjeri porijeklo mesa.",
    inspectorId: "inspector_1",
    idempotencyKey: key,
  };
  assert.deepEqual(readReviewInspectionRequest(valid), {
    rule: "meat_standard",
    brief: "Provjeri porijeklo mesa.",
    inspectorId: "inspector_1",
    requestId: key,
  });
  assert.equal(
    refusal(() => readReviewInspectionRequest({ ...valid, rule: "x" })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readReviewInspectionRequest({ ...valid, brief: "kratko" })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readReviewInspectionRequest({ ...valid, inspectorId: "a/b" })),
    "400:INVALID_REQUEST",
  );
  assert.equal(
    refusal(() => readReviewInspectionRequest({ ...valid, businessId: business })),
    "400:INVALID_REQUEST",
  );
});

test("the one-open-report and request-key constraints answer known codes", () => {
  const active = moderationFailure({ constraint: "business_review_report_active" });
  assert.equal(active.status, 409);
  assert.equal(active.code, "REPORT_EXISTS");
  const repeated = moderationFailure({ constraint: "business_review_report_request_id_key" });
  assert.equal(repeated.code, "IDEMPOTENCY_CONFLICT");
  assert.equal(moderationFailure({ constraint: "something_else" }).code, "MODERATION_UNAVAILABLE");
});

const item: ReviewReportItem = {
  id: report,
  reviewId: review,
  businessId: business,
  businessTitle: "Salon Primjer",
  city: "Sarajevo",
  rating: 1,
  text: "Najgore mjesto u gradu, sve prljavo.",
  authorName: "Mirza Primjer",
  authorKind: "guest-confirmed",
  withProof: false,
  hasProof: true,
  reviewHidden: false,
  reason: "no_such_guest",
  explanation: "Tog dana smo bili zatvoreni.",
  images: 1,
  status: "inspecting",
  createdAt: "2026-11-30T10:00:00.000Z",
  decidedAt: null,
  decisionNote: null,
  inspection: { id: key, status: "assigned", finding: null, visitedOn: null },
};

test("the readers accept the answers and refuse anything else", () => {
  assert.deepEqual(
    readOwnReviewReports({ accountId: "owner_1", items: [{ reviewId: review, status: "open" }] }),
    { accountId: "owner_1", items: [{ reviewId: review, status: "open" }] },
  );
  assert.throws(() =>
    readOwnReviewReports({
      accountId: "owner_1",
      items: [{ reviewId: review, status: "dismissed" }],
    }),
  );
  const page = {
    state: "open",
    page: 0,
    hasMore: false,
    openCount: 1,
    items: [item],
    operatorId: "admin_1",
  };
  assert.deepEqual(readReviewReportPage(page), page);
  for (const broken of [
    { ...item, reason: "spam" },
    { ...item, images: 2 },
    { ...item, authorKind: "anonymous" },
    { ...item, status: "warned" },
    { ...item, inspection: { ...item.inspection, finding: "maybe" } },
    { ...item, explanation: "" },
  ])
    assert.throws(() => readReviewReportPage({ ...page, items: [broken] }));
  assert.throws(() => readReviewReportPage({ ...page, items: Array(31).fill(item) }));
  // The guest's address never belongs to the answer; an unknown key is not copied.
  const read = readReviewReportPage({ ...page, items: [{ ...item, email: "x@example.invalid" }] });
  assert.equal("email" in (read.items[0] as object), false);
});

test("the moderation queue lists an open review report read-only", () => {
  const queue = readModerationQueue({
    state: "open",
    page: 0,
    hasMore: false,
    openCount: 1,
    operatorId: "admin_1",
    items: [
      {
        type: "review-report",
        id: report,
        businessId: business,
        businessTitle: "Kafić Primjer",
        city: null,
        rule: "false_review",
        reason: "competitor",
        explanation: "Recenziju je napisao susjedni kafić.",
        status: "open",
        createdAt: "2026-11-27T09:00:00.000Z",
      },
    ],
  });
  assert.equal(queue.items[0]?.type, "review-report");
  const base = {
    type: "review-report",
    id: report,
    businessId: business,
    businessTitle: "Kafić Primjer",
    city: null,
    rule: "false_review",
    reason: "competitor",
    explanation: "Recenziju je napisao susjedni kafić.",
    status: "open",
    createdAt: "2026-11-27T09:00:00.000Z",
  };
  for (const broken of [
    { ...base, rule: "other" },
    { ...base, reason: "spam" },
    { ...base, status: "inspecting" },
  ])
    assert.throws(() =>
      readModerationQueue({
        state: "open",
        page: 0,
        hasMore: false,
        openCount: 1,
        operatorId: "admin_1",
        items: [broken],
      }),
    );
});

function owner() {
  const calls: string[] = [];
  const service = {
    authenticate: async () => ({ id: "owner_1" }),
  } as unknown as ReviewsService;
  const reports = {
    report: async (_headers: Headers, target: unknown, body: unknown) => {
      calls.push(`report:${String(target)}:${JSON.stringify(body)}`);
      if ((body as { reason?: string }).reason === "insult")
        throw new ModerationError(409, "REPORT_EXISTS", { id: report });
      return { id: report };
    },
    putImage: async (_headers: Headers, target: unknown, upload: () => Promise<Uint8Array>) => {
      calls.push(`image:${String(target)}:${(await upload()).byteLength}`);
      return { stored: true as const };
    },
    own: async (_headers: Headers, target: unknown) => {
      calls.push(`own:${String(target)}`);
      return { accountId: "owner_1", items: [] };
    },
  };
  const http = createReviewsHttpHandler({ service, baseURL, reports });
  const send = (method: string, path: string, init: RequestInit = {}) =>
    http(new Request(`${baseURL}${path}`, { method, ...init }));
  return { calls, send };
}
const jsonHeaders = { origin: baseURL, "content-type": "application/json" };

test("the owner's report endpoints: origin, type, methods and the open report's id", async () => {
  const { calls, send } = owner();
  const body = JSON.stringify({
    reason: "inaccurate",
    explanation: "Nije tačno.",
    idempotencyKey: key,
  });
  let response = await send("POST", `/api/reviews/${review}/report`, {
    headers: jsonHeaders,
    body,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { id: report });
  assert.equal(response.headers.get("cache-control"), "no-store");
  response = await send("POST", `/api/reviews/${review}/report`, {
    headers: { ...jsonHeaders, origin: "https://elsewhere.invalid" },
    body,
  });
  assert.equal(response.status, 403);
  response = await send("POST", `/api/reviews/${review}/report`, {
    headers: { origin: baseURL, "content-type": "text/plain" },
    body,
  });
  assert.equal(response.status, 415);
  response = await send("POST", `/api/reviews/${review}/report?x=1`, {
    headers: jsonHeaders,
    body,
  });
  assert.equal(response.status, 400);
  response = await send("GET", `/api/reviews/${review}/report`);
  assert.equal(response.status, 404);
  response = await send("POST", `/api/reviews/${review}/report`, {
    headers: jsonHeaders,
    body: '{"reason":"insult","reason":"insult"}',
  });
  assert.equal(response.status, 400);
  response = await send("POST", `/api/reviews/${review}/report`, {
    headers: jsonHeaders,
    body: JSON.stringify({ reason: "insult", explanation: "Uvreda je to.", idempotencyKey: key }),
  });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { id: report, code: "REPORT_EXISTS" });
  response = await send("GET", `/api/reviews/businesses/${business}/reports/own`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { accountId: "owner_1", items: [] });
  response = await send("POST", `/api/reviews/businesses/${business}/reports/own`, {
    headers: jsonHeaders,
    body: "{}",
  });
  assert.equal(response.status, 404);
  assert.equal(calls.filter((call) => call.startsWith("report:")).length, 2);
});

test("the owner's attachment is a raw image of at most 4 MB from this site", async () => {
  const { calls, send } = owner();
  const path = `/api/reviews/reports/${report}/image`;
  let response = await send("PUT", path, {
    headers: { origin: baseURL, "content-type": "image/png" },
    body: new Uint8Array([1, 2, 3]),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [`image:${report}:3`]);
  response = await send("PUT", path, {
    headers: { origin: baseURL, "content-type": "image/gif" },
    body: new Uint8Array([1]),
  });
  assert.equal(response.status, 415);
  response = await send("PUT", path, {
    headers: { origin: baseURL, "content-type": "image/jpeg" },
    body: new Uint8Array(4 * 1024 * 1024 + 1),
  });
  assert.equal(response.status, 413);
  response = await send("PUT", path, {
    headers: { origin: "https://elsewhere.invalid", "content-type": "image/png" },
    body: new Uint8Array([1]),
  });
  assert.equal(response.status, 403);
  response = await send("POST", path, { headers: jsonHeaders, body: "{}" });
  assert.equal(response.status, 404);
  assert.equal(calls.length, 1);
});

test("without the review report service the owner's endpoints are unavailable", async () => {
  const http = createReviewsHttpHandler({
    service: {} as unknown as ReviewsService,
    baseURL,
  });
  const response = await http(
    new Request(`${baseURL}/api/reviews/businesses/${business}/reports/own`),
  );
  assert.equal(response.status, 503);
});

function admin() {
  const calls: string[] = [];
  const service = {
    list: async (_headers: Headers, state: unknown, page: number) => {
      calls.push(`list:${String(state)}:${page}`);
      return { state, page, hasMore: false, openCount: 0, items: [], operatorId: "admin_1" };
    },
    image: async (_headers: Headers, id: unknown) => {
      calls.push(`image:${String(id)}`);
      return { bytes: Buffer.from([1, 2]), mime: "image/webp" };
    },
    remove: async (_headers: Headers, id: unknown, body: unknown) => {
      calls.push(`remove:${String(id)}:${JSON.stringify(body)}`);
      return { status: "removed" as const };
    },
    keep: async (_headers: Headers, id: unknown, body: unknown) => {
      calls.push(`keep:${String(id)}:${JSON.stringify(body)}`);
      return { status: "kept" as const };
    },
    inspect: async (_headers: Headers, id: unknown) => {
      calls.push(`inspect:${String(id)}`);
      throw new ModerationError(409, "INSPECTOR_UNAVAILABLE");
    },
  };
  const http = createReviewReportsAdminHandler({
    service: () => service as never,
    baseURL: () => baseURL,
  });
  const send = (method: string, path: string, init: RequestInit = {}) =>
    http(new Request(`${baseURL}/api/admin/review-reports${path}`, { method, ...init }));
  return { calls, send };
}
const operatorHeaders = { ...jsonHeaders, "X-AhiBizz-Account-ID": "admin_1" };

test("the administration's list, attachment and decisions", async () => {
  const { calls, send } = admin();
  let response = await send("GET", "?state=resolved&page=2");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  response = await send("GET", "");
  assert.equal(response.status, 200);
  assert.equal((await send("GET", "?state=open&state=open")).status, 400);
  assert.equal((await send("GET", "?page=-1")).status, 400);
  assert.equal((await send("GET", "?other=1")).status, 400);
  response = await send("GET", `/${report}/image`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/webp");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal((await send("GET", `/${report}/image?x=1`)).status, 400);
  assert.equal((await send("GET", "/not-a-report/image")).status, 404);
  response = await send("POST", `/${report}/remove`, {
    headers: operatorHeaders,
    body: JSON.stringify({ reason: "Lažna recenzija." }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "removed" });
  response = await send("POST", `/${report}/keep`, { headers: operatorHeaders, body: "{}" });
  assert.equal(response.status, 200);
  response = await send("POST", `/${report}/inspect`, { headers: operatorHeaders, body: "{}" });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { code: "INSPECTOR_UNAVAILABLE" });
  assert.deepEqual(calls, [
    "list:resolved:2",
    "list:null:0",
    `image:${report}`,
    `remove:${report}:{"reason":"Lažna recenzija."}`,
    `keep:${report}:{}`,
    `inspect:${report}`,
  ]);
});

test("an administration write needs this site, JSON and the operator who saw the page", async () => {
  const { calls, send } = admin();
  const path = `/${report}/remove`;
  const body = JSON.stringify({ reason: "Lažna recenzija." });
  assert.equal(
    (
      await send("POST", path, {
        headers: { ...operatorHeaders, origin: "https://x.invalid" },
        body,
      })
    ).status,
    403,
  );
  assert.equal((await send("POST", path, { headers: jsonHeaders, body })).status, 401);
  assert.equal(
    (
      await send("POST", path, {
        headers: { ...operatorHeaders, "content-type": "text/plain" },
        body,
      })
    ).status,
    415,
  );
  assert.equal((await send("POST", `${path}?x=1`, { headers: operatorHeaders, body })).status, 400);
  assert.equal((await send("PUT", path, { headers: operatorHeaders, body })).status, 404);
  assert.equal(
    (await send("POST", `/${report}/delete`, { headers: operatorHeaders, body })).status,
    404,
  );
  assert.equal(
    (await send("POST", path, { headers: operatorHeaders, body: "x".repeat(20000) })).status,
    413,
  );
  assert.deepEqual(calls, []);
});

test("the browser clients call the endpoints and keep the server's code", async () => {
  const seen: { url: string; method: string; headers: Record<string, string>; body: unknown }[] =
    [];
  const fetcher = (async (url: string, init: RequestInit) => {
    seen.push({
      url,
      method: init.method ?? "GET",
      headers: init.headers as Record<string, string>,
      body: init.body,
    });
    if (url.endsWith("/report"))
      return Response.json({ code: "REPORT_EXISTS", id: report }, { status: 409 });
    if (url.includes("/reports/own")) return Response.json({ accountId: "owner_1", items: [] });
    if (url.includes("/inspect")) return Response.json({ id: key });
    if (url.startsWith("/api/admin/review-reports?"))
      return Response.json({
        state: "open",
        page: 0,
        hasMore: false,
        openCount: 0,
        items: [],
        operatorId: "admin_1",
      });
    return Response.json({ stored: true });
  }) as typeof fetch;
  const owner = createReviewReportsApi(fetcher);
  await assert.rejects(
    owner.report(
      review,
      { reason: "insult", explanation: "Uvreda je to.", idempotencyKey: key },
      "owner_1",
    ),
    (error: unknown) =>
      error instanceof ReviewsClientError && error.code === "REPORT_EXISTS" && error.status === 409,
  );
  assert.deepEqual(await owner.own(business), { accountId: "owner_1", items: [] });
  await owner.image(report, new Blob([new Uint8Array([1])], { type: "image/png" }), "owner_1");
  assert.equal(seen[0]?.url, `/api/reviews/${review}/report`);
  assert.equal(seen[0]?.headers["X-AhiBizz-Account-ID"], "owner_1");
  assert.equal(seen[2]?.url, `/api/reviews/reports/${report}/image`);
  assert.equal(seen[2]?.headers["Content-Type"], "image/png");
  await assert.rejects(owner.own("../x"));
  const administration = createReviewReportsAdminApi(fetcher);
  assert.equal((await administration.list("resolved", 1)).operatorId, "admin_1");
  assert.equal(seen[3]?.url, "/api/admin/review-reports?state=resolved&page=1");
  assert.deepEqual(
    await administration.inspect(
      report,
      { rule: "other", brief: "Provjeri na licu mjesta.", inspectorId: "i_1", idempotencyKey: key },
      "admin_1",
    ),
    { id: key },
  );
  await administration.keep(report, null, "admin_1");
  assert.equal(seen.at(-1)?.body, "{}");
  assert.equal(administration.imagePath(report), `/api/admin/review-reports/${report}/image`);
});
