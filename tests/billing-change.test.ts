import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import { readBusinessAllowance, readUnitAllowance } from "../src/server/account-package";
import { AccountAccessError } from "../src/server/auth/accounts";
import type { BillingConfig } from "../src/server/billing/config";
import { DodoError } from "../src/server/billing/dodo";
import {
  cancelMembership,
  cancelScheduledMembershipChange,
  changeMembership,
  changePlanBody,
  type MemberDeps,
  membershipCardLink,
} from "../src/server/billing/membership";
import type { MemberSubscription } from "../src/server/billing/standing";

// What these change in the database (the stored snapshot, the scheduled package, the package at
// the change date) runs on real rows in tests/integration/billing.test.mjs; here are the rules
// that decide before anything is written, and what is sent to Dodo.
const config: BillingConfig = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: "whsec_Zml4dHVyZQ==",
  products: { basic: "pdt_basic", startup: "pdt_startup", business: "pdt_business" },
};
function subscription(change: Partial<MemberSubscription> = {}): MemberSubscription {
  return {
    id: "5a1c7a52-6c1e-4a53-9a43-0d6f5c2b7a11",
    dodo_subscription_id: "sub_fixture_1",
    package: "startup",
    status: "active",
    cancel_at_period_end: false,
    paid_through: new Date("2027-01-05T10:00:00Z"),
    scheduled_package: null,
    scheduled_effective_at: null,
    card_network: "visa",
    card_last4: "4242",
    ...change,
  };
}
type Calls = [string, ...unknown[]][];
/** The member's subscription from memory; nothing else may be read, and nothing written. */
function deps(row: MemberSubscription | null, dodo: Partial<MemberDeps["dodo"]> = {}) {
  const calls: Calls = [];
  const stopped = new Error("stop before the database");
  const pool = {
    async query(sql: string) {
      assert.match(sql, /FROM billing_subscription/);
      return { rows: row ? [row] : [] };
    },
    connect() {
      throw stopped;
    },
  } as unknown as Pool;
  const refuse = (name: string) => async () => {
    throw new Error(`${name} must not be called`);
  };
  const value: MemberDeps = {
    pool,
    config,
    origin: "https://ahibizz.example",
    dodo: {
      readSubscription: async (id) => {
        calls.push(["readSubscription", id]);
        throw stopped;
      },
      patchSubscription: refuse("patchSubscription"),
      changePlan: refuse("changePlan"),
      cancelScheduledChange: refuse("cancelScheduledChange"),
      updatePaymentMethod: refuse("updatePaymentMethod"),
      ...dodo,
    },
  };
  return { value, calls, stopped };
}
const refused = (status: number, code: string) => (error: unknown) =>
  error instanceof AccountAccessError && error.status === status && error.code === code;

test("the change-plan body is exactly the specified one", () => {
  assert.deepEqual(changePlanBody("pdt_business"), {
    product_id: "pdt_business",
    quantity: 1,
    proration_billing_mode: "full_immediately",
    effective_at: "next_billing_date",
    on_payment_failure: "prevent_change",
    cancel_scheduled_change_plan: true,
  });
});

test("a package is changed only on an active subscription that is not being cancelled", async () => {
  for (const row of [
    null,
    subscription({ status: "on_hold" }),
    subscription({ status: "past_due" }),
    subscription({ cancel_at_period_end: true }),
    subscription({ status: "cancelled" }),
  ])
    await assert.rejects(
      changeMembership(deps(row).value, "member-1", { package: "business" }),
      refused(409, "CANNOT_CHANGE"),
    );
  await assert.rejects(
    changeMembership(deps(subscription()).value, "member-1", { package: "startup" }),
    refused(409, "SAME_PACKAGE"),
  );
  for (const bad of [null, [], {}, { package: "enterprise" }, { package: "basic", when: "now" }])
    await assert.rejects(
      changeMembership(deps(subscription()).value, "member-1", bad),
      refused(400, "INVALID_INPUT"),
    );
});

test("a change sends the new product to Dodo, then reads the subscription back", async () => {
  const sent: unknown[] = [];
  const made = deps(subscription(), {
    changePlan: async (id, body) => {
      sent.push([id, body]);
    },
  });
  await assert.rejects(
    changeMembership(made.value, "member-1", { package: "basic" }),
    (error) => error === made.stopped,
  );
  assert.deepEqual(sent, [["sub_fixture_1", changePlanBody("pdt_basic")]]);
  assert.deepEqual(made.calls, [["readSubscription", "sub_fixture_1"]]);
});

test("Dodo's refusal of a change keeps its meaning and changes nothing here", async () => {
  const failing = (error: unknown) =>
    changeMembership(
      deps(subscription(), {
        changePlan: async () => {
          throw error;
        },
      }).value,
      "member-1",
      { package: "business" },
    );
  await assert.rejects(failing(new DodoError(409, "PENDING")), refused(409, "CHANGE_IN_PROGRESS"));
  await assert.rejects(failing(new DodoError(422, "NOT_ALLOWED")), refused(409, "CANNOT_CHANGE"));
  // Anything else stays Dodo's error, which the interface answers with 502.
  await assert.rejects(
    failing(new DodoError(500, "INTERNAL")),
    (error) => error instanceof DodoError,
  );
});

