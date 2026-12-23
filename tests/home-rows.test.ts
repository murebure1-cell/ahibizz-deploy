import assert from "node:assert/strict";
import test from "node:test";
import { directorySearchSuffix } from "../src/lib/directory-navigation";
import { canonicalSavedSearch } from "../src/lib/saved-search";
import { readBusinessOwner } from "../src/server/directory/business-owner";
import {
  homeMoreSpecs,
  homeRowLimit,
  homeRowSpecs,
  homeRows,
  readHomeRows,
} from "../src/server/directory/home-rows";
import { createPublicDirectoryService } from "../src/server/directory/read-service";

const ids = {
  food: "10000000-0000-4000-8000-000000000001",
  restaurant: "10000000-0000-4000-8000-000000000002",
  services: "10000000-0000-4000-8000-000000000003",
  mechanic: "10000000-0000-4000-8000-000000000004",
  electrician: "10000000-0000-4000-8000-000000000005",
  auto: "2db05320-d43a-442b-bde9-c8731f79cd7e",
  health: "10000000-0000-4000-8000-000000000006",
  butchers: "307a521e-4480-42f9-ae1d-13863e472b1f",
  home: "10000000-0000-4000-8000-000000000007",
};
const categories = [
  { id: ids.food, slug: "ugostiteljski-objekti", parentId: null },
  { id: ids.restaurant, slug: "ugostiteljski-objekti-restoran", parentId: ids.food },
  { id: ids.services, slug: "servisi", parentId: null },
  { id: ids.mechanic, slug: "servisi-automehanicar", parentId: ids.services },
  { id: ids.electrician, slug: "servisi-autoelektricar", parentId: ids.services },
  { id: ids.auto, slug: "auto-moto-servisi", parentId: null },
  { id: ids.health, slug: "ljepota-i-zdravlje", parentId: null },
  { id: ids.butchers, slug: "mesnice", parentId: null },
  { id: ids.home, slug: "sve-za-dom", parentId: null },
];

