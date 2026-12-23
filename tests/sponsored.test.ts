import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import type { PoolClient } from "pg";
import { creditsOfPrice, sponsoredDays } from "../src/lib/sponsored";
import { AccountAccessError } from "../src/server/auth/accounts";
import {
  decideBanner,
  reachOf,
  readSponsoredPrices,
  readSponsoredReachPrices,
  SponsoredRefusal,
  type SwitchOnInput,
  sponsoredCapacity,
  switchOnInput,
  switchOnPlace,
} from "../src/server/promotions/sponsored";
import { createCreditReads, createSwitchOnHandler } from "../src/server/promotions/sponsored-http";

/**
 * "Sponzorisano" paid with Ahi credits (migration 0085), rule by rule, on rows kept in memory:
 * the statements the code sends are answered as the tables of 0054, 0084 and 0085 would, the
 * credit return of trigger promotion_credit_return included. The same paths on real rows are in
 * tests/integration/billing.test.mjs.
 */
const now = new Date("2026-12-07T10:00:00Z");
const owner = "owner-1";
const business = "6f1c1e9a-1b7c-4c55-9d43-3c3b0a1d2e3f";
const otherBusiness = "7a2d2f0b-2c8d-4d66-8e54-4d4c1b2e3f40";
const category = "0c3a1b52-6c1e-4a53-9a43-0d6f5c2b7a11";
const requestId = "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a12";
const seededPrices = [
  ["home", 7, 2500],
  ["home", 14, 4500],
  ["home", 30, 8000],
  ["nearby", 7, 1500],
  ["nearby", 14, 2500],
  ["nearby", 30, 4500],
  ["category", 7, 1000],
  ["category", 14, 1800],
  ["category", 30, 3000],
  ["banner", 7, 4000],
  ["banner", 14, 7000],
  ["banner", 30, 12000],
] as const;
const seededReach = [
  ["banner", "country", 7, 8000],
  ["banner", "country", 14, 14000],
  ["banner", "country", 30, 24000],
  ["banner", "world", 7, 12000],
  ["banner", "world", 14, 21000],
  ["banner", "world", 30, 36000],
  ["category", "country", 7, 1500],
  ["category", "country", 14, 2700],
  ["category", "country", 30, 4500],
  ["category", "world", 7, 2000],
  ["category", "world", 14, 3600],
  ["category", "world", 30, 6000],
] as const;
const reachRow = ([
  kind,
  reach,
  duration_days,
  amount_bam_minor,
]: (typeof seededReach)[number]) => ({
  kind,
  reach,
  duration_days,
  amount_bam_minor,
});
const refusal = (status: number, code: string) => (error: unknown) =>
  error instanceof AccountAccessError && error.status === status && error.code === code;

type Order = {
  id: string;
  business_id: string;
  owner_id: string;
  kind: string;
  scope_id: string;
  scope_key: string;
  duration_days: number;
  starts_at: Date;
  ends_at: Date;
  status: string;
  paid_credits: number;
  credit_mode: string;
  request_id: string;
  created_at: Date;
};
type Entry = {
  user_id: string;
  mode: string;
  kind: string;
  delta: number;
  entry_key: string;
  promotion_order_id: string | null;
};

