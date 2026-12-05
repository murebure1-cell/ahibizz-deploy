import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { categorySlug } from "../src/components/admin/responses";
import {
  categoryStep,
  type EarlierFacts,
  earlierUpgrade,
  type PreregistrationFile,
  type PreregistrationSnapshot,
  planPreregistrationImport,
  preregistrationEmail,
  readPreregistrationFile,
} from "../src/lib/preregistration-import";

// Made-up people and businesses only.
const id = (n: number) => `00200000-0000-4000-8000-0000000002${String(n).padStart(2, "0")}`;
const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const logo = {
  contentType: "image/png",
  base64: Buffer.from(png).toString("base64"),
  sha256: createHash("sha256").update(png).digest("hex"),
};
type Loose = Record<string, unknown>;
const entry = (n: number, change: Loose = {}): Loose => ({
  sourceId: id(n),
  owner: { name: `Osoba Primjer ${n}`, email: `osoba${n}@primjer.invalid` },
  business: {
    title: `Djelatnost Primjer ${n}`,
    description: "Izmišljena djelatnost.",
    contactEmail: `osoba${n}@primjer.invalid`,
    contactPhone: "+387 61 000 000",
    websiteUrl: null,
    addressLine: "Primjer ulica 1",
    city: "Tuzla",
    countryCode: "BA",
    latitude: null,
    longitude: null,
  },
  category: { name: "Zanatstvo", subcategory: "Stolari" },
  logo: null,
  notify: true,
  ...change,
});
const encode = (records: unknown[], change: Loose = {}) =>
  new TextEncoder().encode(
    JSON.stringify({
      format: "ahibizz-preregistration-import",
      version: 1,
      records,
      ...change,
    }),
  );
async function accepted(records: unknown[]): Promise<PreregistrationFile> {
  const read = await readPreregistrationFile(encode(records));
  assert.equal(read.ok, true, JSON.stringify(read));
  return (read as { file: PreregistrationFile }).file;
}
async function refused(bytes: Uint8Array) {
  const read = await readPreregistrationFile(bytes);
  assert.equal(read.ok, false);
  return (read as Extract<typeof read, { ok: false }>).problems;
}
const business = (n: number, change: Loose) => ({
  ...(entry(n).business as Loose),
  ...change,
});

test("a prepared file is read whole, with the app's own form of each field", async () => {
  const file = await accepted([
    entry(1, {
      business: business(1, {
        contactEmail: "Studio@Primjer.invalid",
        countryCode: "ba",
        websiteUrl: "https://primjer.invalid",
      }),
      logo,
    }),
    entry(2, { category: { name: "Zanatstvo", subcategory: null }, notify: false }),
  ]);
  assert.equal(file.records.length, 2);
  const [first, second] = file.records;
  assert.equal(first?.business.contactEmail, "studio@primjer.invalid");
  assert.equal(first?.business.countryCode, "BA");
  assert.equal(first?.business.websiteUrl, "https://primjer.invalid/");
  assert.deepEqual([...(first?.logo?.bytes ?? [])], [...png]);
  assert.equal(second?.category.subcategory, null);
  assert.equal(second?.notify, false);
  assert.equal(second?.logo, null);
});

test("the file as a whole is refused when it is not the agreed document", async () => {
  for (const bytes of [
    new Uint8Array(),
    new TextEncoder().encode("nije json"),
    Uint8Array.from([0xff, 0xfe, 0x00]),
    encode([]),
    encode(Array.from({ length: 51 }, (_, index) => entry(index + 1))),
    encode([entry(1)], { format: "ahibizz-business-import" }),
    encode([entry(1)], { version: 2 }),
    encode([entry(1)], { sourceArchiveSha256: "0".repeat(64) }),
    new TextEncoder().encode(JSON.stringify([entry(1)])),
  ])
    assert.deepEqual(await refused(bytes), [{ record: null, field: null, code: "INVALID_FILE" }]);
  assert.deepEqual(await refused(new Uint8Array(12 * 1024 * 1024 + 1).fill(32)), [
    { record: null, field: null, code: "FILE_TOO_LARGE" },
  ]);
});