function row(id: string, rowKey: string) {
  return {
    rowKey,
    id,
    ownerId: "private-owner",
    title: `Djelatnost ${id.slice(-1)}`,
    categoryId: ids.food,
    subcategoryId: ids.restaurant,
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

test("home rows resolve their categories by slug and link to the same search filter", () => {
  const specs = homeRowSpecs(categories, "Tuzla");
  assert.deepEqual(
    specs.map(({ key }) => key),
    ["restaurants", "autoServices", "health", "women", "butchers", "forHome"],
  );
  const byKey = Object.fromEntries(specs.map((spec) => [spec.key, spec]));
  assert.deepEqual(byKey.restaurants?.subcategoryIds, [ids.restaurant]);
  assert.equal(
    byKey.restaurants?.href,
    `/pretraga?categoryId=${ids.food}&subcategoryId=${ids.restaurant}&mjesto=Tuzla`,
  );
  // Autoservisi reads the repair subcategories, and Auto-moto servisi only for a business
  // without a subcategory: a car wash or a driving school under it is not a repair shop.
  assert.deepEqual(byKey.autoServices?.categoryIds, []);
  assert.deepEqual(byKey.autoServices?.bareCategoryIds, [ids.auto]);
  assert.deepEqual(byKey.autoServices?.subcategoryIds, [ids.mechanic, ids.electrician]);
  // "Pogledaj sve" opens the search with all three sources, as the row reads them.
  assert.equal(byKey.autoServices?.href, "/pretraga?red=autoservisi&mjesto=Tuzla");
  assert.deepEqual(byKey.health?.categoryIds, [ids.health]);
  assert.equal(byKey.women?.womenOnly, true);
  assert.equal(byKey.women?.href, "/pretraga?zene=1&mjesto=Tuzla");
  assert.equal(homeRowSpecs(categories)[3]?.href, "/pretraga?zene=1");
  // A category missing on the database leaves its row out; "Za žene" needs none.
  const sparse = homeRowSpecs([
    { id: ids.services, slug: "servisi", parentId: null },
    { id: ids.mechanic, slug: "servisi-automehanicar", parentId: ids.services },
  ]);
  assert.deepEqual(
    sparse.map(({ key }) => key),
    ["autoServices", "women"],
  );
  assert.equal(
    sparse[0]?.href,
    `/pretraga?categoryId=${ids.services}&subcategoryId=${ids.mechanic}`,
  );
  // After migration 0076 the two subcategories sit under Auto-moto servisi with the same ids
  // and slugs: the row reads the same sources and "Pogledaj sve" keeps the same link.
  const moved = categories.map((category) =>
    category.id === ids.mechanic || category.id === ids.electrician
      ? { ...category, parentId: ids.auto }
      : category,
  );
  const autoRow = homeRowSpecs(moved, "Tuzla").find(({ key }) => key === "autoServices");
  assert.deepEqual(autoRow?.categoryIds, []);
  assert.deepEqual(autoRow?.bareCategoryIds, [ids.auto]);
  assert.deepEqual(autoRow?.subcategoryIds, [ids.mechanic, ids.electrician]);
  assert.equal(autoRow?.href, "/pretraga?red=autoservisi&mjesto=Tuzla");
  // Only the mechanic left on a database: the link names it under its new main category.
  const movedSparse = homeRowSpecs([
    { id: ids.mechanic, slug: "servisi-automehanicar", parentId: ids.auto },
  ]);
  // A car wash under Auto-moto servisi is not one of the row's sources.
  const wash = "2db05320-d43a-442b-bde9-c8731f79cd7f";
  const withWash = homeRowSpecs([
    ...moved,
    { id: wash, slug: "auto-moto-servisi-auto-praonica", parentId: ids.auto },
  ]).find(({ key }) => key === "autoServices");
  assert.equal(withWash?.subcategoryIds.includes(wash), false);
  assert.equal(withWash?.categoryIds.includes(ids.auto), false);
  assert.equal(
    movedSparse[0]?.href,
    `/pretraga?categoryId=${ids.auto}&subcategoryId=${ids.mechanic}`,
  );
  // A slug on the wrong level is not taken for the row.
  assert.deepEqual(
    homeRowSpecs([{ id: ids.butchers, slug: "mesnice", parentId: ids.food }]).map(({ key }) => key),
    ["women"],
  );
});

test("every home row comes from one LATERAL query with public conditions, blocks and seven cards", async () => {
  const queries: { sql: string; values: unknown[] }[] = [];
  const database = {
    async query(sql: string, values: unknown[] = []) {
      queries.push({ sql, values });
      return {
        rows: [
          row("20000000-0000-4000-8000-000000000001", "restaurants"),
          row("20000000-0000-4000-8000-000000000002", "restaurants"),
          { ...row("20000000-0000-4000-8000-000000000003", "women"), bookable: true },
        ],
      };
    },
  };
  const specs = homeRowSpecs(categories, "Tuzla");
  const rows = await readHomeRows(database, specs, { place: "Tuzla", blockViewer: "viewer-1" });
  assert.equal(queries.length, 1);
  const [{ sql, values }] = queries as [{ sql: string; values: unknown[] }];
  assert.match(
    sql,
    /FROM \(VALUES \(0, \$1::text, \$2::uuid\[\], \$3::uuid\[\], \$4::uuid\[\], \$5::boolean\)/,
  );
  assert.match(sql, /CROSS JOIN LATERAL \(/);
  assert.equal((sql.match(/LATERAL/g) ?? []).length, 1);
  // Exactly the public conditions of the search, so the partial indexes of 0074 apply.
  assert.match(
    sql,
    /b\.deleted_at IS NULL AND b\.status = 'published' AND u\.approval = 'approved'/,
  );
  assert.match(sql, /b\.category_id = ANY\(k\.category_ids\)/);
  assert.match(sql, /b\.subcategory_id = ANY\(k\.subcategory_ids\)/);
  assert.match(sql, /b\.subcategory_id IS NULL AND b\.category_id = ANY\(k\.bare_category_ids\)/);
  assert.match(sql, /k\.women_only AND b\.women_only_service/);
  // A paid place first in its row, then the newest.
  assert.match(sql, /\) DESC, b\.published_at DESC NULLS LAST, b\.id DESC\s+LIMIT \$\d+/);
  assert.match(sql, /promotion\.kind='category'[\s\S]*AS sponsored/);
  assert.match(sql, /ORDER BY k\.ord, x\.sponsored DESC/);
  assert.match(sql, /NOT EXISTS \(SELECT 1 FROM people_block pb WHERE pb\.actor_id=\$\d+/);
  assert.match(sql, /~\* \$\d+/);
  assert.equal(values.at(-1), homeRowLimit);
  assert.equal(homeRowLimit, 7);
  assert.ok(values.includes("viewer-1"));
  assert.ok(values.includes("^Tuzla($|[^[:alpha:]])"));
  // Only a paid Sponzorisano place moves a card forward (owner, 2026-12-07); no package or payment.
  assert.doesNotMatch(
    sql,
    /wallet_|paypal|account_package p WHERE p\.user_id=b\.owner_user_id\)\s*DESC/,
  );
  assert.equal(values.length, specs.length * 5 + 3);
  assert.deepEqual(
    rows.get("restaurants")?.map(({ id }) => id),
    ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000002"],
  );
  const [card] = rows.get("women") ?? [];
  assert.ok(card);
  for (const hidden of ["rowKey", "ownerId", "status", "version", "moderationReturn"])
    assert.equal(hidden in card, false, hidden);
  assert.equal(rows.has("butchers"), false);
  // Each card says whether it takes bookings, by the public booking's own rule; no migration.
  assert.match(
    sql,
    /EXISTS \(SELECT 1 FROM booking_settings s\s+WHERE s\.business_id = b\.id AND s\.enabled AND jsonb_array_length\(s\.windows\) > 0/,
  );
  assert.match(sql, /bs\.id = ANY\(s\.service_ids\) AND bs\.active\)\) AS bookable/);
  assert.equal(card.bookable, true);
  assert.equal("bookable" in (rows.get("restaurants")?.[0] ?? {}), false);
});

test("home rows ask nothing without rows or a database and hide when the read fails", async () => {
  let calls = 0;
  const empty = await readHomeRows(
    {
      async query() {
        calls++;
        return { rows: [] };
      },
    },
    [],
  );
  assert.equal(empty.size, 0);
  assert.equal(calls, 0);
  const unconfigured = {
    configured: () => false,
    query: async () => {
      calls++;
      return { rows: [] };
    },
  };
  assert.equal(
    await homeRows(categories, {}, unconfigured as unknown as Parameters<typeof homeRows>[2]),
    null,
  );
  const failing = {
    configured: () => true,
    query: async () => {
      throw new Error("down");
    },
  };
  assert.equal(
    await homeRows(categories, {}, failing as unknown as Parameters<typeof homeRows>[2]),
    null,
  );
  assert.equal(calls, 0);
});

test("the Autoservisi search reads the row's sources and keeps them in the address", async () => {
  assert.equal(directorySearchSuffix({ red: "autoservisi", page: "2" }), "?red=autoservisi&page=2");
  assert.equal(directorySearchSuffix({ red: "nesto" }), "");
  assert.equal(canonicalSavedSearch("?red=autoservisi"), "?red=autoservisi");
  const queries: { sql: string; values: unknown[] }[] = [];
  const service = createPublicDirectoryService({
    database: {
      async query(sql: string, values: unknown[] = []) {
        queries.push({ sql, values });
        return { rows: [] };
      },
    },
  });
  await service.listPublic({}, false, null, {
    categoryIds: [],
    subcategoryIds: [ids.mechanic, ids.electrician],
    bareCategoryIds: [ids.auto],
  });
  const search = queries.at(-1);
  assert.ok(search);
  assert.match(search.sql, /b\.category_id = ANY\(\$\d+::uuid\[\]\) OR b\.subcategory_id = ANY/);
  assert.match(search.sql, /b\.subcategory_id IS NULL AND b\.category_id = ANY\(\$\d+::uuid\[\]\)/);
  assert.ok(search.values.some((value) => JSON.stringify(value) === JSON.stringify([ids.auto])));
  assert.ok(
    search.values.some(
      (value) => JSON.stringify(value) === JSON.stringify([ids.mechanic, ids.electrician]),
    ),
  );
});

test("every other main category gets its own row, without what a fixed row already shows", () => {
  const cafe = "10000000-0000-4000-8000-000000000008";
  const school = "10000000-0000-4000-8000-000000000009";
  const all = [
    ...categories,
    { id: cafe, slug: "ugostiteljski-objekti-kafic", parentId: ids.food },
    { id: school, slug: "obrazovanje", parentId: null, name: "Obrazovanje" },
  ];
  const more = homeMoreSpecs(all, homeRowSpecs(all, "Tuzla"), "Tuzla");
  const by = (id: string) => more.find(({ key }) => key === `kategorija:${id}`);
  // Whole categories of fixed rows get no second row.
  for (const id of [ids.health, ids.butchers, ids.home]) assert.equal(by(id), undefined);
  // Restorani shows the restaurants; every other kind gets a row of its own, and the
  // category's row keeps only the businesses without a subcategory.
  const kind = more.find(({ key }) => key === `vrsta:${cafe}`);
  assert.deepEqual(kind?.subcategoryIds, [cafe]);
  assert.deepEqual([kind?.categoryIds, kind?.bareCategoryIds], [[], []]);
  assert.equal(kind?.href, `/pretraga?categoryId=${ids.food}&subcategoryId=${cafe}&mjesto=Tuzla`);
  assert.equal(
    more.some(({ key }) => key === `vrsta:${ids.restaurant}`),
    false,
  );
  assert.deepEqual(by(ids.food)?.categoryIds, []);
  assert.deepEqual(by(ids.food)?.subcategoryIds, []);
  assert.deepEqual(by(ids.food)?.bareCategoryIds, [ids.food]);
  // Autoservisi already reads the bare category and it has no other subcategory: no row.
  assert.equal(by(ids.auto), undefined);
  assert.deepEqual(by(school)?.categoryIds, [school]);
  assert.equal(by(school)?.title, "Obrazovanje");
  assert.equal(by(school)?.href, `/pretraga?categoryId=${school}&mjesto=Tuzla`);
});

test("a business names its owner and links the name only to a public personal profile", async () => {
  const seen: string[] = [];
  const database = (rows: unknown[]) => ({
    configured: () => true,
    async query(sql: string) {
      seen.push(sql);
      return { rows };
    },
  });
  type Db = Parameters<typeof readBusinessOwner>[2];
  assert.deepEqual(
    await readBusinessOwner("b", null, database([{ id: "u", name: " Amra ", open: true }]) as Db),
    {
      id: "u",
      name: "Amra",
      open: true,
    },
  );
  // Without a public personal profile the name stands alone, with no link.
  assert.equal(
    (await readBusinessOwner("b", null, database([{ id: "u", name: "Amra", open: false }]) as Db))
      ?.open,
    false,
  );
  assert.match(seen[0] ?? "", /p.is_public = true/);
  assert.match(seen[0] ?? "", /u.approval = 'approved'/);
  assert.match(seen[0] ?? "", /b.status = 'published'/);
  assert.equal(await readBusinessOwner("b", null, database([]) as Db), null);
  const failing = { configured: () => true, query: async () => Promise.reject(new Error("x")) };
  assert.equal(await readBusinessOwner("b", null, failing as unknown as Db), null);
});