function database(start: { credits?: number; prices?: typeof seededPrices } = {}) {
  const prices = start.prices ?? seededPrices;
  const businesses = [
    {
      id: business,
      owner: owner,
      title: "Restoran Sofra",
      city: "Sarajevo",
      cityKey: "sarajevo",
      categoryId: category,
      countryCode: "BA",
      category: "Restorani",
    },
    {
      id: otherBusiness,
      owner: "owner-2",
      title: "Bistro Lipa",
      city: "Mostar",
      cityKey: "mostar",
      categoryId: category,
      countryCode: "BA",
      category: "Restorani",
    },
  ];
  const orders: Order[] = [];
  const ledger: Entry[] = [
    ...(start.credits
      ? [
          {
            user_id: owner,
            mode: "test",
            kind: "purchase",
            delta: start.credits,
            entry_key: "purchase:x",
            promotion_order_id: null,
          },
        ]
      : []),
  ];
  const scopes: { id: string; kind: string; scope_key: string }[] = [];
  const images: string[] = [];
  const statements: string[] = [];
  const answer = (rows: unknown[]) => ({ rows, rowCount: rows.length });
  async function query(text: string, values: unknown[] = []) {
    const sql = text.replace(/\s+/g, " ").trim();
    statements.push(sql);
    if (sql.startsWith("SELECT kind, duration_days, amount_bam_minor FROM promotion_price"))
      return answer(
        prices.map(([kind, duration_days, amount_bam_minor]) => ({
          kind,
          duration_days,
          amount_bam_minor,
        })),
      );
    if (sql.startsWith("SELECT amount_bam_minor FROM promotion_price WHERE kind=$1"))
      return answer(
        prices
          .filter(([kind, days]) => kind === values[0] && days === values[1])
          .map(([, , amount_bam_minor]) => ({ amount_bam_minor })),
      );
    if (
      sql.startsWith("SELECT id, status FROM promotion_order WHERE owner_id=$1 AND request_id=$2")
    )
      return answer(
        orders.filter((row) => row.owner_id === values[0] && row.request_id === values[1]),
      );
    if (sql.startsWith("SELECT b.id, b.title") && sql.includes("AND b.id=$2"))
      return answer(businesses.filter((row) => row.owner === values[0] && row.id === values[1]));
    if (sql.startsWith("SELECT min(btrim(b.city)) AS name"))
      return answer([
        { name: "Sarajevo", key: "sarajevo" },
        { name: "Mostar", key: "mostar" },
      ]);
    if (sql.startsWith("SELECT lower(btrim($1::text)) AS key"))
      return answer([{ key: String(values[0]).trim().toLowerCase() }]);
    if (sql.startsWith("SELECT kind, reach, duration_days, amount_bam_minor FROM"))
      return answer(seededReach.map(reachRow));
    if (sql.startsWith("SELECT amount_bam_minor FROM promotion_reach_price"))
      return answer(
        seededReach
          .map(reachRow)
          .filter(
            (row) =>
              row.kind === values[0] && row.duration_days === values[1] && row.reach === values[2],
          ),
      );
    if (sql.startsWith("SELECT scope_key FROM promotion_order WHERE business_id=$1 AND kind=$2"))
      return answer(
        orders.filter(
          (row) =>
            row.business_id === values[0] &&
            row.kind === values[1] &&
            (row.status === "pending" || (row.status === "active" && row.ends_at > now)),
        ),
      );
    if (sql.startsWith("SELECT COALESCE(sum(delta),0)::integer AS balance FROM credit_ledger"))
      return answer([
        {
          balance: ledger
            .filter((row) => row.user_id === values[0] && row.mode === values[1])
            .reduce((sum, row) => sum + row.delta, 0),
        },
      ]);
    if (sql.startsWith("INSERT INTO promotion_scope")) {
      if (!scopes.some((row) => row.kind === values[0] && row.scope_key === values[1]))
        scopes.push({
          id: String(scopes.length + 1),
          kind: String(values[0]),
          scope_key: String(values[1]),
        });
      return answer([]);
    }
    if (sql.startsWith("SELECT id FROM promotion_scope WHERE kind=$1 AND scope_key=$2"))
      return answer(scopes.filter((row) => row.kind === values[0] && row.scope_key === values[1]));
    if (
      sql.startsWith(
        "SELECT count(*)::integer AS taken, min(ends_at) AS until FROM promotion_order",
      )
    ) {
      const at = values[1] as Date;
      const live = orders.filter(
        (row) =>
          row.scope_id === values[0] &&
          ["pending", "active"].includes(row.status) &&
          row.starts_at <= at &&
          row.ends_at > at,
      );
      const until = live.map((row) => row.ends_at).sort((a, b) => a.getTime() - b.getTime())[0];
      return answer([{ taken: live.length, until: until ?? null }]);
    }
    if (sql.startsWith("INSERT INTO promotion_order")) {
      const [
        id,
        business_id,
        owner_id,
        kind,
        scope_id,
        scope_key,
        days,
        starts,
        ,
        ,
        status,
        paid,
        mode,
        request,
      ] = values as [
        string,
        string,
        string,
        string,
        string,
        string,
        number,
        Date,
        number,
        string,
        string,
        number,
        string,
        string,
      ];
      // UNIQUE (owner_id, request_id) of 0085.
      assert.ok(!orders.some((row) => row.owner_id === owner_id && row.request_id === request));
      orders.push({
        id,
        business_id,
        owner_id,
        kind,
        scope_id,
        scope_key,
        duration_days: days,
        starts_at: starts,
        ends_at: new Date(starts.getTime() + days * 86400000),
        status,
        paid_credits: paid,
        credit_mode: mode,
        request_id: request,
        created_at: now,
      });
      return answer([]);
    }
    if (sql.startsWith("INSERT INTO credit_ledger")) {
      const [user_id, mode, delta, entry_key, promotion_order_id] = values as [
        string,
        string,
        number,
        string,
        string,
      ];
      // UNIQUE (mode, entry_key) of 0084 and CHECK credit_ledger_promotion of 0085.
      assert.ok(!ledger.some((row) => row.mode === mode && row.entry_key === entry_key));
      assert.equal(entry_key, `spend:promotion:${promotion_order_id}`);
      assert.ok(delta < 0);
      ledger.push({ user_id, mode, kind: "spend", delta, entry_key, promotion_order_id });
      return answer([]);
    }
    if (sql.startsWith("INSERT INTO promotion_banner_image")) {
      images.push(String(values[0]));
      return answer([]);
    }
    const decide = /^UPDATE promotion_order SET status='(active|cancelled)'/.exec(sql);
    if (decide) {
      const row = orders.find(
        (entry) => entry.id === values[0] && entry.kind === "banner" && entry.status === "pending",
      );
      if (!row) return answer([]);
      row.status = decide[1] as string;
      if (row.status === "active") {
        row.starts_at = values[2] as Date;
        row.ends_at = new Date(row.starts_at.getTime() + row.duration_days * 86400000);
      } else {
        // Trigger promotion_credit_return: the spend comes back once.
        const spend = ledger.find(
          (entry) => entry.promotion_order_id === row.id && entry.kind === "spend",
        );
        const key = `reversal:promotion:${row.id}`;
        if (spend && !ledger.some((entry) => entry.mode === spend.mode && entry.entry_key === key))
          ledger.push({ ...spend, kind: "spend_reversal", delta: -spend.delta, entry_key: key });
      }
      return answer([row]);
    }
    if (sql.startsWith("DELETE FROM promotion_banner_image WHERE order_id=$1")) {
      const index = images.indexOf(String(values[0]));
      if (index >= 0) images.splice(index, 1);
      return answer([]);
    }
    throw new Error(`Unexpected statement: ${sql}`);
  }
  const client = { query } as unknown as PoolClient;
  const balance = (user = owner) =>
    ledger.filter((row) => row.user_id === user).reduce((sum, row) => sum + row.delta, 0);
  return { client, orders, ledger, images, statements, balance };
}

