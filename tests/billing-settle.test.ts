import assert from "node:assert/strict";
import test from "node:test";
import type { PackageId } from "../src/lib/packages";
import type { BillingConfig } from "../src/server/billing/config";
import {
  applyPackage,
  type Db,
  revokePackage,
  type SubscriptionRow,
  settleSubscription,
} from "../src/server/billing/subscriptions";

const config: BillingConfig = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: "whsec_Zml4dHVyZQ==",
  products: { basic: "pdt_basic", startup: "pdt_startup", business: "pdt_business" },
};
const now = new Date("2026-12-05T10:00:00Z");
const later = new Date("2027-01-05T10:00:00Z");
const subId = "5a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11";

type Decision = {
  version: number;
  previous: PackageId;
  package: PackageId;
  actor: string | null;
  reason: string;
  subscription: string | null;
};
type State = {
  sub: SubscriptionRow;
  held: { package: PackageId; version: number } | null;
  decisions: Decision[];
  succeededPayment: boolean;
  statements: string[];
};
function subscription(change: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    id: subId,
    user_id: "member-1",
    mode: "test",
    dodo_subscription_id: "sub_fixture_1",
    order_id: "0b0f1a52-6c1e-4a53-9a43-0d6f5c2b7a11",
    package: "startup",
    product_id: "pdt_startup",
    status: "active",
    trial: false,
    cancel_at_period_end: false,
    paid_through: later,
    granted: false,
    refund_revoked_at: null,
    scheduled_package: null,
    scheduled_effective_at: null,
    last_event_at: now,
    ...change,
  };
}
/** The few statements entitlement uses, answered from memory. */
function database(state: State): Db {
  const answer = (rows: unknown[]) => ({ rows, rowCount: rows.length });
  return {
    async query(sql: string, values: unknown[] = []) {
      state.statements.push(sql);
      if (sql.includes("FROM auth_user WHERE id=$1 FOR UPDATE")) return answer([{ id: values[0] }]);
      if (sql.startsWith("SELECT package, version FROM account_package"))
        return answer(state.held ? [state.held] : []);
      if (sql.includes("FROM account_package_decision")) {
        const latest = state.decisions.at(-1);
        return answer(latest ? [{ billing_subscription_id: latest.subscription }] : []);
      }
      if (sql.startsWith("UPDATE billing_subscription SET granted=true")) {
        state.sub.granted = true;
        return answer([]);
      }
      if (sql.startsWith("UPDATE billing_subscription SET granted=false")) {
        state.sub.granted = false;
        return answer([]);
      }
      if (sql.startsWith("INSERT INTO account_package(")) {
        state.held = { package: values[1] as PackageId, version: values[2] as number };
        return answer([]);
      }
      if (sql.startsWith("INSERT INTO account_package_decision")) {
        assert.match(sql, /VALUES\(\$1,\$2,\$3,\$4,NULL,\$5,\$6\)/);
        state.decisions.push({
          version: values[1] as number,
          previous: values[2] as PackageId,
          package: values[3] as PackageId,
          actor: null,
          reason: values[4] as string,
          subscription: values[5] as string,
        });
        return answer([]);
      }
      if (sql.startsWith("SELECT user_id FROM billing_subscription"))
        return answer([{ user_id: state.sub.user_id }]);
      if (sql.includes("FROM billing_subscription WHERE id=$1 FOR UPDATE"))
        return answer([{ ...state.sub }]);
      if (sql.startsWith("SELECT 1 FROM billing_payment WHERE subscription_id=$1"))
        return answer(state.succeededPayment ? [{}] : []);
      throw new Error(`Unexpected statement: ${sql}`);
    },
  } as unknown as Db;
}
function fixture(change: Partial<State> = {}): State {
  return {
    sub: subscription(),
    held: null,
    decisions: [],
    succeededPayment: true,
    statements: [],
    ...change,
  };
}
const manual = (previous: PackageId, pkg: PackageId, version: number): Decision => ({
  version,
  previous,
  package: pkg,
  actor: "owner",
  reason: "Ručna dodjela",
  subscription: null,
});
const own = (previous: PackageId, pkg: PackageId, version: number): Decision => ({
  version,
  previous,
  package: pkg,
  actor: null,
  reason: "Dodo",
  subscription: subId,
});

