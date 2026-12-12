import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { billingConfiguration } from "../../src/server/billing/config.ts";
import {
  placeCreditOrder,
  readCredits,
  verifyCreditOrder,
} from "../../src/server/billing/credits.ts";
import { createDodoClient } from "../../src/server/billing/dodo.ts";
import { listInvoices, readInvoice } from "../../src/server/billing/invoices.ts";
import {
  cancelMembership,
  cancelScheduledMembershipChange,
  changeMembership,
} from "../../src/server/billing/membership.ts";
import { forgetProductCheck, placeOrder, verifyOrder } from "../../src/server/billing/orders.ts";
import { actOnProbaCheckout, probaCheckoutView } from "../../src/server/billing/proba-checkout.ts";
import {
  probaDodoStore,
  probaDodoTransport,
  settleProbaCheckout,
} from "../../src/server/billing/proba-dodo.ts";
import { readMembershipStanding } from "../../src/server/billing/standing.ts";
import { billingSweep } from "../../src/server/billing/sweep.ts";
import { integrationConfiguration } from "./postgres.test.mjs";

/**
 * The trial app's built-in stand-in for Dodo Payments (docs/handover/PROBA.md, part 7) on a
 * real, isolated PostgreSQL schema: the app's own code places the orders, the simulator settles
 * them and tells the app through the receiver of the webhook, and the app's own code decides
 * what the member holds. No request leaves the process; every name and address is made up.
 */