const input = (change: Partial<SwitchOnInput> = {}): SwitchOnInput => ({
  requestId,
  businessId: business,
  kind: "nearby",
  days: 7,
  reach: change.kind === "banner" || change.kind === "category" ? "city" : null,
  city: null,
  image: null,
  ...change,
});
const picture = { bytes: Buffer.from("webp"), width: 1600, height: 1200 };

test("a place costs its promotion_price row in credits, 1 KM = 10 credits", async () => {
  const { client } = database();
  const prices = await readSponsoredPrices(client);
  assert.deepEqual(prices, {
    banner: { 7: 400, 14: 700, 30: 1200 },
    nearby: { 7: 150, 14: 250, 30: 450 },
    category: { 7: 100, 14: 180, 30: 300 },
    home: { 7: 250, 14: 450, 30: 800 },
  });
  // A price that is not a whole number of credits, or a missing row, offers nothing.
  assert.equal(creditsOfPrice(1005), null);
  const odd = database({ prices: seededPrices.slice(1) as unknown as typeof seededPrices });
  assert.equal(await readSponsoredPrices(odd.client), null);
  // The seeded rows of 0054 are the ones read; there is no second price list.
  const migration = readFileSync(
    join(import.meta.dirname, "..", "db", "migrations", "0054_promotions.sql"),
    "utf8",
  );
  for (const [kind, days, amount] of seededPrices)
    assert.ok(migration.includes(`('${kind}',${days},${amount})`));
});