test("a paid subscription raises the package and leaves a decision without a human actor", async () => {
  const state = fixture();
  await applyPackage(database(state), state.sub);
  assert.equal(state.sub.granted, true);
  assert.deepEqual(state.held, { package: "startup", version: 1 });
  assert.deepEqual(state.decisions, [
    {
      version: 1,
      previous: "basic",
      package: "startup",
      actor: null,
      reason: "Dodo: plaćena članarina Startup.",
      subscription: subId,
    },
  ]);
  // The account is locked before its package, as the manual assignment does it.
  const lockAccount = state.statements.findIndex((sql) => sql.includes("FROM auth_user"));
  const lockPackage = state.statements.findIndex((sql) => sql.includes("FROM account_package "));
  assert.ok(lockAccount >= 0 && lockAccount < lockPackage);
  assert.match(state.statements[lockPackage] ?? "", /FOR UPDATE$/);
  // The same package again writes nothing.
  await applyPackage(database(state), state.sub);
  assert.equal(state.decisions.length, 1);
});

test("applyPackage never lowers a manually set higher package", async () => {
  const state = fixture({
    held: { package: "business", version: 1 },
    decisions: [manual("basic", "business", 1)],
  });
  await applyPackage(database(state), state.sub);
  assert.equal(state.sub.granted, true);
  assert.deepEqual(state.held, { package: "business", version: 1 });
  assert.equal(state.decisions.length, 1);
  // The same when the administration changed the package after billing had given one.
  const after = fixture({
    held: { package: "business", version: 2 },
    decisions: [own("basic", "startup", 1), manual("startup", "business", 2)],
  });
  await applyPackage(database(after), after.sub);
  assert.deepEqual(after.held, { package: "business", version: 2 });
  assert.equal(after.decisions.length, 2);
});

test("applyPackage raises above a manual package and lowers only its own", async () => {
  const raised = fixture({
    sub: subscription({ package: "business", product_id: "pdt_business" }),
    held: { package: "startup", version: 1 },
    decisions: [manual("basic", "startup", 1)],
  });
  await applyPackage(database(raised), raised.sub);
  assert.deepEqual(raised.held, { package: "business", version: 2 });
  assert.equal(raised.decisions.at(-1)?.reason, "Dodo: plaćena članarina Business.");

  // A change of package that Dodo reported: the subscription is Basic now, its own Business stands.
  const lowered = fixture({
    sub: subscription({ package: "basic", product_id: "pdt_basic", granted: true }),
    held: { package: "business", version: 1 },
    decisions: [own("basic", "business", 1)],
  });
  await applyPackage(database(lowered), lowered.sub);
  assert.deepEqual(lowered.held, { package: "basic", version: 2 });
  assert.deepEqual(lowered.decisions.at(-1), {
    version: 2,
    previous: "business",
    package: "basic",
    actor: null,
    reason: "Dodo: članarina promijenjena na Basic.",
    subscription: subId,
  });
});