test("taking a scheduled change back needs one; Dodo's 404 was already turned into done", async () => {
  await assert.rejects(
    cancelScheduledMembershipChange(deps(subscription()).value, "member-1"),
    refused(409, "NOTHING_SCHEDULED"),
  );
  await assert.rejects(
    cancelScheduledMembershipChange(deps(null).value, "member-1"),
    refused(409, "NOTHING_SCHEDULED"),
  );
  const order: string[] = [];
  const made = deps(subscription({ scheduled_package: "business" }), {
    cancelScheduledChange: async (id) => {
      order.push(`cancelScheduledChange ${id}`);
    },
  });
  await assert.rejects(
    cancelScheduledMembershipChange(made.value, "member-1"),
    (error) => error === made.stopped,
  );
  assert.deepEqual(order, ["cancelScheduledChange sub_fixture_1"]);
  assert.equal(made.calls.length, 1);
});

test("cancelling: only a running membership, a scheduled change first, then the one PATCH", async () => {
  for (const row of [
    null,
    subscription({ status: "on_hold" }),
    subscription({ cancel_at_period_end: true }),
    subscription({ status: "cancelled" }),
  ])
    await assert.rejects(
      cancelMembership(deps(row).value, "member-1"),
      refused(409, "NOTHING_TO_CANCEL"),
    );
  const order: unknown[] = [];
  const made = deps(subscription({ status: "past_due", scheduled_package: "basic" }), {
    cancelScheduledChange: async (id) => {
      order.push(["cancelScheduledChange", id]);
    },
    patchSubscription: async (id, body) => {
      order.push(["patchSubscription", id, body]);
    },
  });
  await assert.rejects(cancelMembership(made.value, "member-1"), (error) => error === made.stopped);
  assert.deepEqual(order, [
    ["cancelScheduledChange", "sub_fixture_1"],
    ["patchSubscription", "sub_fixture_1", { cancel_at_next_billing_date: true }],
  ]);
  // Without a scheduled change nothing is taken back first.
  const plain: string[] = [];
  const simple = deps(subscription(), {
    patchSubscription: async () => {
      plain.push("patchSubscription");
    },
  });
  await assert.rejects(
    cancelMembership(simple.value, "member-1"),
    (error) => error === simple.stopped,
  );
  assert.deepEqual(plain, ["patchSubscription"]);
  // Dodo's failure stops everything before any row is touched.
  await assert.rejects(
    cancelMembership(
      deps(subscription(), {
        patchSubscription: async () => {
          throw new DodoError(500, "INTERNAL");
        },
      }).value,
      "member-1",
    ),
    (error) => error instanceof DodoError,
  );
});

test("a new card: only after a failed charge, with our return address, on Dodo's own host", async () => {
  for (const row of [null, subscription(), subscription({ status: "cancelled" })])
    await assert.rejects(
      membershipCardLink(deps(row).value, "member-1"),
      refused(409, "NO_PAYMENT_PROBLEM"),
    );
  const asked: unknown[] = [];
  const link = (paymentLink: string | null) =>
    membershipCardLink(
      deps(subscription({ status: "on_hold" }), {
        updatePaymentMethod: async (id, returnUrl) => {
          asked.push([id, returnUrl]);
          return { paymentLink, paymentId: null, expiresOn: null };
        },
      }).value,
      "member-1",
    );
  assert.deepEqual(await link("https://test.checkout.dodopayments.com/update/x"), {
    // The language goes in the link's address: this page takes no session settings.
    checkoutUrl: "https://test.checkout.dodopayments.com/update/x?forceLanguage=hr",
    mode: "test",
  });
  assert.deepEqual(asked, [["sub_fixture_1", "https://ahibizz.example/naplata"]]);
  for (const foreign of [
    null,
    "https://test.checkout.dodopayments.com.example.net/x",
    "http://test.checkout.dodopayments.com/x",
    "https://checkout.dodopayments.com/x",
  ])
    await assert.rejects(link(foreign), refused(502, "CHECKOUT_UNAVAILABLE"), String(foreign));
});

test("a lapsed account may add nothing, and only while billing is on", async () => {
  const statements: string[] = [];
  const client = (lapsed: boolean, role = "member", founder = false) => ({
    async query(sql: string) {
      statements.push(sql);
      if (sql.includes("billing_free_term")) return { rows: lapsed ? [{}] : [], rowCount: 0 };
      return { rows: [{ package: "basic", used: 3, founder, role }], rowCount: 1 };
    },
  });
  // Billing on and lapsed: nothing can be added, and what is there is still counted.
  assert.deepEqual(await readBusinessAllowance(client(true) as never, "member-1", config), {
    package: "basic",
    limit: 0,
    used: 3,
  });
  assert.deepEqual(await readUnitAllowance(client(true) as never, "member-1", config), {
    package: "basic",
    limit: 0,
  });
  // Billing on, not lapsed: the package's own limits.
  assert.equal((await readBusinessAllowance(client(false) as never, "member-1", config)).limit, 1);
  assert.equal((await readUnitAllowance(client(false) as never, "member-1", config)).limit, 1);
  // Billing off: nothing lapses and the lapse is not even read.
  statements.length = 0;
  assert.equal((await readBusinessAllowance(client(true) as never, "member-1", null)).limit, 1);
  assert.equal((await readUnitAllowance(client(true) as never, "member-1", null)).limit, 1);
  assert.equal(statements.filter((sql) => sql.includes("billing_")).length, 0);
  // The founder is never limited.
  assert.ok(
    (await readBusinessAllowance(client(true, "member", true) as never, "founder", config)).limit >
      10,
  );
});