const origin = "https://proba.fixture.invalid";

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("proba billing: orders, the simulator's checkout, membership and credits on real rows", {
    timeout: 200000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env);
    const schema = `ci_proba_billing_${randomBytes(10).toString("hex")}`;
    const { Pool } = await import("pg");
    const administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    const before = {
      AHIBIZZ_PROBA: process.env.AHIBIZZ_PROBA,
      BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
      AHIBIZZ_BILLING: process.env.AHIBIZZ_BILLING,
    };
    let pool;
    try {
      await administration.query(`CREATE SCHEMA "${schema}"`);
      pool = new Pool({ ...configuration, max: 4, options: `-c search_path=${schema}` });
      pool.on("error", () => {});
      await runMigrations({ pool, migrations: await loadMigrations() });
      const q = (sql, values = []) => pool.query(sql, values);
      const one = async (sql, values = []) => (await q(sql, values)).rows[0];

      // The trial app with no billing mode chosen: the simulated configuration.
      process.env.AHIBIZZ_PROBA = "1";
      process.env.BETTER_AUTH_URL = origin;
      delete process.env.AHIBIZZ_BILLING;
      const config = billingConfiguration();
      assert.equal(config?.simulated, true);

      const t0 = new Date(Math.floor(Date.now() / 1000) * 1000);
      const at = (days, seconds = 0) => new Date(t0.getTime() + days * 86400000 + seconds * 1000);
      let clock = t0;
      // No migration knows the simulator's table: it is made when the simulator is first used.
      assert.equal((await one("SELECT to_regclass('proba_dodo') IS NOT NULL AS made")).made, false);
      const store = probaDodoStore(pool);
      const dodo = createDodoClient(config, probaDodoTransport({ store, now: () => clock }));
      const deps = { pool, config, dodo, origin, store };
      forgetProductCheck();

      const member = (id) =>
        q(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval,founder)
           VALUES($1,$2,$3,true,'member','approved',false)`,
          [id, `Osoba ${id}`, `${id}@proba.test`],
        );
      const input = (pkg, change = {}) => ({
        requestId: randomUUID(),
        package: pkg,
        theme: "light",
        retry: false,
        ...change,
      });
      const held = async (user) =>
        (await one("SELECT package FROM account_package WHERE user_id=$1", [user]))?.package ??
        "basic";
      const sub = (user) =>
        one(
          `SELECT status,package,granted,cancel_at_period_end,paid_through,scheduled_package,
                  card_network,card_last4,dodo_subscription_id
             FROM billing_subscription WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1`,
          [user],
        );
      const orderRow = (id) =>
        one("SELECT status,dodo_session_id,checkout_url FROM billing_order WHERE id=$1", [id]);
      const inbox = async () =>
        (
          await q(
            "SELECT event_type,status,outcome FROM billing_webhook_inbox ORDER BY received_at,id",
          )
        ).rows;
      const sessionOf = (url) => url.slice(`${origin}/naplata/proba/`.length);

      let startupSession;
      await t.test(
        "a membership: the order, the trial page, Plati, and what the member holds",
        async () => {
          await member("b1");
          await member("b2");
          const made = await placeOrder(deps, "b1", input("startup"), "bs", undefined, t0);
          assert.equal(made.status, 201);
          assert.match(
            made.body.checkoutUrl,
            /^https:\/\/proba\.fixture\.invalid\/naplata\/proba\/cks_proba_[a-f0-9]{24}$/,
          );
          assert.equal(
            (await one("SELECT to_regclass('proba_dodo') IS NOT NULL AS made")).made,
            true,
          );
          const session = sessionOf(made.body.checkoutUrl);
          startupSession = session;
          assert.deepEqual(await orderRow(made.body.orderId), {
            status: "open",
            dodo_session_id: session,
            checkout_url: made.body.checkoutUrl,
          });

          // The page is the owner's alone, and looking at it settles nothing.
          const view = await probaCheckoutView(deps, session, "b1");
          assert.equal(view.status, "open");
          assert.deepEqual(view.item, { kind: "membership", package: "startup" });
          assert.equal(view.returnPath, `/naplata/povratak?narudzba=${made.body.orderId}`);
          assert.equal(await probaCheckoutView(deps, session, "b2"), null);
          assert.equal(await actOnProbaCheckout(deps, session, "b2", "pay", t0), null);
          assert.equal((await verifyOrder(deps, made.body.orderId, "b1", t0)).state, "pending");
          assert.equal(await held("b1"), "basic");

          // "Plati (proba)": the same two events Dodo sends, through the same receiver.
          const paid = await actOnProbaCheckout(deps, session, "b1", "pay", t0);
          assert.equal(paid.status, "paid");
          assert.deepEqual(await inbox(), [
            { event_type: "payment.succeeded", status: "processed", outcome: null },
            { event_type: "subscription.active", status: "processed", outcome: null },
          ]);
          assert.equal((await orderRow(made.body.orderId)).status, "paid");
          assert.equal(await held("b1"), "startup");
          const row = await sub("b1");
          assert.deepEqual(
            [row.status, row.package, row.granted, row.card_network, row.card_last4],
            ["active", "startup", true, "visa", "4242"],
          );
          const state = await readMembershipStanding(pool, "b1", config, t0);
          assert.deepEqual(
            [state.standing, state.package, state.canCancel, state.canChange, state.paymentProblem],
            ["paid", "startup", true, true, false],
          );
          assert.equal((await verifyOrder(deps, made.body.orderId, "b1", at(0, 30))).state, "paid");

          // A second press, either way: nothing more is settled or sent.
          await actOnProbaCheckout(deps, session, "b1", "decline", at(0, 40));
          await actOnProbaCheckout(deps, session, "b1", "pay", at(0, 41));
          assert.equal((await inbox()).length, 2);
          assert.equal(
            (await one("SELECT count(*)::int AS n FROM billing_payment WHERE user_id='b1'")).n,
            1,
          );

          // The invoice in the list, and the PDF that says it is none.
          const invoices = await listInvoices(pool, "b1", config);
          assert.equal(invoices.length, 1);
          assert.deepEqual([invoices[0].package, invoices[0].eurMinor], ["startup", 2551]);
          const pdf = await readInvoice(deps, "b1", invoices[0].id);
          assert.equal(Buffer.from(pdf.bytes).toString("latin1").startsWith("%PDF-1.4"), true);
          assert.match(Buffer.from(pdf.bytes).toString("latin1"), /ne stvarna faktura/);

          // A membership gives no badge.
          assert.equal(
            (await one("SELECT profile_verified FROM auth_user WHERE id='b1'")).profile_verified,
            false,
          );
        },
      );

      await t.test(
        "a declined card leaves everything as it was, and the next attempt pays",
        async () => {
          await member("d1");
          const made = await placeOrder(deps, "d1", input("business"), "bs", undefined, t0);
          const session = sessionOf(made.body.checkoutUrl);
          const declined = await actOnProbaCheckout(deps, session, "d1", "decline", t0);
          assert.equal(declined.status, "declined");
          assert.equal((await orderRow(made.body.orderId)).status, "failed");
          assert.equal((await verifyOrder(deps, made.body.orderId, "d1", t0)).state, "failed");
          assert.equal(await held("d1"), "basic");
          assert.equal(await sub("d1"), undefined);
          // Paying the declined session afterwards is not possible.
          assert.equal(
            (await actOnProbaCheckout(deps, session, "d1", "pay", t0)).status,
            "declined",
          );
          assert.equal(await held("d1"), "basic");

          const again = await placeOrder(
            deps,
            "d1",
            input("business", { retry: true }),
            "bs",
            undefined,
            at(0, 60),
          );
          assert.notEqual(again.body.checkoutUrl, made.body.checkoutUrl);
          await actOnProbaCheckout(deps, sessionOf(again.body.checkoutUrl), "d1", "pay", at(0, 61));
          assert.equal(await held("d1"), "business");
        },
      );

      await t.test(
        "when the events are lost, the order's own check reads the simulator",
        async () => {
          await member("l1");
          const made = await placeOrder(deps, "l1", input("startup"), "bs", undefined, t0);
          const session = sessionOf(made.body.checkoutUrl);
          const count = (await inbox()).length;
          // Settled in the simulator, and nothing delivered.
          assert.equal((await settleProbaCheckout(store, session, "pay", t0)).status, "paid");
          assert.equal((await inbox()).length, count);
          assert.equal(await held("l1"), "basic");
          assert.equal((await verifyOrder(deps, made.body.orderId, "l1", t0)).state, "paid");
          assert.equal(await held("l1"), "startup");
          assert.equal((await sub("l1")).status, "active");
        },
      );

      await t.test("cancelling and changing go through the simulator as through Dodo", async () => {
        // d1 moves from Business to Startup at the next payment, then takes it back.
        let state = await changeMembership(deps, "d1", { package: "startup" }, at(1));
        assert.deepEqual([state.package, state.nextPackage], ["business", "startup"]);
        state = await cancelScheduledMembershipChange(deps, "d1", at(1, 10));
        assert.equal(state.nextPackage, null);
        state = await changeMembership(deps, "d1", { package: "startup" }, at(1, 20));
        assert.equal(state.nextPackage, "startup");

        // b1 cancels: the membership stays until the paid month ends.
        state = await cancelMembership(deps, "b1", at(1, 30));
        assert.deepEqual(
          [state.standing, state.package, state.cancelAtPeriodEnd, state.canCancel],
          ["paid", "startup", true, false],
        );
        assert.equal(await held("b1"), "startup");
      });

      await t.test("a month on, the sweep finds what Dodo would have done by itself", async () => {
        clock = at(32);
        assert.equal(await billingSweep(pool, config, dodo, clock), true);
        // l1 stayed: one more payment, the month moved on.
        let row = await sub("l1");
        assert.equal(row.status, "active");
        assert.equal(row.paid_through > at(40), true);
        assert.equal(
          (
            await one(
              "SELECT count(*)::int AS n FROM billing_payment WHERE user_id='l1' AND status='succeeded'",
            )
          ).n,
          2,
        );
        assert.equal(await held("l1"), "startup");
        // d1's scheduled change took effect with that month's payment.
        row = await sub("d1");
        assert.deepEqual(
          [row.status, row.package, row.scheduled_package],
          ["active", "startup", null],
        );
        assert.equal(await held("d1"), "startup");
        // b1's cancelled membership ended and was not charged again.
        row = await sub("b1");
        assert.equal(row.status, "cancelled");
        assert.equal(
          (await one("SELECT count(*)::int AS n FROM billing_payment WHERE user_id='b1'")).n,
          1,
        );
        assert.equal(await held("b1"), "basic");
        // No payment problem ever comes out of the simulator.
        for (const user of ["l1", "d1"])
          assert.equal(
            (await readMembershipStanding(pool, user, config, clock)).paymentProblem,
            false,
          );
        clock = t0;
      });

      await t.test("a pack of credits: paid once, declined never", async () => {
        await member("k1");
        const balance = async () => (await readCredits(pool, config, "k1")).balance;
        const order = (pack) =>
          placeCreditOrder(
            deps,
            "k1",
            { requestId: randomUUID(), pack, theme: "dark" },
            "bs",
            undefined,
            t0,
          );
        const made = await order("medium");
        const session = sessionOf(made.body.checkoutUrl);
        const view = await probaCheckoutView(deps, session, "k1");
        assert.deepEqual(view.item, { kind: "credits", credits: 550 });
        assert.deepEqual([view.kmPrice, view.eurCents, view.todayEurCents], [50, 2556, 2556]);
        assert.equal(view.returnPath, `/naplata/krediti/povratak?narudzba=${made.body.orderId}`);
        assert.equal(await probaCheckoutView(deps, session, "b1"), null);
        assert.equal(await balance(), 0);
        await actOnProbaCheckout(deps, session, "k1", "pay", t0);
        assert.equal(await balance(), 550);
        assert.equal((await verifyCreditOrder(deps, made.body.orderId, "k1", t0)).state, "paid");
        await actOnProbaCheckout(deps, session, "k1", "pay", at(0, 5));
        assert.equal(await balance(), 550);

        const second = await order("small");
        await actOnProbaCheckout(deps, sessionOf(second.body.checkoutUrl), "k1", "decline", t0);
        assert.equal(await balance(), 550);
        assert.equal(
          (await verifyCreditOrder(deps, second.body.orderId, "k1", t0)).state,
          "failed",
        );
        // Credits give no badge either.
        assert.equal(
          (await one("SELECT count(*)::int AS n FROM profile_verification_decision")).n,
          0,
        );
        assert.equal(
          (await one("SELECT count(*)::int AS n FROM auth_user WHERE profile_verified")).n,
          0,
        );
      });

      await t.test("without the trial setting nothing here can be paid", async () => {
        await member("x1");
        const made = await placeOrder(deps, "x1", input("startup"), "bs", undefined, t0);
        const session = sessionOf(made.body.checkoutUrl);
        const events = (await inbox()).length;
        const rows = (await one("SELECT count(*)::int AS n FROM proba_dodo")).n;
        delete process.env.AHIBIZZ_PROBA;
        try {
          assert.equal(billingConfiguration(), null);
          assert.equal(await probaCheckoutView(deps, session, "x1"), null);
          assert.equal(await actOnProbaCheckout(deps, session, "x1", "pay", t0), null);
          assert.equal(await settleProbaCheckout(store, session, "pay", t0), null);
          // The simulator is gone for the app as well: its client finds nothing to read.
          await assert.rejects(dodo.readCheckout(session), (error) => error.status === 404);
          await assert.rejects(dodo.readCheckout(startupSession), (error) => error.status === 404);
        } finally {
          process.env.AHIBIZZ_PROBA = "1";
        }
        assert.equal((await orderRow(made.body.orderId)).status, "open");
        assert.equal(await held("x1"), "basic");
        assert.equal((await inbox()).length, events);
        assert.equal((await one("SELECT count(*)::int AS n FROM proba_dodo")).n, rows);
      });
    } finally {
      for (const [key, value] of Object.entries(before))
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      await pool?.end().catch(() => {});
      await administration.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
      await administration.end().catch(() => {});
    }
  });
}
