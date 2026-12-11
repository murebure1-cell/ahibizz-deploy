import assert from "node:assert/strict";
import test from "node:test";
import {
  adminAccountPath,
  adminAccountQuery,
  readAdminAccountDecision,
  readAdminAccountPage,
} from "../src/lib/admin-accounts";

const member = {
  id: "member_1",
  name: "Probni član",
  email: "clan@example.invalid",
  emailVerified: true,
  role: "member",
  approval: "pending",
  locale: "bs",
  appearance: "system",
};
const query = adminAccountQuery("pending", 1);
const counts = { all: 3, unverified: 1, active: 1, pending: 1, suspended: 0 };
const details = {
  member_1: { createdAt: "2026-12-10T08:00:00.000Z", businesses: 1, package: "basic" },
};
const page = {
  accounts: [member],
  approval: "pending",
  page: 1,
  hasMore: false,
  limit: 30,
  counts,
  details,
};
const shown = { ...page, skipped: 0 };

test("account search emits bounded, explicit filters and literal encoded user input", () => {
  const next = adminAccountQuery("approved", 2, "  A_% & Ć  ");
  const url = new URL(adminAccountPath(next), "https://app.example.invalid");
  assert.equal(url.pathname, "/api/admin/accounts");
  assert.deepEqual(
    [...url.searchParams],
    [
      ["approval", "approved"],
      ["page", "2"],
      ["q", "A_% & Ć"],
    ],
  );
  assert.equal(new URL(adminAccountPath(query), url).searchParams.has("q"), false);
  for (const value of [0, -1, 1001, 1.5, NaN, Number.MAX_SAFE_INTEGER])
    assert.throws(() => adminAccountQuery("pending", value));
  for (const value of ["x".repeat(81), "name\u0085other", "name\0other"])
    assert.throws(() => adminAccountQuery("pending", 1, value));
  assert.throws(() => adminAccountQuery("unexpected" as "pending", 1));
});

test("account pages reject foreign filters, unknown statuses, duplicate IDs and hidden extras", () => {
  assert.deepEqual(readAdminAccountPage(page, query), shown);
  const owner = { ...member, id: "owner_1", role: "owner" };
  assert.equal(
    readAdminAccountPage(
      { ...page, accounts: [owner], details: { owner_1: details.member_1 } },
      query,
    ).accounts[0]?.role,
    "owner",
  );
  for (const value of [
    { ...page, approval: "approved" },
    { ...page, page: 2 },
    { ...page, limit: 100 },
    { ...page, hasMore: "false" },
    {
      ...page,
      accounts: Array.from({ length: 31 }, (_, index) => ({ ...member, id: `u${index}` })),
    },
    { ...page, privateToken: "private" },
    { ...page, counts: { ...counts, all: -1 } },
    { ...page, counts: { ...counts, hidden: 1 } },
    { ...page, details: null },
    { ...page, details: [] },
    null,
    [],
  ])
    assert.throws(() => readAdminAccountPage(value, query));
});

test("a bad row is left out on its own and the rest of the page stands", () => {
  for (const bad of [
    { ...member, approval: "approved" },
    { ...member, approval: "deleted" },
    { ...member, role: "administrator" },
    { ...member, token: "private" },
    { ...member, name: "unsafe\nname" },
    { ...member, id: "../../someone" },
    { ...member, emailVerified: 1 },
    { ...member, locale: { toString: () => "bs" } },
    member,
  ]) {
    const read = readAdminAccountPage({ ...page, accounts: [member, bad] }, query);
    assert.deepEqual(read.accounts, [member], JSON.stringify(bad));
    assert.equal(read.skipped, 1);
    assert.equal(JSON.stringify(read).includes("private"), false);
  }
  // A detail that is missing or odd is not shown; details of others are never read.
  for (const value of [
    {},
    { member_1: { ...details.member_1, package: "enterprise" } },
    { member_1: { ...details.member_1, token: "private" } },
  ])
    assert.deepEqual(readAdminAccountPage({ ...page, details: value }, query).details, {});
  assert.deepEqual(
    readAdminAccountPage(
      { ...page, details: { ...details, someone_else: details.member_1 } },
      query,
    ).details,
    details,
  );
});

test("account decision cannot acknowledge another user, owner or different requested state", () => {
  const account = { ...member, approval: "approved" };
  assert.deepEqual(readAdminAccountDecision({ account }, member.id, "approved"), account);
  for (const value of [
    { account: { ...account, id: "another_member" } },
    { account: { ...account, role: "owner" } },
    { account: { ...account, approval: "suspended" } },
    { account: { ...account, password: "private" } },
    { account, extra: "private" },
    { ok: true },
  ])
    assert.throws(() => readAdminAccountDecision(value, member.id, "approved"));
});

test("each filter of Članovi accepts only the people it names", () => {
  const unverified = { ...member, approval: "approved", emailVerified: false };
  const active = { ...member, id: "member_2", approval: "approved" };
  const both = {
    ...page,
    accounts: [unverified, active],
    details: { member_1: details.member_1, member_2: details.member_1 },
  };
  assert.equal(
    readAdminAccountPage({ ...both, approval: "all" }, adminAccountQuery("all", 1)).accounts.length,
    2,
  );
  for (const filter of ["unverified", "active"] as const) {
    const read = readAdminAccountPage({ ...both, approval: filter }, adminAccountQuery(filter, 1));
    assert.equal(read.accounts.length, 1);
    assert.equal(read.skipped, 1);
  }
  assert.equal(
    readAdminAccountPage(
      { ...page, approval: "unverified", accounts: [unverified] },
      adminAccountQuery("unverified", 1),
    ).accounts[0]?.emailVerified,
    false,
  );
});