test("switching a place on writes one order and one spend; the same request takes nothing more", async () => {
  const db = database({ credits: 550 });
  const done = await switchOnPlace(db.client, "test", owner, input(), null, now);
  assert.equal(done.status, "active");
  assert.equal(done.balance, 400);
  assert.equal(db.orders.length, 1);
  assert.deepEqual(
    db.ledger.filter((row) => row.kind === "spend").map((row) => [row.delta, row.entry_key]),
    [[-150, `spend:promotion:${done.orderId}`]],
  );
  const order = db.orders[0];
  assert.ok(order);
  assert.equal(order.scope_key, "sarajevo");
  assert.equal(order.ends_at.getTime() - order.starts_at.getTime(), 7 * 86400000);
  // The same request id again: the same order, nothing taken.
  const again = await switchOnPlace(db.client, "test", owner, input(), null, now);
  assert.equal(again.orderId, done.orderId);
  assert.equal(db.orders.length, 1);
  assert.equal(db.balance(), 400);
  // A new request for the same place while it runs is refused.
  await assert.rejects(
    switchOnPlace(
      db.client,
      "test",
      owner,
      input({ requestId: "1b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a12" }),
      null,
      now,
    ),
    refusal(409, "ALREADY_ON"),
  );
});

test("a wider reach costs more, and a running place can only be widened", async () => {
  const db = database({ credits: 5000 });
  const prices = await readSponsoredPrices(db.client);
  assert.ok(prices);
  const reach = await readSponsoredReachPrices(db.client, prices);
  assert.ok(reach);
  for (const kind of ["banner", "category"] as const)
    for (const days of sponsoredDays)
      assert.ok(
        reach[kind].city[days] < reach[kind].country[days] &&
          reach[kind].country[days] < reach[kind].world[days],
      );
  const migration = readFileSync(
    join(import.meta.dirname, "..", "db", "migrations", "0131_sponsored_reach.sql"),
    "utf8",
  );
  for (const [kind, at, days, amount] of seededReach)
    assert.ok(migration.includes(`('${kind}','${at}',${days},${amount})`));

  const buy = (n: number, change: Partial<SwitchOnInput>) =>
    switchOnPlace(
      db.client,
      "test",
      owner,
      input({ requestId: `${n}b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a12`, ...change }),
      change.kind === "banner" ? picture : null,
      now,
    );
  await buy(1, { kind: "category" });
  await assert.rejects(buy(2, { kind: "category" }), refusal(409, "ALREADY_ON"));
  await buy(3, { kind: "category", reach: "world" });
  await assert.rejects(buy(4, { kind: "category", reach: "country" }), refusal(409, "ALREADY_ON"));
  await buy(5, { kind: "banner", reach: "country" });
  assert.deepEqual(
    db.orders.map((order) => [order.scope_key, order.paid_credits]),
    [
      [`${category}@city:sarajevo`, 100],
      [category, 200],
      ["@country:BA", 800],
    ],
  );
  assert.deepEqual(
    db.orders.map((order) => reachOf(order.kind as "banner", order.scope_key)),
    ["city", "world", "country"],
  );
  assert.equal(reachOf("banner", "@world"), "world");
  assert.equal(reachOf("banner", "tuzla"), "city");
  assert.equal(reachOf("nearby", "tuzla"), undefined);
});

