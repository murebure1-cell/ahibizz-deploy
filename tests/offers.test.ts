import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bosnian } from "../src/lib/i18n/translate";
import { offerBenefit, offerLimit, readOfferInput } from "../src/lib/offers";
import {
  codeWindowMs,
  counterToken,
  newCheckCode,
  newCodeKey,
  tokenFresh,
  tokenOffer,
} from "../src/server/offers/code";
import type { OfferService } from "../src/server/offers/service";
import { shortName } from "../src/server/offers/service";
import { createOffersHandler } from "../src/server/offers-http";

const today = "2026-12-16";
const good = {
  title: "Popust uz AhiBizz",
  kind: "percent",
  value: 5,
  repeat: "once",
  startsOn: today,
  endsOn: "2026-12-31",
};

test("an offer follows the drawn rules: 5–50%, at most 30 days, never in the past", () => {
  assert.deepEqual(readOfferInput(good, today), {
    ...good,
    gift: null,
    terms: null,
    maxTotal: null,
  });
  const refused = (change: Record<string, unknown>, code = "INVALID_OFFER") =>
    assert.throws(() => readOfferInput({ ...good, ...change }, today), { code });
  refused({ value: 4 });
  refused({ value: 51 });
  refused({ value: 7.5 });
  refused({ startsOn: "2026-12-15" }, "OFFER_STARTS_IN_PAST");
  refused({ endsOn: "2027-01-16" }, "OFFER_TOO_LONG");
  refused({ endsOn: "2026-12-10" }, "OFFER_TOO_LONG");
  refused({ title: "x" });
  refused({ title: "a".repeat(51) });
  refused({ repeat: "hourly" });
  refused({ kind: "gift", value: null });
  refused({ extra: true });
  refused({ startsOn: "2026-02-30", endsOn: "2026-03-01" });
  // Thirty days is the limit itself.
  assert.equal(readOfferInput({ ...good, endsOn: "2027-01-15" }, today).endsOn, "2027-01-15");
  assert.deepEqual(
    readOfferInput({ ...good, kind: "gift", value: null, gift: " kafa uz doručak " }, today).gift,
    "kafa uz doručak",
  );
  assert.equal(readOfferInput({ ...good, kind: "amount", value: 1000 }, today).value, 1000);
});

test("the benefit reads in the interface's words", () => {
  assert.equal(
    offerBenefit({ kind: "percent", value: 5, gift: null }, bosnian, "bs"),
    "5% popusta",
  );
  assert.equal(
    offerBenefit({ kind: "amount", value: 1050, gift: null }, bosnian, "bs"),
    "10,5 KM popusta",
  );
  assert.equal(offerBenefit({ kind: "gift", value: null, gift: "Kafa" }, bosnian, "bs"), "Kafa");
});

test("live offers by package: Basic 1, Startup 3, Business 10", () => {
  assert.equal(offerLimit("basic"), 1);
  assert.equal(offerLimit("startup"), 3);
  assert.equal(offerLimit("business"), 10);
  assert.equal(offerLimit(null), 10);
});

test("the counter code lives one window and the next, and only with its own key", () => {
  const offer = "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10";
  const key = newCodeKey();
  const now = 1_800_000_000_000;
  const { token, secondsLeft } = counterToken(offer, key, now);
  assert.ok(secondsLeft >= 1 && secondsLeft <= 30);
  assert.equal(tokenOffer(token), offer);
  assert.ok(tokenFresh(token, key, now));
  assert.ok(tokenFresh(token, key, now + codeWindowMs));
  assert.ok(!tokenFresh(token, key, now + 2 * codeWindowMs), "a photographed code dies");
  assert.ok(!tokenFresh(token, key, now - codeWindowMs), "a code from the future is refused");
  assert.ok(!tokenFresh(token, newCodeKey(), now), "another offer's key does not sign it");
  const [hex, window] = token.split(".");
  assert.ok(!tokenFresh(`${hex}.${window}.AAAAAAAAAAAA`, key, now), "a forged signature");
  assert.equal(tokenOffer("not-a-token"), null);
  assert.equal(tokenOffer(`${token}x`), null);
});

test("a check code is four characters a cashier can read", () => {
  for (let i = 0; i < 200; i++) assert.match(newCheckCode(), /^[A-HJ-NP-Z2-9]{4}$/);
});