test("every wrong field is named with the number of its record, and nothing is accepted", async () => {
  const problems = await refused(
    encode([
      entry(1),
      entry(2, {
        owner: { name: " ", email: "Osoba2@Primjer.invalid" },
        business: business(2, {
          title: "",
          contactPhone: "nazovi me",
          websiteUrl: "http://primjer.invalid",
          countryCode: "BIH",
        }),
        notify: "da",
      }),
      entry(3, { sourceId: "nije-uuid", category: { name: "Isto", subcategory: "isto" } }),
      entry(4, { business: business(4, { latitude: 44.5 }) }),
      "nije zapis",
    ]),
  );
  assert.deepEqual(problems, [
    { record: 2, field: "owner.name", code: "INVALID_FIELD" },
    { record: 2, field: "owner.email", code: "INVALID_FIELD" },
    { record: 2, field: "business.title", code: "INVALID_FIELD" },
    { record: 2, field: "business.contactPhone", code: "INVALID_FIELD" },
    { record: 2, field: "business.websiteUrl", code: "INVALID_FIELD" },
    { record: 2, field: "business.countryCode", code: "INVALID_FIELD" },
    { record: 2, field: "notify", code: "INVALID_FIELD" },
    { record: 3, field: "sourceId", code: "INVALID_FIELD" },
    { record: 3, field: "category.subcategory", code: "INVALID_FIELD" },
    { record: 4, field: "business.latitude", code: "INVALID_FIELD" },
    { record: 5, field: null, code: "INVALID_RECORD" },
  ]);
});

test("a field the file must not carry, or one it lacks, refuses the record", async () => {
  // Consents, the declaration of faith and anything of an account never come in with a file.
  for (const [field, value] of [
    ["consents", { terms: true }],
    ["declarationOfFaith", true],
    ["password", "tajna"],
    ["package", "business"],
    ["verified", true],
    ["status", "published"],
  ] as const)
    assert.deepEqual(await refused(encode([entry(1, { [field]: value })])), [
      { record: 1, field, code: "INVALID_RECORD" },
    ]);
  assert.deepEqual(
    await refused(encode([entry(1, { business: business(1, { sisterLed: true }) })])),
    [{ record: 1, field: "business.sisterLed", code: "INVALID_RECORD" }],
  );
  assert.deepEqual(
    await refused(
      encode([entry(1, { owner: { name: "Osoba Primjer", email: "a@b.invalid", role: "owner" } })]),
    ),
    [{ record: 1, field: "owner", code: "INVALID_FIELD" }],
  );
  const { notify: _notify, ...withoutNotify } = entry(1);
  assert.deepEqual(await refused(encode([withoutNotify])), [
    { record: 1, field: "notify", code: "INVALID_RECORD" },
  ]);
});

test("a logo must be the picture it says it is", async () => {
  for (const wrong of [
    { ...logo, contentType: "image/gif" },
    { ...logo, contentType: "image/jpeg" },
    { ...logo, sha256: "0".repeat(64) },
    { ...logo, base64: `${logo.base64.slice(0, -1)}*` },
    { ...logo, base64: "" },
    { ...logo, name: "logo.png" },
    "logo.png",
  ])
    assert.deepEqual(await refused(encode([entry(1, { logo: wrong })])), [
      { record: 1, field: "logo", code: "INVALID_LOGO" },
    ]);
});

test("one account per address: a repeated owner must be the same person with the same decision", async () => {
  const same = { name: "Haris Primjer", email: "haris@primjer.invalid" };
  const file = await accepted([entry(1, { owner: same }), entry(2, { owner: same }), entry(3)]);
  assert.equal(new Set(file.records.map((record) => record.owner.email)).size, 2);
  assert.deepEqual(
    await refused(
      encode([
        entry(1, { owner: same }),
        entry(2, { owner: { ...same, name: "Haris Drugi" } }),
        entry(3, { owner: same, notify: false }),
        entry(4, { owner: same, business: business(4, { title: " djelatnost  PRIMJER 1 " }) }),
        entry(1, { owner: { name: "Neko Treći", email: "treci@primjer.invalid" } }),
      ]),
    ),
    [
      { record: 2, field: "owner", code: "OWNER_MISMATCH" },
      { record: 3, field: "owner", code: "OWNER_MISMATCH" },
      { record: 4, field: "business.title", code: "DUPLICATE_BUSINESS" },
      { record: 5, field: "sourceId", code: "DUPLICATE_SOURCE" },
    ],
  );
});

