import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Pool, PoolClient } from "pg";
import { categoryCounts } from "../src/components/admin/responses";
import { bannerListHref, bannerListOf } from "../src/components/admin/sponsored-lists";
import {
  moderationPageSize,
  readAccountWarnings,
  readWarningBusinesses,
} from "../src/lib/moderation";
import { AccountAccessError, type AccountService } from "../src/server/auth/accounts";
import type { AuthService } from "../src/server/auth/service";
import { createDirectoryService, DirectoryAccessError } from "../src/server/directory";
import {
  createDirectoryHttpHandler,
  createPublicDirectoryHttpHandler,
} from "../src/server/directory-http";
import { createModerationService } from "../src/server/moderation/service";
import { ModerationError } from "../src/server/moderation/validation";
import { createModerationAdminHandler } from "../src/server/moderation-http";
import { decidedBannerPageSize } from "../src/server/promotions/sponsored";
import { createSponsoredAdmin } from "../src/server/promotions/sponsored-http";

/**
 * The administration's new reads of data the database already holds (owner, 2026-12-11, "DA"):
 * the owner's e-mail, membership and name and a warning's evidence on the warning screens, the
 * business picker for "Nova opomena", Sponzorisano's approved and rejected banners and the
 * business count per category. Each is read only by the administration, checked on the server,
 * a bounded page at a time, and writes nothing.
 */

const business = "2f1c7a52-4d0a-4c3b-9a51-6f1d2b3c4d5e";
const category = "0c3a1b52-6c1e-4a53-9a43-0d6f5c2b7a11";
const warning = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const base = "https://admin-reads-fixture.invalid";

const signedIn = {
  api: {
    getSession: async () => ({
      session: { id: "session-1", userId: "admin-1", token: "token-1" },
      user: { id: "admin-1" },
    }),
  },
} as unknown as AuthService;
const signedOut = { api: { getSession: async () => null } } as unknown as AuthService;
const actor = (role: "owner" | "member") => ({
  id: "admin-1",
  name: "AhiBizz administracija",
  email: "admin@example.invalid",
  emailVerified: true,
  role,
  approval: "approved",
});

type Answer = (text: string, values?: unknown[]) => unknown[] | undefined;
/** A pool whose one client answers the account checks and `answer`, and records every query. */
function fakePool(role: "owner" | "member", answer: Answer) {
  const queries: { text: string; values?: unknown[] }[] = [];
  let connected = 0;
  const client = {
    async query(text: string, values?: unknown[]) {
      queries.push({ text, values });
      if (/FROM auth_user WHERE id = (\$1|ANY)/.test(text))
        return { rows: [actor(role)], rowCount: 1 };
      if (/locked_session/.test(text)) return { rows: [{ id: "session-1" }], rowCount: 1 };
      const rows = answer(text, values) ?? [];
      return { rows, rowCount: rows.length };
    },
    release() {},
  } as unknown as PoolClient;
  const pool = {
    async connect() {
      connected += 1;
      return client;
    },
  } as unknown as Pool;
  return { pool, queries, connections: () => connected };
}
const writes = (queries: { text: string }[]) =>
  queries.filter((query) =>
    /\bINSERT INTO\b|\bDELETE FROM\b|\bUPDATE\s+\w+\s+SET\b/.test(query.text),
  );
const denied = (status: number) => (error: unknown) =>
  (error instanceof AccountAccessError ||
    error instanceof ModerationError ||
    error instanceof DirectoryAccessError) &&
  error.status === status;

const bound = new Headers({ "X-AhiBizz-Account-ID": "admin-1" });