test("the business sees a first name and an initial only", () => {
  assert.equal(shortName("Amra Hodžić"), "Amra H.");
  assert.equal(shortName("  Emir   Kovač  Begić "), "Emir B.");
  assert.equal(shortName("Amra"), "Amra");
  assert.equal(shortName("Amra Ćatić"), "Amra Ć.");
  assert.equal(shortName(" "), "—");
});

const baseURL = "https://fixture.invalid";
const baseOffer = "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10";
function handler(calls: string[] = []) {
  const service = {
    own: async (_h: Headers, id: string) => (calls.push(`own ${id}`), { ok: true }),
    create: async (_h: Headers, id: string, body: unknown) => (
      calls.push(`create ${id} ${JSON.stringify(body)}`), { id: "new" }
    ),
    end: async (_h: Headers, id: string) => (calls.push(`end ${id}`), { ended: true }),
    counter: async (_h: Headers, id: string) => (calls.push(`counter ${id}`), {}),
    redeem: async (_h: Headers, token: string) => (calls.push(`redeem ${token}`), {}),
    dispute: async (_h: Headers, id: string) => (calls.push(`dispute ${id}`), {}),
  } as unknown as OfferService;
  return createOffersHandler({
    service: () => service,
    publicOffers: async (id) => (calls.push(`public ${id}`), []),
    baseURL: () => baseURL,
  });
}
function call(
  http: (request: Request) => Promise<Response>,
  method: string,
  path: string,
  init: { body?: unknown; origin?: string; type?: string } = {},
) {
  const headers = new Headers({ Origin: init.origin ?? baseURL });
  if (init.body !== undefined) headers.set("Content-Type", init.type ?? "application/json");
  return http(
    new Request(`${baseURL}/api/offers/${path}`, {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  );
}

test("the interface routes each address and refuses a change from elsewhere", async () => {
  const calls: string[] = [];
  const http = handler(calls);
  const id = "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10";
  assert.equal((await call(http, "GET", `public?business=${id}`)).status, 200);
  assert.equal((await call(http, "GET", `businesses/${id}`)).status, 200);
  assert.equal(
    (await call(http, "POST", `businesses/${id}`, { body: { title: "A" } })).status,
    201,
  );
  assert.equal((await call(http, "POST", `${id}/end`, { body: {} })).status, 200);
  assert.equal((await call(http, "GET", `${id}/counter`)).status, 200);
  assert.equal((await call(http, "POST", "redeem", { body: { token: "abc" } })).status, 200);
  assert.equal((await call(http, "POST", `uses/${id}/dispute`, { body: {} })).status, 200);
  assert.deepEqual(calls, [
    `public ${id}`,
    `own ${id}`,
    `create ${id} {"title":"A"}`,
    `end ${id}`,
    `counter ${id}`,
    "redeem abc",
    `dispute ${id}`,
  ]);
  calls.length = 0;
  const other = await call(http, "POST", "redeem", {
    body: { token: "abc" },
    origin: "https://evil.invalid",
  });
  assert.equal(other.status, 403);
  const form = await call(http, "POST", "redeem", { body: { token: "abc" }, type: "text/plain" });
  assert.equal(form.status, 415);
  assert.equal((await call(http, "POST", "redeem", { body: { token: 5 } })).status, 400);
  assert.equal((await call(http, "GET", `${id}/end`)).status, 404);
  assert.equal((await call(http, "DELETE", `${id}/end`)).status, 405);
  assert.deepEqual(calls, [], "nothing refused reached the service");
});

test("the migration keeps the rules the screen states", () => {
  const sql = readFileSync("db/migrations/0102_business_offers.sql", "utf8");
  assert.match(sql, /value BETWEEN 5 AND 50/);
  assert.match(sql, /ends_on - starts_on <= 30/);
  assert.match(sql, /UNIQUE \(offer_id, user_id, period\)/);
  assert.match(sql, /user_id text NOT NULL REFERENCES auth_user\(id\) ON DELETE CASCADE/);
});

test("signing in comes back to the offers, never to an expired counter code", async () => {
  const { accountReturnPath } = await import("../src/lib/account-return");
  const id = "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10";
  assert.equal(accountReturnPath("/akcije"), "/akcije");
  assert.equal(
    accountReturnPath(`/nalog/akcije?djelatnost=${id}`),
    `/nalog/akcije?djelatnost=${id}`,
  );
  assert.equal(
    accountReturnPath(`/nalog/akcije/pult?akcija=${id}`),
    `/nalog/akcije/pult?akcija=${id}`,
  );
  assert.equal(accountReturnPath("/nalog/akcije?djelatnost=x"), "/nalog");
  assert.equal(accountReturnPath("/k/abc"), "/nalog");
});

test("new offers are announced from 7 to 22 o'clock in Sarajevo, and lead to the business", async () => {
  const { announcingHour, offersPerDay } = await import("../src/server/offers/notify");
  assert.equal(announcingHour(new Date("2026-12-16T05:59:00Z")), false, "06:59 waits");
  assert.equal(announcingHour(new Date("2026-12-16T06:00:00Z")), true, "07:00 goes");
  assert.equal(announcingHour(new Date("2026-12-16T20:59:00Z")), true, "21:59 goes");
  assert.equal(announcingHour(new Date("2026-12-16T21:00:00Z")), false, "22:00 waits");
  assert.equal(announcingHour(new Date("2026-07-16T19:59:00Z")), true, "21:59 in summer time");
  assert.equal(announcingHour(new Date("2026-07-16T20:00:00Z")), false, "22:00 in summer time");
  assert.equal(offersPerDay, 2);
  const { activityLabel, activityTarget } = await import("../src/lib/activity");
  assert.equal(activityLabel({ kind: "offer", action: "published" }), "Nova akcija");
  const row = {
    id: "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10",
    version: 1,
    kind: "offer" as const,
    action: "published" as const,
    subjectId: "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10",
    businessId: "1b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a11",
    businessTitle: "Eden",
    subjectName: "5%",
    personId: null,
    startsAt: null,
    timezone: null,
    ownerSide: false,
    happenedAt: "2026-12-16T10:00:00Z",
    unread: true,
  };
  assert.equal(activityTarget(row), "/djelatnosti/1b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a11");
  assert.equal(activityTarget({ ...row, businessId: "x" }), "/akcije");
  const { fcmRequest } = await import("../src/server/push/fcm");
  const sent = fcmRequest("project-x", "token", { kind: "activity", id: "i", about: "offer" });
  assert.equal(sent.body.message.data.message, "Nova akcija na AhiBizzu.");
  const worker = readFileSync("public/sw.js", "utf8");
  assert.match(worker, /offer:"Nova akcija na AhiBizzu\."/);
});

test("a counter code is random, stored only as its hash, and never mistaken for an offer code", async () => {
  const { newDiscountToken, discountTokenHash } = await import("../src/server/offers/code");
  const a = newDiscountToken();
  const b = newDiscountToken();
  assert.match(a.token, /^d\.[A-Za-z0-9_-]{22}$/);
  assert.notEqual(a.token, b.token);
  assert.deepEqual(discountTokenHash(a.token), a.hash);
  assert.equal(a.hash.length, 32);
  assert.equal(discountTokenHash("d.short"), null);
  assert.equal(tokenOffer(a.token), null, "the offer path never reads a counter code");
  assert.equal(discountTokenHash(counterToken(baseOffer, newCodeKey()).token), null);
  const migration = readFileSync("db/migrations/0105_counter_discounts.sql", "utf8");
  assert.match(migration, /percent integer NOT NULL CHECK \(percent BETWEEN 5 AND 50\)/);
  assert.match(migration, /expires_at <= created_at \+ interval '2 minutes'/);
  const { accountReturnPath } = await import("../src/lib/account-return");
  const path = `/nalog/akcije/kasa?djelatnost=${baseOffer}`;
  assert.equal(accountReturnPath(path), path);
});

test("the counter discount addresses reach the service and nothing else", async () => {
  const calls: string[] = [];
  const service = {
    createCounterDiscount: async (_h: Headers, id: string, body: unknown) => (
      calls.push(`create ${id} ${JSON.stringify(body)}`), {}
    ),
    counterDiscountState: async (_h: Headers, id: string) => (calls.push(`state ${id}`), {}),
  } as unknown as OfferService;
  const http = createOffersHandler({
    service: () => service,
    publicOffers: async () => [],
    baseURL: () => baseURL,
  });
  const post = (path: string, body: unknown, origin = baseURL) =>
    http(
      new Request(`${baseURL}/api/offers/${path}`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  assert.equal((await post(`businesses/${baseOffer}/counter`, { percent: 10 })).status, 201);
  const state = await http(
    new Request(`${baseURL}/api/offers/counter/${baseOffer}`, { headers: { Origin: baseURL } }),
  );
  assert.equal(state.status, 200);
  assert.equal(
    (await post(`businesses/${baseOffer}/counter`, { percent: 10 }, "https://evil.invalid")).status,
    403,
  );
  assert.deepEqual(calls, [`create ${baseOffer} {"percent":10}`, `state ${baseOffer}`]);
});