test("the owner's address is taken only as an account keeps it", () => {
  assert.equal(preregistrationEmail("osoba@primjer.invalid"), "osoba@primjer.invalid");
  for (const wrong of [
    "Osoba@primjer.invalid",
    " osoba@primjer.invalid",
    "osoba@primjer",
    "osoba primjer@primjer.invalid",
    "osoba@primjer.invalid\r\nBcc: drugi@primjer.invalid",
    `${"a".repeat(250)}@primjer.invalid`,
    "a@b.c",
    null,
    42,
  ])
    assert.equal(preregistrationEmail(wrong), null, String(wrong));
});

const category = (n: number, name: string, parent: number | null = null) => ({
  id: `00300000-0000-4000-8000-0000000003${String(n).padStart(2, "0")}`,
  name,
  slug: categorySlug(name, parent === null ? undefined : "zanatstvo"),
  parentId:
    parent === null ? null : `00300000-0000-4000-8000-0000000003${String(parent).padStart(2, "0")}`,
});
const empty: PreregistrationSnapshot = { accounts: [], records: [], categories: [] };

test("the dry run says what would be created, record by record, and writes nothing", async () => {
  const file = await accepted([
    entry(1),
    entry(2, { notify: false }),
    entry(3, { category: { name: " zanatstvo ", subcategory: "Serviseri" } }),
  ]);
  const before = JSON.stringify(file.records.map(({ logo: _logo, ...rest }) => rest));
  const snapshot: PreregistrationSnapshot = { ...empty, categories: [category(1, "Zanatstvo")] };
  const kept = JSON.stringify(snapshot);
  const plan = planPreregistrationImport(file, snapshot);
  assert.equal(JSON.stringify(snapshot), kept);
  assert.equal(JSON.stringify(file.records.map(({ logo: _logo, ...rest }) => rest)), before);
  assert.equal(plan.blocked, false);
  assert.deepEqual(plan.counts, {
    records: 3,
    accounts: 3,
    businesses: 3,
    categories: 2,
    already: 0,
    upgraded: 0,
    unpublishable: 0,
    notify: 2,
    held: 1,
  });
  assert.deepEqual(
    plan.lines.map((line) => [
      line.number,
      line.title,
      line.state,
      line.notice,
      line.newCategories,
    ]),
    [
      [1, "Djelatnost Primjer 1", "create", "send", ["Zanatstvo / Stolari"]],
      [2, "Djelatnost Primjer 2", "create", "hold", []],
      [3, "Djelatnost Primjer 3", "create", "send", ["Zanatstvo / Serviseri"]],
    ],
  );
  assert.ok(plan.lines.every((line) => line.createsBusiness && !line.overPackage));
});

test("a second run of the same file creates nothing, by the source id", async () => {
  const file = await accepted([entry(1), entry(2), entry(3)]);
  const plan = planPreregistrationImport(file, {
    accounts: [1, 2].map((n) => ({
      email: `osoba${n}@primjer.invalid`,
      role: "member",
      approval: "pending",
      confirmed: true,
      businessLimit: 1,
      businesses: [{ title: `Djelatnost Primjer ${n}`, archived: false }],
    })),
    records: [
      { sourceId: id(1), email: "osoba1@primjer.invalid", notify: true, delivery: "sent" },
      { sourceId: id(2), email: "osoba2@primjer.invalid", notify: true, delivery: "waiting" },
      // Erased on request since: it is not brought back.
      { sourceId: id(3), email: null, notify: true, delivery: "waiting" },
    ],
    categories: [category(1, "Zanatstvo"), category(2, "Stolari", 1)],
  });
  assert.deepEqual(
    plan.lines.map((line) => [line.state, line.createsBusiness, line.notice]),
    [
      ["already", false, "sent"],
      ["already", false, "send"],
      ["erased", false, "none"],
    ],
  );
  assert.deepEqual(plan.counts, {
    records: 3,
    accounts: 0,
    businesses: 0,
    categories: 0,
    already: 3,
    upgraded: 0,
    unpublishable: 0,
    notify: 1,
    held: 0,
  });
  assert.equal(plan.blocked, false);
});