test("the form takes a reach only where there is one, and a city only for a city", async () => {
  const form = (fields: Record<string, string | Blob>) => {
    const data = new FormData();
    const all = { requestId, businessId: business, days: "7", ...fields };
    for (const [key, value] of Object.entries(all)) data.set(key, value);
    return switchOnInput(data);
  };
  const image = new Blob(["x"], { type: "image/png" });
  assert.equal((await form({ kind: "category" })).reach, "city");
  assert.equal((await form({ kind: "category", reach: "world" })).reach, "world");
  assert.equal((await form({ kind: "banner", reach: "world", image })).city, null);
  for (const wrong of [
    { kind: "nearby", reach: "world" },
    { kind: "home", reach: "city" },
    { kind: "category", reach: "moon" },
    { kind: "banner", reach: "world", city: "Tuzla", image },
    { kind: "banner", reach: "city", image },
    { kind: "category", reach: "city", city: "Tuzla" },
  ])
    await assert.rejects(form(wrong as never), refusal(400, "INVALID_INPUT"));
});

test("not enough credits is refused with what is missing, and nothing is written", async () => {
  const db = database({ credits: 550 });
  await assert.rejects(
    switchOnPlace(
      db.client,
      "test",
      owner,
      input({ kind: "banner", days: 14, city: "Sarajevo" }),
      picture,
      now,
    ),
    (error) =>
      error instanceof SponsoredRefusal &&
      error.code === "NOT_ENOUGH_CREDITS" &&
      error.detail.missing === 150,
  );
  assert.equal(db.orders.length, 0);
  assert.equal(db.balance(), 550);
  // Credits of the other mode do not count.
  await assert.rejects(
    switchOnPlace(db.client, "live", owner, input(), null, now),
    (error) => error instanceof SponsoredRefusal && error.detail.missing === 150,
  );
});

test("the founder switches a banner on with no balance and no approval; the spend is recorded", async () => {
  const db = database({ credits: 0 });
  const done = await switchOnPlace(
    db.client,
    "test",
    owner,
    input({ kind: "banner", days: 14, city: "Sarajevo" }),
    picture,
    now,
    true,
  );
  assert.equal(done.status, "active");
  assert.equal(db.orders.length, 1);
  assert.equal(db.ledger.filter((row) => row.kind === "spend").length, 1);
});

test("a full place is refused with the day it frees up", async () => {
  const db = database({ credits: 5000 });
  // Three others already hold "Prvi u blizini" in Sarajevo.
  db.orders.push(
    ...[1, 2, 3].map((n) => ({
      id: `00000000-0000-4000-8000-00000000000${n}`,
      business_id: `b${n}`,
      owner_id: `o${n}`,
      kind: "nearby",
      scope_id: "1",
      scope_key: "sarajevo",
      duration_days: 7,
      starts_at: new Date(now.getTime() - 86400000),
      ends_at: new Date(now.getTime() + n * 86400000),
      status: "active",
      paid_credits: 150,
      credit_mode: "test",
      request_id: `r${n}`,
      created_at: now,
    })),
  );
  await assert.rejects(
    switchOnPlace(db.client, "test", owner, input(), null, now),
    (error) =>
      error instanceof SponsoredRefusal &&
      error.code === "PLACE_TAKEN" &&
      error.detail.until === new Date(now.getTime() + 86400000).toISOString(),
  );
  assert.equal(db.orders.length, 3);
  assert.equal(db.balance(), 5000);
});

test("another owner's business is refused", async () => {
  const db = database({ credits: 550 });
  await assert.rejects(
    switchOnPlace(db.client, "test", owner, input({ businessId: otherBusiness }), null, now),
    refusal(404, "BUSINESS_NOT_FOUND"),
  );
  assert.equal(db.orders.length, 0);
});