test("the account's warnings carry the owner's e-mail, membership and each warning's evidence", async () => {
  const { pool, queries } = fakePool("owner", (text) => {
    if (/FROM auth_user u WHERE u\.id = \$1/.test(text))
      return [
        {
          id: "user_1",
          name: "Primjer Vlasnik",
          email: "vlasnik@example.invalid",
          approval: "approved",
          membership: "business",
        },
      ];
    if (/FROM directory_business b WHERE b\.owner_user_id/.test(text))
      return [
        {
          id: business,
          title: "Primjer djelatnost",
          city: "Tuzla",
          suspended: false,
          count: 1,
          warnings: [
            {
              id: warning,
              sequence: 1,
              rule: "other",
              finding: "Radno vrijeme na profilu nije tačno.",
              source: "administration",
              issuedAt: "2026-12-01T10:00:00Z",
              images: [1, 3],
            },
          ],
        },
      ];
  });
  const account = await createModerationService(signedIn, pool).account(bound, "user_1");
  assert.equal(account.email, "vlasnik@example.invalid");
  assert.equal(account.membership, "business");
  assert.deepEqual(account.businesses[0]?.warnings[0]?.images, [1, 3]);
  // The membership is null for an account the memberships do not limit.
  const read = queries.find((query) => /FROM auth_user u WHERE u\.id = \$1/.test(query.text));
  assert.match(read?.text ?? "", /u\.role = 'owner' OR COALESCE\(u\.founder, false\)/);
  assert.match(read?.text ?? "", /'basic'\) END AS membership/);
  assert.match(
    queries.map((query) => query.text).join("\n"),
    /FROM business_warning_image x WHERE x\.warning_id = w\.id/,
  );
  assert.equal(writes(queries).length, 0);
  // The browser's reader takes the same shape and refuses a wrong one.
  const shape = readAccountWarnings(JSON.parse(JSON.stringify({ ...account, operatorId: "a1" })));
  assert.equal(shape.membership, "business");
  assert.throws(() => readAccountWarnings({ ...shape, membership: "gold" }));
  assert.throws(() => readAccountWarnings({ ...shape, email: "" }));
  assert.throws(() =>
    readAccountWarnings({
      ...shape,
      businesses: [
        {
          ...shape.businesses[0],
          warnings: [{ ...shape.businesses[0]?.warnings[0], images: [1, 1] }],
        },
      ],
    }),
  );
  assert.equal(readAccountWarnings({ ...shape, membership: null }).membership, null);
});

test("a member and a signed-out visitor never reach the account's warnings or a draft", async () => {
  const member = fakePool("member", () => []);
  await assert.rejects(
    createModerationService(signedIn, member.pool).account(bound, "user_1"),
    denied(403),
  );
  await assert.rejects(
    createModerationService(signedIn, member.pool).warningDraft(bound, { business }),
    denied(403),
  );
  assert.ok(!member.queries.some((query) => /FROM auth_user u WHERE u\.id/.test(query.text)));
  assert.ok(!member.queries.some((query) => /FROM directory_business b/.test(query.text)));
  const guest = fakePool("owner", () => []);
  await assert.rejects(
    createModerationService(signedOut, guest.pool).account(new Headers(), "user_1"),
    denied(401),
  );
  await assert.rejects(
    createModerationService(signedOut, guest.pool).warningDraft(new Headers(), { business }),
    denied(401),
  );
  assert.equal(guest.connections(), 0);
});

test("the new warning's draft names the owner, and none once the account is erased", async () => {
  const { pool, queries } = fakePool("owner", (text) =>
    /FROM directory_business b JOIN auth_user u/.test(text)
      ? [
          {
            id: business,
            title: "Primjer djelatnost",
            city: "Tuzla",
            ownerId: "user_1",
            ownerName: "Primjer Vlasnik",
            suspended: false,
            count: 0,
          },
        ]
      : [],
  );
  const draft = await createModerationService(signedIn, pool).warningDraft(bound, { business });
  assert.equal(draft.business.ownerName, "Primjer Vlasnik");
  const read = queries.find((query) =>
    /FROM directory_business b JOIN auth_user u/.test(query.text),
  );
  assert.match(read?.text ?? "", /CASE WHEN u\.erased_at IS NULL THEN u\.name END AS "ownerName"/);
  assert.equal(writes(queries).length, 0);
});