test("two new records for a person whose notice was claimed never plan another e-mail", async () => {
  const owner = { name: "Osoba Primjer", email: "dvije@fixture.invalid" };
  const file = await accepted([entry(2, { owner }), entry(3, { owner })]);
  for (const delivery of ["sent", "unconfirmed"] as const) {
    const plan = planPreregistrationImport(file, {
      ...empty,
      records: [{ sourceId: id(1), email: owner.email, notify: true, delivery }],
    });
    const notice = delivery === "sent" ? "sent" : "none";
    assert.deepEqual(
      plan.lines.map((line) => line.notice),
      [notice, notice],
    );
    assert.equal(plan.counts.notify, 0);
  }
});

test("an account that is already there is reused, by the address", async () => {
  const two = { name: "Haris Primjer", email: "haris@primjer.invalid" };
  const file = await accepted([
    entry(1),
    // The account keeps a business of this name: nothing is created for the record.
    entry(2, { business: business(2, { title: "  postojeća   DJELATNOST " }) }),
    entry(3, { owner: two }),
    entry(4, { owner: two }),
  ]);
  const plan = planPreregistrationImport(file, {
    accounts: [
      {
        email: "osoba1@primjer.invalid",
        role: "member",
        approval: "approved",
        confirmed: true,
        businessLimit: 3,
        businesses: [{ title: "Starija djelatnost", archived: false }],
      },
      {
        email: "osoba2@primjer.invalid",
        role: "member",
        approval: "pending",
        confirmed: true,
        businessLimit: 1,
        businesses: [{ title: "Postojeća djelatnost", archived: false }],
      },
    ],
    records: [],
    categories: [category(1, "Zanatstvo"), category(2, "Stolari", 1)],
  });
  assert.deepEqual(
    plan.lines.map((line) => [line.state, line.createsBusiness, line.overPackage]),
    [
      ["attach", true, false],
      ["attach", false, false],
      ["create", true, false],
      // The second business of one new account: both come in, published, and the line says the
      // package allows one.
      ["attach", true, true],
    ],
  );
  assert.deepEqual(
    {
      accounts: plan.counts.accounts,
      businesses: plan.counts.businesses,
      notify: plan.counts.notify,
    },
    { accounts: 1, businesses: 3, notify: 3 },
  );
  assert.equal(plan.blocked, false);
});

test("what the database holds can refuse a file that is itself in order", async () => {
  const file = await accepted([
    entry(1),
    entry(2),
    entry(3),
    entry(4, { category: { name: "Dvoznačno", subcategory: null } }),
    entry(5, { logo }),
    entry(6),
    entry(7),
    entry(8),
  ]);
  const plan = planPreregistrationImport(
    file,
    {
      accounts: [
        {
          email: "osoba1@primjer.invalid",
          role: "member",
          approval: "suspended",
          confirmed: false,
          businessLimit: 1,
          businesses: [],
        },
        {
          email: "osoba2@primjer.invalid",
          role: "owner",
          approval: "approved",
          confirmed: false,
          businessLimit: null,
          businesses: [],
        },
        // Somebody registered with her address and never confirmed it: the account may be a
        // stranger's, so it gets no business, whether it waits or was approved.
        {
          email: "osoba6@primjer.invalid",
          role: "member",
          approval: "pending",
          confirmed: false,
          businessLimit: 1,
          businesses: [],
        },
        {
          email: "osoba7@primjer.invalid",
          role: "member",
          approval: "approved",
          confirmed: false,
          businessLimit: 1,
          businesses: [],
        },
        // The same state with the address known to be hers is in order.
        {
          email: "osoba8@primjer.invalid",
          role: "member",
          approval: "pending",
          confirmed: true,
          businessLimit: 1,
          businesses: [],
        },
      ],
      records: [
        { sourceId: id(3), email: "druga@primjer.invalid", notify: true, delivery: "waiting" },
      ],
      categories: [
        category(1, "Zanatstvo"),
        category(2, "Stolari", 1),
        { ...category(3, "Dvoznačno"), slug: "dvoznacno-a" },
        { ...category(4, "dvoznačno"), slug: "dvoznacno-b" },
      ],
    },
    new Set([id(5)]),
  );
  assert.deepEqual(
    plan.lines.map((line) => line.problems),
    [
      ["ACCOUNT_SUSPENDED"],
      ["ACCOUNT_NOT_PERSONAL"],
      ["SOURCE_OTHER_ACCOUNT"],
      ["CATEGORY_CONFLICT"],
      ["LOGO_UNREADABLE"],
      ["ACCOUNT_UNCONFIRMED"],
      ["ACCOUNT_UNCONFIRMED"],
      [],
    ],
  );
  assert.equal(plan.blocked, true);
});