test("a banner waits for approval, then stands from the moment it is approved", async () => {
  const db = database({ credits: 550 });
  await assert.rejects(
    switchOnPlace(
      db.client,
      "test",
      owner,
      input({ kind: "banner", city: "Zenica" }),
      picture,
      now,
    ),
    refusal(400, "CITY_UNKNOWN"),
  );
  const done = await switchOnPlace(
    db.client,
    "test",
    owner,
    input({ kind: "banner", city: "mostar" }),
    picture,
    now,
  );
  assert.equal(done.status, "pending");
  assert.equal(db.balance(), 150);
  assert.deepEqual(db.images, [done.orderId]);
  assert.equal(db.orders[0]?.scope_key, "mostar");
  const later = new Date(now.getTime() + 2 * 86400000);
  await decideBanner(db.client, "admin", done.orderId, true, later);
  assert.equal(db.orders[0]?.status, "active");
  assert.equal(db.orders[0]?.starts_at.getTime(), later.getTime());
  // Decided once: a second decision finds nothing to decide.
  await assert.rejects(
    decideBanner(db.client, "admin", done.orderId, false, later),
    refusal(404, "BANNER_NOT_FOUND"),
  );
  assert.equal(db.balance(), 150);
});

test("a rejected banner gives its credits back once and loses its picture", async () => {
  const db = database({ credits: 550 });
  const done = await switchOnPlace(
    db.client,
    "test",
    owner,
    input({ kind: "banner", city: "Sarajevo" }),
    picture,
    now,
  );
  await decideBanner(db.client, "admin", done.orderId, false, now);
  assert.equal(db.orders[0]?.status, "cancelled");
  assert.equal(db.balance(), 550);
  assert.deepEqual(db.images, []);
  await assert.rejects(
    decideBanner(db.client, "admin", done.orderId, false, now),
    refusal(404, "BANNER_NOT_FOUND"),
  );
  assert.deepEqual(
    db.ledger
      .filter((row) => row.kind === "spend_reversal")
      .map((row) => [row.delta, row.entry_key]),
    [[400, `reversal:promotion:${done.orderId}`]],
  );
});

test("the form takes the five fields only; a banner needs its city and picture", async () => {
  const form = (fields: Record<string, string | Blob>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };
  const base = { requestId, businessId: business, kind: "home", days: "30" };
  assert.deepEqual(await switchOnInput(form(base)), { ...input({ kind: "home", days: 30 }) });
  await assert.rejects(switchOnInput(form({ ...base, days: "10" })), refusal(400, "INVALID_INPUT"));
  await assert.rejects(switchOnInput(form({ ...base, extra: "x" })), refusal(400, "INVALID_INPUT"));
  await assert.rejects(
    switchOnInput(form({ ...base, city: "Sarajevo" })),
    refusal(400, "INVALID_INPUT"),
  );
  await assert.rejects(
    switchOnInput(form({ ...base, kind: "banner", city: "Sarajevo" })),
    refusal(400, "IMAGE_REQUIRED"),
  );
  await assert.rejects(
    switchOnInput(
      form({
        ...base,
        kind: "banner",
        city: "Sarajevo",
        image: new Blob([new Uint8Array(1048577)]),
      }),
    ),
    refusal(413, "MEDIA_TOO_LARGE"),
  );
});

test("with credits not offered the interface is not there", async () => {
  const handler = createSwitchOnHandler(() => "off");
  const response = await handler(
    new Request("https://ahibizz.example/api/checkout/sponsored", { method: "POST" }),
  );
  assert.equal(response.status, 404);
  // A request from elsewhere is refused before anything is read.
  const open = createSwitchOnHandler(() => ({
    pool: {} as never,
    auth: {} as never,
    config: { mode: "test" } as never,
    origin: "https://ahibizz.example",
  }));
  const foreign = await open(
    new Request("https://ahibizz.example/api/checkout/sponsored", {
      method: "POST",
      headers: { origin: "https://drugi.example" },
    }),
  );
  assert.equal(foreign.status, 403);
});