function pickerRow(index: number, media: unknown = null) {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    title: `Primjer djelatnost ${index}`,
    city: "Tuzla",
    media,
    ownerId: "user_1",
    ownerName: "Primjer Vlasnik",
    count: 2,
  };
}
const pickerQuery = (queries: { text: string; values?: unknown[] }[]) =>
  queries.filter((query) => /AS "ownerName",\s+\(SELECT count\(\*\)::int/.test(query.text));

test("the business picker reads published businesses with owner and count, a page at a time", async () => {
  const logo = { kind: "logo", slot: 0, version: 3, width: 512, height: 512 };
  const rows = Array.from({ length: moderationPageSize + 1 }, (_, index) =>
    pickerRow(index, index === 0 ? { logo, cover: null, gallery: [] } : null),
  );
  const { pool, queries } = fakePool("owner", (text) =>
    /AS "ownerName",\s+\(SELECT count/.test(text) ? rows : [],
  );
  const found = await createModerationService(signedIn, pool).warningBusinesses(
    bound,
    2,
    " Vlasnik ",
  );
  const [list] = pickerQuery(queries);
  assert.ok(list);
  assert.deepEqual(list.values, [moderationPageSize + 1, 2 * moderationPageSize, "%Vlasnik%"]);
  assert.match(list.text, /b\.status = 'published' AND b\.deleted_at IS NULL/);
  assert.match(list.text, /u\.role <> 'owner'/);
  assert.match(list.text, /u\.name ILIKE \$3/);
  assert.equal(writes(queries).length, 0);
  assert.equal(found.hasMore, true);
  assert.equal(found.items.length, moderationPageSize);
  assert.equal(found.query, "Vlasnik");
  assert.equal(found.items[0]?.photo, `/api/business-media/public/${rows[0]?.id}/logo/0?v=3`);
  assert.equal(found.items[1]?.photo, null);
  assert.ok(!("media" in (found.items[0] ?? {})));
  // The browser's reader takes the answer and refuses another address for the photo.
  assert.equal(readWarningBusinesses(JSON.parse(JSON.stringify(found))).items.length, 30);
  assert.throws(() =>
    readWarningBusinesses({
      ...found,
      items: [{ ...found.items[0], photo: "https://example.invalid/x.png" }],
    }),
  );
  assert.throws(() =>
    readWarningBusinesses({ ...found, items: [{ ...found.items[0], count: 4 }] }),
  );
});

test("a member, a signed-out visitor and a bad page or search never reach the picker", async () => {
  const member = fakePool("member", () => []);
  await assert.rejects(
    createModerationService(signedIn, member.pool).warningBusinesses(bound, 0, null),
    denied(403),
  );
  assert.equal(pickerQuery(member.queries).length, 0);
  const guest = fakePool("owner", () => []);
  await assert.rejects(
    createModerationService(signedOut, guest.pool).warningBusinesses(new Headers(), 0, null),
    denied(401),
  );
  assert.equal(guest.connections(), 0);
  const wrong = fakePool("owner", () => []);
  for (const page of [-1, 1.5, 10000])
    await assert.rejects(
      createModerationService(signedIn, wrong.pool).warningBusinesses(bound, page, null),
      denied(400),
    );
  await assert.rejects(
    createModerationService(signedIn, wrong.pool).warningBusinesses(bound, 0, "a".repeat(81)),
    denied(400),
  );
  assert.equal(wrong.connections(), 0);
});

test("the picker is an administration endpoint with a page and a search only", async () => {
  const calls: unknown[][] = [];
  const handler = createModerationAdminHandler({
    service: () =>
      ({
        warningBusinesses: async (...args: unknown[]) => {
          calls.push(args);
          return { page: 1, hasMore: false, query: "Lipa", items: [] };
        },
      }) as never,
    baseURL: () => base,
  });
  const get = (path: string) => handler(new Request(new URL(path, base)));
  let response = await get("/api/admin/moderation/businesses?page=1&q=Lipa");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(calls[0]?.slice(1), [1, "Lipa"]);
  response = await get("/api/admin/moderation/businesses");
  assert.equal(response.status, 200);
  assert.deepEqual(calls[1]?.slice(1), [0, null]);
  for (const path of [
    "/api/admin/moderation/businesses?page=x",
    "/api/admin/moderation/businesses?page=1&page=2",
    "/api/admin/moderation/businesses?status=draft",
  ]) {
    response = await get(path);
    assert.equal(response.status, 400, path);
  }
  assert.equal(calls.length, 2);
});

function bannerRow(index: number, picture = true) {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    businessId: business,
    businessTitle: "Primjer djelatnost",
    ownerName: "Primjer Vlasnik",
    city: "Sarajevo",
    days: 7,
    credits: 400,
    width: picture ? 1600 : null,
    height: picture ? 1200 : null,
    createdAt: new Date("2026-12-10T12:40:00Z"),
    approvedAt: picture ? new Date("2026-12-10T13:00:00Z") : null,
    endsAt: picture ? new Date("2026-12-17T13:00:00Z") : null,
    showing: picture,
  };
}
function sponsoredPool(role: "owner" | "member", decided = [bannerRow(1)]) {
  return fakePool(role, (text) => {
    if (/count\(\*\) FILTER/.test(text)) return [{ pending: 2, approved: 31, rejected: 1 }];
    if (/LEFT JOIN promotion_banner_image i/.test(text)) return decided;
    if (/p\.status='pending' AND p\.paid_credits IS NOT NULL/.test(text)) return [];
  });
}

test("Sponzorisano lists the approved and the rejected banners with the three counts", async () => {
  const approved = sponsoredPool(
    "owner",
    Array.from({ length: decidedBannerPageSize + 1 }, (_, index) => bannerRow(index)),
  );
  const list = await createSponsoredAdmin(signedIn, approved.pool).list(bound, "approved", 1);
  assert.equal(list.state, "approved");
  assert.deepEqual(list.counts, { pending: 2, approved: 31, rejected: 1 });
  assert.equal(list.hasMore, true);
  assert.equal(list.banners.length, decidedBannerPageSize);
  const read = approved.queries.find((query) =>
    /LEFT JOIN promotion_banner_image i/.test(query.text),
  );
  assert.deepEqual(read?.values, [decidedBannerPageSize + 1, decidedBannerPageSize]);
  assert.match(read?.text ?? "", /p\.confirmed_by IS DISTINCT FROM p\.owner_id/);
  assert.match(read?.text ?? "", /CASE WHEN u\.erased_at IS NULL THEN u\.name END/);
  assert.equal(writes(approved.queries).length, 0);
  const first = list.banners[0];
  assert.ok(first && "approvedAt" in first);
  assert.equal(first.approvedAt, "2026-12-10T13:00:00.000Z");

  const rejected = sponsoredPool("owner", [bannerRow(1, false)]);
  const gone = await createSponsoredAdmin(signedIn, rejected.pool).list(bound, "rejected");
  assert.equal(gone.banners[0]?.width, null);
  const where = rejected.queries.find((query) =>
    /LEFT JOIN promotion_banner_image i/.test(query.text),
  );
  assert.match(where?.text ?? "", /p\.status='cancelled' AND p\.confirmed_at IS NULL/);
  assert.match(where?.text ?? "", /NOT EXISTS \(SELECT 1 FROM promotion_banner_image x/);

  const waiting = sponsoredPool("owner");
  const pending = await createSponsoredAdmin(signedIn, waiting.pool).list(bound);
  assert.equal(pending.state, "pending");
  assert.equal(pending.hasMore, false);
  assert.equal(pending.counts.pending, 2);
});

test("a member, a signed-out visitor and a bad list or page never reach the banners", async () => {
  const member = sponsoredPool("member");
  await assert.rejects(
    createSponsoredAdmin(signedIn, member.pool).list(bound, "approved"),
    denied(403),
  );
  assert.ok(!member.queries.some((query) => /promotion_order/.test(query.text)));
  const guest = sponsoredPool("owner");
  await assert.rejects(
    createSponsoredAdmin(signedOut, guest.pool).list(new Headers(), "rejected"),
    denied(401),
  );
  assert.equal(guest.connections(), 0);
  const wrong = sponsoredPool("owner");
  for (const [state, page] of [
    ["approved", -1],
    ["approved", 10000],
    ["pending", 1],
    ["cancelled", 0],
  ] as const)
    await assert.rejects(
      createSponsoredAdmin(signedIn, wrong.pool).list(bound, state as never, page),
      denied(400),
    );
  assert.equal(wrong.connections(), 0);
});

test("the banner lists have Bosnian addresses; an unknown one is the waiting list", () => {
  assert.equal(bannerListHref("pending"), "/administracija/sponzorisano");
  assert.equal(bannerListHref("approved"), "/administracija/sponzorisano?stanje=odobreni");
  assert.equal(
    bannerListHref("rejected", 2),
    "/administracija/sponzorisano?stanje=odbijeni&stranica=3",
  );
  assert.equal(bannerListOf("odobreni"), "approved");
  assert.equal(bannerListOf("odbijeni"), "rejected");
  for (const value of ["constructor", "__proto__", "", undefined, ["odobreni"]])
    assert.equal(bannerListOf(value), "pending");
});

function directory(role: "owner" | "member" | "guest", rows: unknown[] = []) {
  const fake = fakePool(role === "guest" ? "owner" : role, (text) =>
    /GROUP BY b\.category_id/.test(text) ? rows : [],
  );
  const accounts = {
    async read() {
      if (role === "guest") throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
      return actor(role);
    },
  } as unknown as AccountService;
  return {
    ...fake,
    service: createDirectoryService({
      accounts,
      auth: role === "guest" ? signedOut : signedIn,
      pool: fake.pool,
    }),
  };
}

test("Kategorije counts each main category as the public search finds it, for the administration", async () => {
  const { service, queries } = directory("owner", [{ categoryId: category, count: 4 }]);
  assert.deepEqual(await service.categoryCounts(bound), {
    items: [{ categoryId: category, count: 4 }],
    more: false,
  });
  const read = queries.find((query) => /GROUP BY b\.category_id/.test(query.text));
  // The public search's own conditions: published, owner approved and confirmed, not removed.
  assert.match(read?.text ?? "", /b\.deleted_at IS NULL AND b\.status = 'published'/);
  assert.match(read?.text ?? "", /u\.approval = 'approved' AND u\."emailVerified" = true/);
  assert.match(read?.text ?? "", /LIMIT 501/);
  assert.equal(writes(queries).length, 0);
  // The browser's reader.
  assert.equal(
    categoryCounts({ items: [{ categoryId: category, count: 4 }], more: false }).get(category),
    4,
  );
  for (const bad of [
    { items: [{ categoryId: category, count: 0 }], more: false },
    { items: [{ categoryId: "x", count: 1 }], more: false },
    {
      items: [
        { categoryId: category, count: 1 },
        { categoryId: category, count: 2 },
      ],
      more: false,
    },
    { items: [], more: "no" },
  ])
    assert.throws(() => categoryCounts(bad as never));

  const member = directory("member");
  await assert.rejects(member.service.categoryCounts(bound), denied(403));
  assert.ok(!member.queries.some((query) => /GROUP BY b\.category_id/.test(query.text)));
  const guest = directory("guest");
  await assert.rejects(guest.service.categoryCounts(new Headers()), denied(401));
  assert.equal(guest.connections(), 0);
});

test("the counts have an administration route and none on the public directory", async () => {
  const calls: string[] = [];
  const service = new Proxy(
    {
      async categoryCounts() {
        calls.push("categoryCounts");
        return { items: [], more: false };
      },
    },
    {
      get(target, key: string) {
        if (key in target) return target[key as keyof typeof target];
        return async () => {
          calls.push(key);
          return {};
        };
      },
    },
  ) as never;
  const handle = createDirectoryHttpHandler({ service, baseURL: base });
  let response = await handle(new Request(new URL("/api/directory/admin/categories", base)));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [], more: false });
  response = await handle(new Request(new URL("/api/directory/admin/categories?x=1", base)));
  assert.equal(response.status, 400);
  assert.deepEqual(calls, ["categoryCounts"]);
  const publicOnly = createPublicDirectoryHttpHandler(service);
  response = await publicOnly(new Request(new URL("/api/directory/admin/categories", base)));
  assert.equal(response.status, 404);
});

