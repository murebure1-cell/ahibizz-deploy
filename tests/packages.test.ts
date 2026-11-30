import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  type AccountPackageSnapshot,
  businessLimitReached,
  isPackageId,
  packageBusinessLimit,
  packageIds,
  packageName,
  packageUnitLimit,
  readAccountPackage,
  unitAllowance,
  unitCeiling,
  unitLimitReached,
  unitLimitShown,
} from "../src/lib/packages";
import { packageInput, packageTarget } from "../src/server/account-package";
import { createAccountPackageHttpHandler } from "../src/server/account-package-http";
import { AccountAccessError } from "../src/server/auth/accounts";

test("the three packages carry the limits the owner set", () => {
  assert.deepEqual([...packageIds], ["basic", "startup", "business"]);
  assert.deepEqual(packageIds.map(packageBusinessLimit), [1, 3, 10]);
  assert.deepEqual(packageIds.map(packageName), ["Basic", "Startup", "Business"]);
  for (const other of ["premium", "Basic", "", null, 1, undefined])
    assert.equal(isPackageId(other), false);
});

const snapshot: AccountPackageSnapshot = {
  id: "member-1",
  subjectLabel: "Fixture owner",
  identity: "owner@package-fixture.invalid",
  package: "startup",
  version: 2,
  businesses: 2,
  businessLimit: 3,
  lastDecision: {
    previousPackage: "basic",
    package: "startup",
    reason: "Dogovoreno",
    actorName: "Administrator",
    at: "2026-11-25T10:00:00.000Z",
  },
};

test("an account's package is read only for the account that was asked about", () => {
  assert.deepEqual(readAccountPackage(snapshot, "member-1"), snapshot);
  const untouched = {
    ...snapshot,
    package: "basic",
    version: 0,
    businessLimit: 1,
    lastDecision: null,
  };
  assert.deepEqual(readAccountPackage(untouched, "member-1"), untouched);
  for (const wrong of [
    null,
    [],
    { ...snapshot, id: "member-2" },
    { ...snapshot, package: "premium" },
    { ...snapshot, businessLimit: 10 },
    { ...snapshot, businesses: -1 },
    { ...snapshot, version: 1.5 },
    { ...snapshot, extra: true },
    { ...snapshot, lastDecision: null },
    { ...untouched, package: "startup", businessLimit: 3 },
    { ...snapshot, lastDecision: { ...snapshot.lastDecision, package: "business" } },
    { ...snapshot, lastDecision: { ...snapshot.lastDecision, previousPackage: "startup" } },
    { ...snapshot, lastDecision: { ...snapshot.lastDecision, at: "yesterday" } },
    { ...snapshot, lastDecision: { ...snapshot.lastDecision, reason: "" } },
  ])
    assert.throws(() => readAccountPackage(wrong, "member-1"), JSON.stringify(wrong));
});

test("a package change needs a known package, the current version and a reason", () => {
  assert.deepEqual(
    packageInput({ package: "business", expectedVersion: 0, reason: " Uplata \r\n" }),
    {
      package: "business",
      expectedVersion: 0,
      reason: "Uplata",
    },
  );
  for (const wrong of [
    null,
    [],
    { package: "premium", expectedVersion: 0, reason: "x" },
    { package: "basic", expectedVersion: -1, reason: "x" },
    { package: "basic", expectedVersion: "0", reason: "x" },
    { package: "basic", expectedVersion: 0, reason: " " },
    { package: "basic", expectedVersion: 0, reason: "x".repeat(501) },
    { package: "basic", expectedVersion: 0, reason: "a\u0000b" },
    { package: "basic", expectedVersion: 0, reason: "x", userId: "member-2" },
    { package: "basic", expectedVersion: 0 },
  ])
    assert.throws(
      () => packageInput(wrong),
      (error) => error instanceof AccountAccessError && error.status === 400,
      JSON.stringify(wrong),
    );
  assert.equal(packageTarget("member_1-A"), "member_1-A");
  for (const wrong of ["", "a/b", "a b", "x".repeat(129)])
    assert.throws(() => packageTarget(wrong), AccountAccessError);
});