test("only a buyer's form is read: anyone else is refused with the picture untouched", async () => {
  const user = { id: owner, emailVerified: true, approval: "approved", role: "owner" };
  const client = {
    query: async (text: string) =>
      /FROM auth_user WHERE id/.test(text)
        ? { rowCount: 1, rows: [user] }
        : { rowCount: 1, rows: [{ role: user.role, held: "basic" }] },
    release() {},
  };
  let signedIn = false;
  const session = { session: { id: "s", token: "t", userId: owner }, user: { id: owner } };
  const handler = createSwitchOnHandler(() => ({
    pool: { connect: async () => client } as never,
    auth: { api: { getSession: async () => (signedIn ? session : null) } } as never,
    config: { mode: "test" },
    origin: "https://ahibizz.example",
  }));
  const refused = async () => {
    const request = new Request("https://ahibizz.example/api/credits/sponsored", {
      method: "POST",
      body: new FormData(),
      headers: {
        origin: "https://ahibizz.example",
        "content-length": "1000",
        "X-AhiBizz-Account-ID": owner,
      },
    });
    const response = await handler(request);
    assert.equal(request.bodyUsed, false);
    return [response.status, ((await response.json()) as { code: string }).code];
  };
  assert.deepEqual(await refused(), [401, "AUTHENTICATION_REQUIRED"]);
  // The administration buys nothing.
  signedIn = true;
  assert.deepEqual(await refused(), [409, "NOT_ELIGIBLE"]);
});

test("up to five paid banners stand in one city, as the guard of 0124 says", () => {
  assert.deepEqual(sponsoredCapacity, { home: 6, banner: 5, nearby: 3, category: 3 });
  const guard = readFileSync(join("db", "migrations", "0124_sponsored_five_banners.sql"), "utf8");
  assert.match(
    guard,
    /cap:=CASE NEW\.kind WHEN 'home' THEN 6 WHEN 'banner' THEN CASE WHEN NEW\.scope_key='\*' THEN 1 ELSE 5 END ELSE 3 END;/,
  );
});

test("the app's credit reads: absent without credits, a GET with a session and a clean query", async () => {
  const off = createCreditReads(() => "off");
  for (const read of [off.credits, off.sponsored])
    assert.equal((await read(new Request("https://ahibizz.example/api/credits"))).status, 404);
  const on = createCreditReads(() => ({
    pool: {} as never,
    auth: {} as never,
    config: { mode: "test" },
    origin: "https://ahibizz.example",
  }));
  const status = async (read: (request: Request) => Promise<Response>, url: string, init = {}) => {
    const response = await read(new Request(url, init));
    return [response.status, ((await response.json()) as { code: string }).code];
  };
  assert.deepEqual(
    await status(on.credits, "https://ahibizz.example/api/credits", { method: "POST" }),
    [405, "METHOD_NOT_ALLOWED"],
  );
  assert.deepEqual(await status(on.credits, "https://ahibizz.example/api/credits?x=1"), [
    400,
    "INVALID_INPUT",
  ]);
  for (const query of [
    "?business=nije-id",
    "?mjesto=Tuzla",
    `?business=${business}&business=${business}`,
  ])
    assert.deepEqual(
      await status(on.sponsored, `https://ahibizz.example/api/credits/sponsored${query}`),
      [400, "INVALID_INPUT"],
      query,
    );
  // A good query still needs the signed-in account named.
  assert.deepEqual(
    await status(
      on.sponsored,
      `https://ahibizz.example/api/credits/sponsored?business=${business}`,
    ),
    [401, "AUTHENTICATION_REQUIRED"],
  );
  assert.deepEqual(await status(on.credits, "https://ahibizz.example/api/credits"), [
    401,
    "AUTHENTICATION_REQUIRED",
  ]);
});