test("the owner's e-mail and name are read only on the administration's own pages", () => {
  const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  // The pages that show them stand behind the opening gate and the administration's own read.
  for (const page of [
    "app/(public)/administracija/opomene/nalog/[id]/page.tsx",
    "app/(public)/administracija/opomene/nova/page.tsx",
    "app/(public)/administracija/sponzorisano/page.tsx",
  ])
    assert.match(source(page), /\{\s*await requireOpen\(\);/, page);
  assert.match(
    source("app/(public)/administracija/opomene/nalog/[id]/page.tsx"),
    /readAdministrationPage\(/,
  );
  // The picker's endpoint lives under /api/admin only.
  assert.match(source("server/moderation-http.ts"), /path === "\/businesses"/);
  assert.match(source("lib/moderation.ts"), /const base = "\/api\/admin\/moderation";/);
  // The public profile and search columns never carry the owner's e-mail: it stands only in the
  // private lists' search (one's own businesses and the administration's), never the public one.
  const read = source("server/directory/read-service.ts");
  assert.doesNotMatch(read, /"ownerEmail"/);
  const publicSearch = read.slice(
    read.indexOf("const searchable = publicOnly"),
    read.indexOf(": privateSearchable;"),
  );
  assert.ok(publicSearch.length > 0);
  assert.doesNotMatch(publicSearch, /u\.email/);
  const outsidePrivate = read.replace(/export const privateSearchable =[^;]*;/, "");
  assert.doesNotMatch(outsidePrivate, /u\.email/);
  // The privacy note says who sees these and why.
  const privacy = readFileSync(new URL("../docs/handover/PRIVATNOST.md", import.meta.url), "utf8");
  assert.match(privacy, /Podaci o vlasniku djelatnosti u administraciji/);
});