test("a category is found by name under its parent or created as the earlier import does", () => {
  const root = category(1, "Zanatstvo");
  const list = [root, category(2, "Stolari", 1)];
  assert.deepEqual(categoryStep(list, "  ZANATSTVO ", null), { kind: "found", category: root });
  assert.deepEqual(categoryStep(list, "Serviseri", root), {
    kind: "create",
    name: "Serviseri",
    slug: categorySlug("Serviseri", "zanatstvo"),
    parentId: root.id,
  });
  // The same name under another parent is another category.
  assert.equal(categoryStep(list, "Stolari", null).kind, "create");
  // An address name already taken by a category of another name is never reused.
  assert.deepEqual(categoryStep([{ ...root, name: "Nešto drugo" }], "Zanatstvo", null), {
    kind: "conflict",
  });
  // A subcategory moved under another main category (0076) keeps its address name and is found
  // there, also under a new name.
  const other = { ...category(3, "Čišćenje i održavanje"), slug: "ciscenje-i-odrzavanje" };
  const moved = {
    ...category(4, "Čišćenje prostora"),
    slug: categorySlug("Čišćenje i održavanje", "zanatstvo"),
    parentId: other.id,
  };
  assert.deepEqual(categoryStep([root, other, moved], "Čišćenje i održavanje", root), {
    kind: "found",
    category: moved,
  });
});

test("the migration keeps only where an account and a business came from", () => {
  const sql = readFileSync("db/migrations/0068_preregistrations.sql", "utf8");
  const statements = sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
  assert.match(statements, /CREATE TABLE preregistration_account/);
  assert.match(statements, /CREATE TABLE preregistration_record/);
  // No consent, no declaration, no name, address, phone or package in these tables.
  assert.doesNotMatch(
    statements,
    /consent|faith|declar|izjav|\bname\b|\bemail\b|phone|package|trial/i,
  );
  assert.doesNotMatch(statements, /ALTER TABLE|DROP |UPDATE |DELETE FROM/i);
});

test("each line that creates a business says what it would still lack, from the file alone", async () => {
  const file = await accepted([
    // Everything the file can carry: only what a file never holds is missing.
    entry(1, { logo, business: business(1, { latitude: 44.5, longitude: 18.7 }) }),
    // No subcategory where the main category has some, and nothing else either.
    entry(2, {
      category: { name: "Zanatstvo", subcategory: null },
      business: business(2, {
        description: null,
        contactPhone: null,
        addressLine: null,
        city: null,
      }),
    }),
    // A main category without subcategories asks for none.
    entry(3, { category: { name: "Ostalo", subcategory: null } }),
  ]);
  const plan = planPreregistrationImport(file, {
    ...empty,
    categories: [category(1, "Zanatstvo"), category(2, "Stolari", 1), category(3, "Ostalo")],
    // The first record was brought in earlier: it creates nothing and so lacks nothing here.
  });
  assert.deepEqual(
    plan.lines.map((line) => [line.number, line.category, line.city, line.gaps]),
    [
      [1, "Stolari", "Tuzla", ["cover", "hours"]],
      [
        2,
        "Zanatstvo",
        null,
        ["address", "mapPoint", "cover", "logo", "phone", "description", "hours", "subcategory"],
      ],
      [3, "Ostalo", "Tuzla", ["mapPoint", "cover", "logo", "hours"]],
    ],
  );
  const again = planPreregistrationImport(file, {
    ...empty,
    categories: [category(1, "Zanatstvo"), category(2, "Stolari", 1), category(3, "Ostalo")],
    records: [
      { sourceId: id(1), email: "osoba1@primjer.invalid", notify: true, delivery: "waiting" },
    ],
  });
  assert.deepEqual([again.lines[0]?.state, again.lines[0]?.gaps], ["already", []]);
});