test("revokePackage returns to Basic only when the latest decision is its own", async () => {
  const mine = fixture({
    sub: subscription({ granted: true }),
    held: { package: "startup", version: 1 },
    decisions: [own("basic", "startup", 1)],
  });
  await revokePackage(database(mine), mine.sub, "Dodo: članarina Startup je istekla.");
  assert.equal(mine.sub.granted, false);
  assert.deepEqual(mine.held, { package: "basic", version: 2 });
  assert.equal(mine.decisions.at(-1)?.reason, "Dodo: članarina Startup je istekla.");
  assert.equal(mine.decisions.at(-1)?.subscription, subId);

  const theirs = fixture({
    sub: subscription({ granted: true }),
    held: { package: "startup", version: 2 },
    decisions: [own("basic", "business", 1), manual("business", "startup", 2)],
  });
  await revokePackage(database(theirs), theirs.sub, "Dodo: članarina Startup je istekla.");
  assert.equal(theirs.sub.granted, false);
  assert.deepEqual(theirs.held, { package: "startup", version: 2 });
  assert.equal(theirs.decisions.length, 2);
});

test("entitlement: proven, not refunded, the current mode, not failed, active or paid ahead", async () => {
  const cases: [string, Partial<SubscriptionRow>, boolean, boolean][] = [
    ["active with a payment", {}, true, true],
    ["past due keeps it", { status: "past_due", paid_through: now }, true, true],
    ["cancelled but paid ahead", { status: "cancelled" }, true, true],
    ["cancelled and the time has passed", { status: "cancelled", paid_through: now }, true, false],
    ["on hold at the failed renewal", { status: "on_hold", paid_through: now }, true, false],
    ["failed, even when paid ahead", { status: "failed" }, true, false],
    ["no succeeded payment and no trial", {}, false, false],
    ["a trial needs no payment", { trial: true }, false, true],
    ["refunded", { refund_revoked_at: now }, true, false],
    ["the other mode", { mode: "live" }, true, false],
    ["pending with nothing paid", { status: "pending", paid_through: null }, true, false],
  ];
  for (const [name, change, paid, entitled] of cases) {
    const state = fixture({ sub: subscription(change), succeededPayment: paid });
    await settleSubscription(database(state), config, subId, now);
    assert.equal(state.sub.granted, entitled, name);
    assert.equal(state.held?.package ?? "basic", entitled ? "startup" : "basic", name);
  }
});

test("the end of entitlement takes the package back with the reason that applies", async () => {
  const reasons: [Partial<SubscriptionRow>, BillingConfig, string][] = [
    [{ status: "cancelled", paid_through: now }, config, "Dodo: članarina Startup je istekla."],
    [{ refund_revoked_at: now }, config, "Dodo: uplata za članarinu Startup je vraćena."],
    [{}, { ...config, mode: "live" }, "Dodo: testna članarina je isključena."],
  ];
  for (const [change, current, reason] of reasons) {
    const state = fixture({
      sub: subscription({ granted: true, ...change }),
      held: { package: "startup", version: 1 },
      decisions: [own("basic", "startup", 1)],
    });
    await settleSubscription(database(state), current, subId, now);
    assert.equal(state.sub.granted, false);
    assert.deepEqual(state.held, { package: "basic", version: 2 });
    assert.equal(state.decisions.at(-1)?.reason, reason);
  }
  // A subscription that never gave anything takes nothing.
  const never = fixture({ sub: subscription({ status: "failed" }) });
  await settleSubscription(database(never), config, subId, now);
  assert.equal(never.decisions.length, 0);
});

test("a lower package deletes, hides and unpublishes nothing: no business is even read", async () => {
  const state = fixture({
    sub: subscription({ package: "basic", product_id: "pdt_basic", granted: true }),
    held: { package: "business", version: 1 },
    decisions: [own("basic", "business", 1)],
  });
  await settleSubscription(database(state), config, subId, now);
  assert.deepEqual(state.held, { package: "basic", version: 2 });
  const revoked = fixture({
    sub: subscription({ granted: true, status: "expired", paid_through: now }),
    held: { package: "startup", version: 1 },
    decisions: [own("basic", "startup", 1)],
  });
  await settleSubscription(database(revoked), config, subId, now);
  for (const sql of [...state.statements, ...revoked.statements])
    assert.doesNotMatch(sql, /directory_business|stay_unit|rental_vehicle|business_reel|DELETE/);
});
