import assert from "node:assert/strict";
import test from "node:test";
import type { PublicBookingConfiguration } from "../src/lib/booking";
import type { PublicDirectoryBusiness } from "../src/server/directory/types";
import {
  findFreeSlot,
  firstSlotToday,
  homeFreeSlot,
  readFreeSlotCandidates,
} from "../src/server/home-free-slot";

const now = new Date("2026-12-01T12:10:00Z");
const ids = [
  "30000000-0000-4000-8000-000000000001",
  "30000000-0000-4000-8000-000000000002",
  "30000000-0000-4000-8000-000000000003",
];
const serviceId = "40000000-0000-4000-8000-000000000001";

function row(id: string) {
  return {
    id,
    ownerId: "private-owner",
    title: `Salon ${id.slice(-1)}`,
    categoryId: "food",
    subcategoryId: null,
    status: "published",
    version: 3,
    verified: false,
    featured: false,
    createdAt: new Date("2026-11-01T00:00:00Z"),
    updatedAt: new Date("2026-11-02T00:00:00Z"),
    publishedAt: new Date("2026-11-02T00:00:00Z"),
    archivedAt: null,
    media: { logo: null, cover: null, gallery: [] },
    moderationReturn: null,
  };
}
const business = (id: string) => ({ id, title: "Salon" }) as PublicDirectoryBusiness;
const config = (enabled = true): PublicBookingConfiguration => ({
  enabled,
  timezone: "Europe/Sarajevo",
  version: 1,
  services: enabled
    ? [
        {
          id: serviceId,
          name: "Šišanje",
          durationMinutes: 30,
          priceMinor: 0,
          description: null,
          photoSlots: [],
        },
      ]
    : [],
});
const slot = (startsAt: string) => ({
  startsAt,
  endsAt: new Date(Date.parse(startsAt) + 30 * 60_000).toISOString(),
});

test("the first slot today is the earliest that has not started", () => {
  assert.deepEqual(
    firstSlotToday(
      [slot("2026-12-01T14:30:00Z"), slot("2026-12-01T12:00:00Z"), slot("2026-12-01T13:00:00Z")],
      now,
    ),
    slot("2026-12-01T13:00:00Z"),
  );
  assert.equal(firstSlotToday([slot("2026-12-01T12:00:00Z")], now), null);
  assert.equal(firstSlotToday([], now), null);
  assert.equal(firstSlotToday([slot("2026-12-01T13:00:00Z")], new Date(Number.NaN)), null);
});

test("candidates are published, bookable businesses, the featured last, at most three", async () => {
  const queries: { sql: string; values: unknown[] }[] = [];
  const found = await readFreeSlotCandidates(
    {
      async query(sql: string, values: unknown[] = []) {
        queries.push({ sql, values });
        return { rows: [row(ids[0] as string)] };
      },
    },
    { laterIds: [ids[1] as string, "not-an-id"], place: "Tuzla" },
  );
  const [{ sql, values }] = queries as [{ sql: string; values: unknown[] }];
  assert.match(
    sql,
    /b\.deleted_at IS NULL AND b\.status = 'published' AND u\.approval = 'approved'/,
  );
  assert.match(sql, /JOIN booking_settings s ON s\.business_id = b\.id/);
  assert.match(sql, /s\.enabled/);
  assert.match(sql, /jsonb_array_length\(s\.windows\) > 0/);
  assert.match(sql, /bs\.id = ANY\(s\.service_ids\) AND bs\.active/);
  assert.match(sql, /ORDER BY \(b\.id = ANY\(\$1::uuid\[\]\)\) ASC, b\.published_at DESC/);
  assert.deepEqual(values, [[ids[1]], "^Tuzla($|[^[:alpha:]])", 3]);
  assert.equal(found.length, 1);
  for (const hidden of ["ownerId", "status", "version", "moderationReturn"])
    assert.equal(hidden in (found[0] ?? {}), false, hidden);
  assert.doesNotMatch(sql, /people_block/);
});

test("candidates leave out owners the viewer blocked, as the home rows do", async () => {
  const queries: { sql: string; values: unknown[] }[] = [];
  await readFreeSlotCandidates(
    {
      async query(sql: string, values: unknown[] = []) {
        queries.push({ sql, values });
        return { rows: [] };
      },
    },
    { blockViewer: "viewer-1" },
  );
  const [{ sql, values }] = queries as [{ sql: string; values: unknown[] }];
  assert.match(
    sql,
    /NOT EXISTS \(SELECT 1 FROM people_block pb WHERE pb\.actor_id=\$2 AND pb\.target_id=b\.owner_user_id AND pb\.blocked\)/,
  );
  assert.deepEqual(values, [[], "viewer-1", 3]);
});

test("the free slot skips disabled, empty, failing and full businesses and takes the next", async () => {
  const asked: string[] = [];
  const booking = {
    async publicConfig(id: string) {
      asked.push(`config ${id}`);
      if (id === ids[0]) return config(false);
      if (id === ids[1]) throw new Error("BOOKING_UNAVAILABLE");
      return config();
    },
    async slots(id: string, input: unknown) {
      asked.push(`slots ${id}`);
      assert.deepEqual(input, { serviceId, date: "2026-12-01" });
      return {
        timezone: "Europe/Sarajevo",
        slots: id === ids[2] ? [slot("2026-12-01T13:30:00Z")] : [],
      };
    },
  };
  const result = await findFreeSlot(
    [ids[0], ids[1], ids[2]].map((id) => business(id as string)),
    booking,
    now,
  );
  assert.equal(result?.business.id, ids[2]);
  assert.equal(result?.startsAt, "2026-12-01T13:30:00Z");
  // 13:30 UTC is 14:30 in Sarajevo in winter.
  assert.equal(result?.time, "14:30");
  assert.deepEqual(asked, [
    `config ${ids[0]}`,
    `config ${ids[1]}`,
    `config ${ids[2]}`,
    `slots ${ids[2]}`,
  ]);

  const none = await findFreeSlot(
    [business(ids[2] as string)],
    {
      ...booking,
      slots: async () => ({ timezone: "Europe/Sarajevo", slots: [slot("2026-12-01T11:00:00Z")] }),
    },
    now,
  );
  assert.equal(none, null);
});

test("the free slot is null without a database or booking, and when anything fails", async () => {
  const booking = {
    publicConfig: async () => config(),
    slots: async () => ({ timezone: "Europe/Sarajevo", slots: [] }),
  };
  let calls = 0;
  const database = {
    configured: () => false,
    async query() {
      calls++;
      return { rows: [] };
    },
  };
  assert.equal(await homeFreeSlot({ database, booking, now }), null);
  assert.equal(
    await homeFreeSlot({ database: { ...database, configured: () => true }, booking: null, now }),
    null,
  );
  assert.equal(calls, 0);
  assert.equal(
    await homeFreeSlot({
      database: {
        configured: () => true,
        async query() {
          throw new Error("down");
        },
      },
      booking,
      now,
    }),
    null,
  );
});