// A record as an import before migration 0078 left it: the account waits, the business is a
// draft the import made and has not published.
const earlierFacts = (
  change: Partial<Omit<EarlierFacts, "business">> = {},
  business: Partial<EarlierFacts["business"]> = {},
): EarlierFacts => ({
  role: "member",
  approval: "pending",
  businessCreated: true,
  published: false,
  ...change,
  business: { status: "draft", removed: false, ownedByAccount: true, held: false, ...business },
});

test("a record of the earlier model is brought up to date, once", () => {
  assert.equal(earlierUpgrade(earlierFacts()), "upgrade");
  // An account the administration approved by hand since still has its draft to publish.
  assert.equal(earlierUpgrade(earlierFacts({ approval: "approved" })), "upgrade");
  // What the current import leaves, and what an upgrade leaves: nothing more to do.
  assert.equal(
    earlierUpgrade(
      earlierFacts({ approval: "approved", published: true }, { status: "published" }),
    ),
    "none",
  );
  // Published by the administration itself in between: only the account still waits.
  assert.equal(earlierUpgrade(earlierFacts({}, { status: "published" })), "upgrade");
  assert.equal(
    earlierUpgrade(earlierFacts({ approval: "approved" }, { status: "published" })),
    "none",
  );
  // A business the account already kept is not the import's to publish; the account is approved.
  assert.equal(earlierUpgrade(earlierFacts({ businessCreated: false })), "upgrade");
  assert.equal(
    earlierUpgrade(earlierFacts({ businessCreated: false, approval: "approved" })),
    "none",
  );
});

test("a suspended or administrative account is left as it is", () => {
  assert.equal(earlierUpgrade(earlierFacts({ approval: "suspended" })), "none");
  assert.equal(earlierUpgrade(earlierFacts({ role: "owner" })), "none");
});

test("a draft that cannot be published any more is told apart", () => {
  for (const business of [
    { removed: true, status: "archived" },
    { status: "archived" },
    { status: "pending" },
    { ownedByAccount: false },
    { held: true },
  ])
    for (const approval of ["pending", "approved"])
      assert.equal(
        earlierUpgrade(earlierFacts({ approval }, business)),
        "unpublishable",
        JSON.stringify(business),
      );
});

test("the dry run counts and names earlier records that will be brought up to date", async () => {
  const file = await accepted([entry(1), entry(2), entry(3), entry(4), entry(5)]);
  const plan = planPreregistrationImport(file, {
    accounts: [1, 2, 3].map((n) => ({
      email: `osoba${n}@primjer.invalid`,
      role: "member",
      approval: n === 3 ? "approved" : "pending",
      confirmed: true,
      businessLimit: 1,
      businesses: [{ title: `Djelatnost Primjer ${n}`, archived: n === 2 }],
    })),
    records: [
      {
        sourceId: id(1),
        email: "osoba1@primjer.invalid",
        notify: true,
        delivery: "sent",
        upgrade: "upgrade",
      },
      {
        sourceId: id(2),
        email: "osoba2@primjer.invalid",
        notify: true,
        delivery: "sent",
        upgrade: "unpublishable",
      },
      { sourceId: id(3), email: "osoba3@primjer.invalid", notify: true, delivery: "sent" },
      // Erased since: whatever its rows say, it is not brought back or up to date.
      { sourceId: id(4), email: null, notify: true, delivery: "sent", upgrade: "upgrade" },
    ],
    categories: [category(1, "Zanatstvo"), category(2, "Stolari", 1)],
  });
  assert.deepEqual(
    plan.lines.map((line) => [line.state, line.createsBusiness, line.notice]),
    [
      // The e-mail went out with the earlier import and is not planned again.
      ["upgraded", false, "sent"],
      ["unpublishable", false, "sent"],
      ["already", false, "sent"],
      ["erased", false, "none"],
      ["create", true, "send"],
    ],
  );
  assert.deepEqual(plan.counts, {
    records: 5,
    accounts: 1,
    businesses: 1,
    categories: 0,
    already: 2,
    upgraded: 1,
    unpublishable: 1,
    notify: 1,
    held: 0,
  });
  // A draft that cannot be published does not refuse the file.
  assert.equal(plan.blocked, false);
});