test("the package route reads freely but writes only same-origin JSON", async () => {
  const baseURL = "https://fixture.example.invalid";
  const calls: unknown[][] = [];
  const service = {
    read: async (_headers: Headers, id: string) => {
      calls.push(["read", id]);
      return { ...snapshot, id };
    },
    decide: async (_headers: Headers, id: string, input: unknown) => {
      calls.push(["decide", id, input]);
      return { ...snapshot, id };
    },
  };
  const api = createAccountPackageHttpHandler(service, baseURL);
  const send = (path: string, init: RequestInit = {}) =>
    api(new Request(`${baseURL}${path}`, init));
  const body = JSON.stringify({ package: "startup", expectedVersion: 0, reason: "Dogovoreno" });
  const json = { origin: baseURL, "content-type": "application/json" };

  const read = await send("/api/admin/packages/member-1");
  assert.equal(read.status, 200);
  assert.equal(read.headers.get("cache-control"), "no-store");
  assert.equal((await send("/api/admin/packages/member-1?x=1")).status, 400);
  assert.equal((await send("/api/admin/packages/a%20b")).status, 400);
  assert.equal((await send("/api/admin/packages/member-1", { method: "DELETE" })).status, 405);
  assert.equal(
    (
      await send("/api/admin/packages/member-1", {
        method: "PUT",
        body,
        headers: { ...json, origin: "https://other.invalid" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await send("/api/admin/packages/member-1", {
        method: "PUT",
        body,
        headers: { origin: baseURL, "content-type": "text/plain" },
      })
    ).status,
    415,
  );
  assert.equal(
    (
      await send("/api/admin/packages/member-1", {
        method: "PUT",
        body: '{"package":"basic","package":"business","expectedVersion":0,"reason":"x"}',
        headers: json,
      })
    ).status,
    400,
  );
  assert.deepEqual(calls, [["read", "member-1"]]);
  assert.equal(
    (await send("/api/admin/packages/member-1", { method: "PUT", body, headers: json })).status,
    200,
  );
  assert.deepEqual(calls[1], ["decide", "member-1", JSON.parse(body)]);

  const refusing = createAccountPackageHttpHandler(
    {
      read: async () => {
        throw new AccountAccessError(409, "TARGET_NOT_ELIGIBLE");
      },
      decide: async () => {
        throw new Error("database is away");
      },
    },
    baseURL,
  );
  const refused = await refusing(new Request(`${baseURL}/api/admin/packages/member-1`));
  assert.equal(refused.status, 409);
  assert.deepEqual(await refused.json(), { code: "TARGET_NOT_ELIGIBLE" });
  const away = await refusing(
    new Request(`${baseURL}/api/admin/packages/member-1`, { method: "PUT", body, headers: json }),
  );
  assert.equal(away.status, 503);
  assert.deepEqual(await away.json(), { code: "PACKAGE_UNAVAILABLE" });
});

test("the add-business form opens only while the package has room", () => {
  assert.equal(businessLimitReached({ businesses: 0, businessLimit: 1 }), false);
  assert.equal(businessLimitReached({ businesses: 1, businessLimit: 1 }), true);
  assert.equal(businessLimitReached({ businesses: 2, businessLimit: 3 }), false);
  assert.equal(businessLimitReached({ businesses: 11, businessLimit: 10 }), true);
  // Without a known limit (the administration) the server alone decides.
  assert.equal(businessLimitReached({ businesses: 40, businessLimit: null }), false);
});

test("rooms, apartments and vehicles per business follow the owner's package", () => {
  // Owner's decision of 2026-11-30: Basic 1, Startup 3, Business as many as he wants.
  assert.equal(unitCeiling, 200);
  assert.deepEqual(packageIds.map(packageUnitLimit), [1, 3, unitCeiling]);
  const member = (pkg: (typeof packageIds)[number]) =>
    unitAllowance({ package: pkg, role: "member", founder: false });
  assert.deepEqual(member("basic"), { package: "basic", limit: 1 });
  assert.deepEqual(member("startup"), { package: "startup", limit: 3 });
  assert.deepEqual(member("business"), { package: "business", limit: unitCeiling });
  // The founder and the administration hold no package limit and are treated like Business.
  for (const owner of [
    { package: "basic" as const, role: "member", founder: true },
    { package: "basic" as const, role: "owner", founder: false },
  ])
    assert.deepEqual(unitAllowance(owner), { package: null, limit: unitCeiling });
});

test("a full business cannot add a unit but keeps the ones it already lists", () => {
  const basic = unitAllowance({ package: "basic", role: "member", founder: false });
  const startup = unitAllowance({ package: "startup", role: "member", founder: false });
  const business = unitAllowance({ package: "business", role: "member", founder: false });
  assert.equal(unitLimitReached(0, basic), false);
  assert.equal(unitLimitReached(1, basic), true);
  // Listed more than Basic allows before a package change: still full, nothing removed.
  assert.equal(unitLimitReached(3, basic), true);
  assert.equal(unitLimitReached(2, startup), false);
  assert.equal(unitLimitReached(3, startup), true);
  assert.equal(unitLimitReached(199, business), false);
  assert.equal(unitLimitReached(200, business), true);
  // Only the packages with a real ceiling name it on the screen.
  assert.equal(unitLimitShown(basic), true);
  assert.equal(unitLimitShown(startup), true);
  assert.equal(unitLimitShown(business), false);
  assert.equal(unitLimitShown({ package: null, limit: unitCeiling }), false);
});

test("the database slot range matches the technical ceiling", () => {
  const sql = readFileSync("db/migrations/0070_unit_limits_by_package.sql", "utf8");
  for (const table of ["stay_unit", "rental_vehicle"])
    assert.match(
      sql,
      new RegExp(
        `ADD CONSTRAINT ${table}_free_slot_check\\s+CHECK \\(free_slot BETWEEN 1 AND ${unitCeiling}\\)`,
      ),
    );
});

test("the migration guard matches only the old slot range, not the new one", () => {
  const sql = readFileSync("db/migrations/0070_unit_limits_by_package.sql", "utf8");
  const pattern = sql.match(/pg_get_constraintdef\(oid\) ~ '([^']+)'/)?.[1];
  assert.ok(pattern, "the guard uses a regex on the constraint text");
  assert.doesNotMatch(sql, /pg_get_constraintdef\(oid\) LIKE/);
  // PostgreSQL's own text for CHECK (free_slot BETWEEN 1 AND n).
  const stored = (n: number) => `CHECK (((free_slot >= 1) AND (free_slot <= ${n})))`;
  const guard = new RegExp(pattern);
  assert.match(stored(2), guard);
  assert.doesNotMatch(stored(unitCeiling), guard);
});
