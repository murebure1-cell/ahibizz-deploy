import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { eraseAccountRows } from "../../src/server/account-erasure.ts";
import { readBusinessAllowance, readUnitAllowance } from "../../src/server/account-package.ts";
import { readAdminBilling, resolveHeldEvent } from "../../src/server/billing/admin.ts";
import {
  placeCreditOrder,
  readCredits,
  verifyCreditOrder,
} from "../../src/server/billing/credits.ts";
import { createDodoClient } from "../../src/server/billing/dodo.ts";
import { accountLapsed, startFreeTerm } from "../../src/server/billing/free-term.ts";
import { createWebhookHandler } from "../../src/server/billing/http.ts";
import { listCreditPurchases, listInvoices } from "../../src/server/billing/invoices.ts";
import {
  cancelMembership,
  cancelScheduledMembershipChange,
  changeMembership,
  membershipCardLink,
} from "../../src/server/billing/membership.ts";
import {
  deliverNextBillingNotice,
  queueFreeTermReminders,
} from "../../src/server/billing/notice-mail.ts";
import {
  forgetProductCheck,
  paidOrderAmount,
  placeOrder,
  storedOrderState,
  verifyOrder,
} from "../../src/server/billing/orders.ts";
import { webhookSignature } from "../../src/server/billing/signature.ts";
import { readMembershipStanding } from "../../src/server/billing/standing.ts";
import { settleSubscription } from "../../src/server/billing/subscriptions.ts";
import { billingSweep } from "../../src/server/billing/sweep.ts";
import { processInboxEvent, receiveWebhook } from "../../src/server/billing/webhook.ts";
import { createPublicDirectoryService } from "../../src/server/directory/read-service.ts";
import { liveSponsoredBannerSql } from "../../src/server/promotions/home-banner.ts";
import {
  deliverNextSponsoredNotice,
  queueSponsoredNotices,
} from "../../src/server/promotions/notice-mail.ts";
import {
  decideBanner,
  readSponsoredPlacements,
  readSponsoredState,
  switchOnPlace,
} from "../../src/server/promotions/sponsored.ts";
import {
  createCreditReads,
  createSwitchOnHandler,
} from "../../src/server/promotions/sponsored-http.ts";
import { prepareDuePosts } from "../../src/server/social-posts.ts";
import { holdPackage } from "./package-fixture.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";

/**
 * Web membership billing (migration 0079) on a real, isolated PostgreSQL schema: signed events
 * go through the receiver and its inbox exactly as Dodo's would, and Dodo itself is faked at the
 * transport, so no request leaves the process. Orders are written as the checkout will write
 * them; every key, secret and id here is made up.
 */
const secret = `whsec_${Buffer.from("integration fixture secret 0123456789").toString("base64")}`;
const products = {
  basic: "pdt_fixture_basic",
  startup: "pdt_fixture_startup",
  business: "pdt_fixture_business",
};
const amounts = { basic: 2556, startup: 4090, business: 6136 };
// Ahi credits (migration 0084): one-time products, set beside the packages as on the server.
const creditProducts = {
  small: "pdt_fixture_credits_small",
  medium: "pdt_fixture_credits_medium",
  large: "pdt_fixture_credits_large",
};
const creditPrices = { small: 1023, medium: 2556, large: 5113 };
const config = {
  mode: "test",
  baseUrl: "https://test.dodopayments.com",
  apiKey: "dodo_test_fixture",
  webhookSecret: secret,
  products,
  creditProducts,
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("billing: webhook, inbox, package grant and revoke, sweep, on real rows", {
    timeout: 200000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env);
    const schema = `ci_billing_${randomBytes(10).toString("hex")}`;
    const { Pool } = await import("pg");
    const administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool;
    try {
      await administration.query(`CREATE SCHEMA "${schema}"`);
      pool = new Pool({ ...configuration, max: 4, options: `-c search_path=${schema}` });
      pool.on("error", () => {});
      await runMigrations({ pool, migrations: await loadMigrations() });
      const q = (sql, values = []) => pool.query(sql, values);
      const one = async (sql, values = []) => (await q(sql, values)).rows[0];

      // Time: the events happen "now"; later moments are passed to the code as its clock.
      const t0 = new Date(Math.floor(Date.now() / 1000) * 1000);
      const at = (days, seconds = 0) => new Date(t0.getTime() + days * 86400000 + seconds * 1000);
      const N1 = at(31);
      const N2 = at(62);
      const N3 = at(93);

      const member = (id, role = "member") =>
        q(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval,founder)
           VALUES($1,$2,$3,true,$4,'approved',false)`,
          [id, `Osoba ${id}`, `${id}@fixture.invalid`, role],
        );
      await member("owner", "owner");

      const order = async (user, pkg, { session = `cks_${user}`, status = "open" } = {}) => {
        const id = randomUUID();
        await q(
          `INSERT INTO billing_order(id,user_id,request_id,mode,package,product_id,amount_minor,currency,theme,status,dodo_session_id,checkout_url)
           VALUES($1,$2,$3,'test',$4,$5,$6,'EUR','dark',$7,$8,$9)`,
          [
            id,
            user,
            randomUUID(),
            pkg,
            products[pkg],
            amounts[pkg],
            status,
            status === "created" ? null : session,
            status === "created"
              ? null
              : `https://test.checkout.dodopayments.com/session/${session}`,
          ],
        );
        return id;
      };

      // What the faked Dodo answers when the app reads from it.
      const dodoSubscriptions = new Map();
      const dodoCheckouts = new Map();
      const dodoPayments = new Map();
      const dodoLedger = new Map();
      const dodoPaymentLists = new Map();
      const dodoCalls = [];
      const dodo = createDodoClient(config, async (url, init) => {
        const { pathname, searchParams } = new URL(url);
        dodoCalls.push(`${init.method} ${pathname}`);
        assert.equal(init.method, "GET", "the sweep only reads from Dodo");
        const [, kind, id] = pathname.split("/");
        if (kind === "subscriptions" && dodoSubscriptions.has(id))
          return Response.json(dodoSubscriptions.get(id));
        if (kind === "checkouts")
          return Response.json(
            dodoCheckouts.get(id) ?? { id, payment_id: null, payment_status: null },
          );
        if (kind === "payments" && !id)
          return Response.json({
            items: (dodoPaymentLists.get(searchParams.get("subscription_id")) ?? []).map(
              (paymentId) => ({ payment_id: paymentId, status: "succeeded" }),
            ),
          });
        if (kind === "payments" && dodoPayments.has(id)) return Response.json(dodoPayments.get(id));
        if (kind === "balances")
          return Response.json({
            items: dodoLedger.get(searchParams.get("reference_object_id")) ?? [],
          });
        return Response.json({ code: "NOT_FOUND" }, { status: 404 });
      });

      let sequence = 0;
      const signed = (id, raw, when, key = secret) => {
        const timestamp = String(Math.floor(when.getTime() / 1000));
        return new Headers({
          "webhook-id": id,
          "webhook-timestamp": timestamp,
          "webhook-signature": `v1,${webhookSignature(key, id, timestamp, raw).toString("base64")}`,
        });
      };
      const inbox = (id) =>
        one(
          "SELECT id,status,outcome,attempts,user_id,body FROM billing_webhook_inbox WHERE event_id=$1",
          [id],
        );
      /**
       * Sends one signed event through the receiver. `eventAt` is the event's own time, `when`
       * the moment the app receives it. Unless the case expects otherwise the event must leave
       * the inbox's pending state; if it did not, it is processed again so the cause is shown.
       */
      const send = async (type, data, { when = t0, eventAt = when, pending = false } = {}) => {
        const id = `msg_fixture_${++sequence}`;
        const raw = Buffer.from(
          JSON.stringify({
            business_id: "bus_fixture",
            type,
            timestamp: eventAt.toISOString(),
            data,
          }),
        );
        if (type.startsWith("subscription.")) dodoSubscriptions.set(data.subscription_id, data);
        const reply = await receiveWebhook(
          { pool, config, dodo },
          signed(id, raw, when),
          raw,
          when,
        );
        assert.deepEqual(reply, { status: 200, body: { received: true, duplicate: false } });
        const row = await inbox(id);
        if (!pending && row.status === "pending")
          await processInboxEvent(pool, config, row.id, when, dodo);
        return { id, raw, when, row: await inbox(id) };
      };
      const payment = (user, n, pkg, change = {}) => ({
        payment_id: `pay_${user}_${n}`,
        status: "succeeded",
        total_amount: amounts[pkg],
        currency: "EUR",
        tax: 0,
        settlement_amount: amounts[pkg],
        settlement_currency: "EUR",
        settlement_tax: 0,
        subscription_id: `sub_${user}`,
        customer: {
          customer_id: `cus_${user}`,
          email: `${user}@fixture.invalid`,
          name: `Osoba ${user}`,
        },
        metadata: {},
        product_cart: null,
        refunds: [],
        disputes: [],
        checkout_session_id: null,
        charge_type: "renewal",
        error_code: null,
        card_last_four: "4242",
        card_network: "visa",
        created_at: t0.toISOString(),
        ...change,
      });
      const subscription = (user, pkg, change = {}) => ({
        subscription_id: `sub_${user}`,
        status: "active",
        product_id: products[pkg],
        quantity: 1,
        currency: "EUR",
        next_billing_date: N1.toISOString(),
        previous_billing_date: t0.toISOString(),
        cancel_at_next_billing_date: false,
        cancelled_at: null,
        customer: { customer_id: `cus_${user}` },
        metadata: {},
        scheduled_change: null,
        ...change,
      });
      const meta = (orderId, pkg) => ({
        ahibizz_order_id: orderId,
        ahibizz_package: pkg,
        ahibizz_mode: "test",
      });
      /** A member who bought a package: the order, the first payment, then the activation. */
      const buy = async (user, pkg) => {
        await member(user);
        const orderId = await order(user, pkg);
        const metadata = meta(orderId, pkg);
        await send(
          "payment.succeeded",
          payment(user, 1, pkg, {
            metadata,
            checkout_session_id: `cks_${user}`,
            charge_type: "new",
          }),
        );
        await send("subscription.active", subscription(user, pkg, { metadata }), {
          eventAt: at(0, 1),
        });
        return { orderId, metadata };
      };
      const held = async (user) =>
        (await one("SELECT package FROM account_package WHERE user_id=$1", [user]))?.package ??
        "basic";
      const decisions = async (user) =>
        (
          await q(
            `SELECT previous_package AS previous, package, actor_user_id AS actor, reason,
                    billing_subscription_id AS subscription
               FROM account_package_decision WHERE user_id=$1 ORDER BY result_version`,
            [user],
          )
        ).rows;
      const sub = (user) =>
        one(
          `SELECT id,status,package,granted,trial,cancel_at_period_end,paid_through,scheduled_package,
                  scheduled_effective_at,card_network,card_last4,refund_revoked_at
             FROM billing_subscription WHERE dodo_subscription_id=$1`,
          [`sub_${user}`],
        );
      const orderRow = (id) =>
        one(
          "SELECT status,hold_reason,dodo_payment_id,dodo_subscription_id FROM billing_order WHERE id=$1",
          [id],
        );
      const periods = async (user) =>
        (
          await q(
            `SELECT p.sequence,p.kind,p.starts_at,p.ends_at FROM billing_period p
               JOIN billing_subscription s ON s.id=p.subscription_id
              WHERE s.dodo_subscription_id=$1 ORDER BY p.sequence`,
            [`sub_${user}`],
          )
        ).rows;
      const same = (date, expected) => assert.equal(date?.toISOString(), expected.toISOString());

      let m1;
      await t.test(
        "purchase: payment then activation gives the package, with its trail",
        async () => {
          await member("m1");
          const orderId = await order("m1", "startup");
          const metadata = meta(orderId, "startup");
          m1 = { orderId, metadata };
          const paid = await send(
            "payment.succeeded",
            payment("m1", 1, "startup", {
              metadata,
              checkout_session_id: "cks_m1",
              charge_type: "new",
            }),
          );
          m1.first = paid;
          assert.equal(paid.row.status, "processed");
          assert.equal(paid.row.user_id, "m1");
          // The payment alone proves the month.
          assert.equal(await held("m1"), "startup");
          assert.equal((await sub("m1")).status, "pending");
          const active = await send(
            "subscription.active",
            subscription("m1", "startup", { metadata }),
            {
              eventAt: at(0, 1),
            },
          );
          assert.equal(active.row.status, "processed");
          const row = await sub("m1");
          assert.equal(row.status, "active");
          assert.equal(row.package, "startup");
          assert.equal(row.granted, true);
          assert.equal(row.trial, false);
          assert.equal(row.card_network, "visa");
          assert.equal(row.card_last4, "4242");
          same(row.paid_through, N1);
          assert.deepEqual(await decisions("m1"), [
            {
              previous: "basic",
              package: "startup",
              actor: null,
              reason: "Dodo: plaćena članarina Startup.",
              subscription: row.id,
            },
          ]);
          const rows = await periods("m1");
          assert.equal(rows.length, 1);
          assert.equal(rows[0].kind, "paid");
          same(rows[0].starts_at, t0);
          same(rows[0].ends_at, N1);
          assert.deepEqual(await orderRow(orderId), {
            status: "paid",
            hold_reason: null,
            dodo_payment_id: "pay_m1_1",
            dodo_subscription_id: "sub_m1",
          });
          const stored = await one(
            "SELECT status,package,gross_minor,currency,user_id,order_id,charge_type FROM billing_payment WHERE dodo_payment_id='pay_m1_1'",
          );
          assert.deepEqual(stored, {
            status: "succeeded",
            package: "startup",
            gross_minor: 4090,
            currency: "EUR",
            user_id: "m1",
            order_id: orderId,
            charge_type: "new",
          });
          assert.equal(
            (await one("SELECT dodo_customer_id AS id FROM billing_customer WHERE user_id='m1'"))
              .id,
            "cus_m1",
          );
          // No badge of any kind follows from a package.
          const person = await one("SELECT profile_verified FROM auth_user WHERE id='m1'");
          assert.equal(person.profile_verified, false);
        },
      );

      await t.test(
        "purchase with the two events in the opposite order, through the route",
        async () => {
          await member("m2");
          const orderId = await order("m2", "startup");
          const metadata = meta(orderId, "startup");
          dodoSubscriptions.set("sub_m2", subscription("m2", "startup", { metadata }));
          const handler = createWebhookHandler(
            () => ({ config, pool }),
            () => t0,
          );
          const raw = Buffer.from(
            JSON.stringify({
              type: "subscription.active",
              timestamp: t0.toISOString(),
              data: subscription("m2", "startup", { metadata }),
            }),
          );
          const response = await handler(
            new Request("https://ahibizz.example/api/checkout/webhook", {
              method: "POST",
              body: raw,
              headers: signed("msg_route_1", raw, t0),
            }),
          );
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), { received: true, duplicate: false });
          assert.equal(response.headers.get("cache-control"), "no-store");
          assert.equal((await inbox("msg_route_1")).status, "processed");
          // Active without a succeeded payment proves nothing yet.
          assert.equal((await sub("m2")).status, "active");
          assert.equal((await sub("m2")).granted, false);
          assert.equal(await held("m2"), "basic");
          await send(
            "payment.succeeded",
            payment("m2", 1, "startup", {
              metadata,
              checkout_session_id: "cks_m2",
              charge_type: "new",
              created_at: at(0, 1).toISOString(),
            }),
            { eventAt: at(0, 1) },
          );
          assert.equal(await held("m2"), "startup");
          const row = await sub("m2");
          assert.equal(row.granted, true);
          assert.equal(row.card_last4, "4242");
          const trail = await decisions("m2");
          assert.equal(trail.length, 1);
          assert.equal(trail[0].actor, null);
          assert.equal(trail[0].subscription, row.id);
          assert.equal((await periods("m2")).length, 1);
          assert.equal((await orderRow(orderId)).status, "paid");
        },
      );

      await t.test(
        "a duplicate delivery changes nothing; another body under the same id is refused",
        async () => {
          const { id, raw } = m1.first;
          const again = await receiveWebhook({ pool, config, dodo }, signed(id, raw, t0), raw, t0);
          assert.deepEqual(again, { status: 200, body: { received: true, duplicate: true } });
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM billing_payment WHERE dodo_payment_id='pay_m1_1'",
              )
            ).n,
            1,
          );
          assert.equal((await decisions("m1")).length, 1);
          assert.equal((await periods("m1")).length, 1);
          const other = Buffer.from(raw.toString().replace("4090", "4091"));
          assert.deepEqual(
            await receiveWebhook({ pool, config, dodo }, signed(id, other, t0), other, t0),
            {
              status: 400,
              body: { code: "WEBHOOK_INVALID" },
            },
          );
        },
      );

      await t.test("a bad signature is 401 and leaves no row", async () => {
        const before = (await one("SELECT count(*)::integer AS n FROM billing_webhook_inbox")).n;
        const raw = Buffer.from(
          JSON.stringify({
            type: "payment.succeeded",
            timestamp: t0.toISOString(),
            data: payment("m1", 99, "business"),
          }),
        );
        const forged = `whsec_${Buffer.from("somebody else's fixture secret").toString("base64")}`;
        assert.deepEqual(
          await receiveWebhook(
            { pool, config, dodo },
            signed("msg_forged", raw, t0, forged),
            raw,
            t0,
          ),
          { status: 401, body: { code: "WEBHOOK_SIGNATURE" } },
        );
        assert.equal(
          (await one("SELECT count(*)::integer AS n FROM billing_webhook_inbox")).n,
          before,
        );
        assert.equal(await held("m1"), "startup");
      });

      await t.test("a payment that does not match is held and grants nothing", async () => {
        const cases = [
          ["m4a", { total_amount: 2550 }, "amount_mismatch"],
          ["m4b", { currency: "USD" }, "currency_mismatch"],
          [
            "m4c",
            { product_cart: [{ product_id: "pdt_fixture_unknown", quantity: 1 }] },
            "product_mismatch",
          ],
          [
            "m4d",
            { product_cart: [{ product_id: products.startup, quantity: 2 }] },
            "product_mismatch",
          ],
        ];
        for (const [user, change, reason] of cases) {
          await member(user);
          const orderId = await order(user, "startup");
          const sent = await send(
            "payment.succeeded",
            payment(user, 1, "startup", {
              metadata: meta(orderId, "startup"),
              checkout_session_id: `cks_${user}`,
              ...change,
            }),
          );
          assert.equal(sent.row.status, "held", user);
          assert.equal(sent.row.outcome, reason, user);
          assert.deepEqual(
            await one(
              "SELECT status,hold_reason,package FROM billing_payment WHERE dodo_payment_id=$1",
              [`pay_${user}_1`],
            ),
            { status: "held", hold_reason: reason, package: null },
            user,
          );
          const stored = await orderRow(orderId);
          assert.equal(stored.status, "held", user);
          assert.equal(stored.hold_reason, reason, user);
          assert.equal(await held(user), "basic", user);
          assert.equal(await sub(user), undefined, user);
          assert.deepEqual(await decisions(user), [], user);
        }
      });

      await t.test("a first subscription for another package than its order is held", async () => {
        await member("m4e");
        const orderId = await order("m4e", "startup");
        const sent = await send(
          "subscription.active",
          subscription("m4e", "business", { metadata: meta(orderId, "startup") }),
        );
        assert.equal(sent.row.status, "held");
        assert.equal(sent.row.outcome, "product_mismatch");
        assert.equal(await held("m4e"), "basic");
        assert.equal(await sub("m4e"), undefined);
      });

      await t.test("renewal: the paid time moves, a second period, no new decision", async () => {
        await send(
          "payment.succeeded",
          payment("m1", 2, "startup", { metadata: m1.metadata, created_at: N1.toISOString() }),
          { when: N1 },
        );
        await send(
          "subscription.renewed",
          subscription("m1", "startup", {
            metadata: m1.metadata,
            next_billing_date: N2.toISOString(),
            previous_billing_date: N1.toISOString(),
          }),
          { when: N1, eventAt: at(31, 1) },
        );
        const row = await sub("m1");
        same(row.paid_through, N2);
        assert.equal(row.granted, true);
        const rows = await periods("m1");
        assert.equal(rows.length, 2);
        same(rows[1].starts_at, N1);
        same(rows[1].ends_at, N2);
        assert.equal((await decisions("m1")).length, 1);
        assert.equal(await held("m1"), "startup");
        assert.equal(
          (await one("SELECT order_id FROM billing_payment WHERE dodo_payment_id='pay_m1_2'"))
            .order_id,
          null,
        );
      });

      await t.test(
        "a purchase whose two events arrive at the same moment is not held",
        async () => {
          // Both events look for the subscription, find none and wait for the account's row; the one
          // that comes second must then see what the first wrote.
          for (const order_ of ["payment first", "subscription first"]) {
            const user = order_ === "payment first" ? "twin1" : "twin2";
            await member(user);
            const orderId = await order(user, "startup");
            const metadata = meta(orderId, "startup");
            const events = [
              [
                "payment.succeeded",
                payment(user, 1, "startup", {
                  metadata,
                  checkout_session_id: `cks_${user}`,
                  charge_type: "new",
                }),
                t0,
              ],
              ["subscription.active", subscription(user, "startup", { metadata }), at(0, 1)],
            ];
            if (order_ === "subscription first") events.reverse();
            const waiting = async (count) => {
              for (let tries = 0; tries < 100; tries++) {
                const row = await one(
                  "SELECT count(*)::integer AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM auth_user%'",
                );
                if (row.n >= count) return;
                await new Promise((done) => setTimeout(done, 10));
              }
              assert.fail("the event did not wait for the account's row");
            };
            const blocker = await pool.connect();
            let sent;
            try {
              await blocker.query("BEGIN");
              await blocker.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [user]);
              sent = [];
              for (const [type, data, eventAt] of events) {
                sent.push(send(type, data, { eventAt, pending: true }));
                await waiting(sent.length);
              }
            } finally {
              await blocker.query("COMMIT");
              blocker.release();
            }
            for (const { row } of await Promise.all(sent))
              assert.deepEqual([row.status, row.outcome], ["processed", null], order_);
            assert.equal(await held(user), "startup", order_);
            assert.equal((await sub(user)).status, "active", order_);
            assert.equal((await orderRow(orderId)).status, "paid", order_);
          }
        },
      );

      await t.test("a renewal at the price the membership was bought for is accepted", async () => {
        // Bought before the prices of 2026-12-14: Dodo keeps charging what was agreed.
        await member("old");
        const orderId = await order("old", "startup");
        await q("UPDATE billing_order SET amount_minor=2551 WHERE id=$1", [orderId]);
        const metadata = meta(orderId, "startup");
        await send(
          "payment.succeeded",
          payment("old", 1, "startup", {
            metadata,
            checkout_session_id: "cks_old",
            charge_type: "new",
            total_amount: 2551,
          }),
        );
        await send("subscription.active", subscription("old", "startup", { metadata }), {
          eventAt: at(0, 1),
        });
        const renewed = await send(
          "payment.succeeded",
          payment("old", 2, "startup", {
            metadata,
            total_amount: 2551,
            created_at: N1.toISOString(),
          }),
          { when: N1 },
        );
        assert.deepEqual([renewed.row.status, renewed.row.outcome], ["processed", null]);
        assert.equal(await held("old"), "startup");
        // The payment alone gives a calendar month, which is shorter than 31 days from the end of January.
        const { until } = await one("SELECT $1::timestamptz + interval '1 month' AS until", [N1]);
        same((await sub("old")).paid_through, until);
        // Any other amount is still held.
        const wrong = await send(
          "payment.succeeded",
          payment("old", 3, "startup", { metadata, total_amount: 2550 }),
          { when: N2 },
        );
        assert.deepEqual([wrong.row.status, wrong.row.outcome], ["held", "amount_mismatch"]);
      });

      await t.test(
        "failed renewal: back to Basic at the period end, then granted again",
        async () => {
          await send(
            "payment.failed",
            payment("m1", 3, "startup", {
              metadata: m1.metadata,
              status: "failed",
              error_code: "CARD_DECLINED",
              created_at: N2.toISOString(),
            }),
            { when: N2 },
          );
          // The failed payment alone takes nothing.
          assert.equal(await held("m1"), "startup");
          await send(
            "subscription.on_hold",
            subscription("m1", "startup", {
              metadata: m1.metadata,
              status: "on_hold",
              next_billing_date: N2.toISOString(),
              previous_billing_date: N1.toISOString(),
            }),
            { when: N2, eventAt: at(62, 1) },
          );
          let row = await sub("m1");
          assert.equal(row.status, "on_hold");
          assert.equal(row.granted, false);
          assert.equal(await held("m1"), "basic");
          let trail = await decisions("m1");
          assert.equal(trail.length, 2);
          assert.deepEqual(trail[1], {
            previous: "startup",
            package: "basic",
            actor: null,
            reason: "Dodo: članarina Startup je istekla.",
            subscription: row.id,
          });
          assert.deepEqual(
            await one(
              "SELECT status,error_code,package FROM billing_payment WHERE dodo_payment_id='pay_m1_3'",
            ),
            { status: "failed", error_code: "CARD_DECLINED", package: null },
          );

          await send(
            "payment.succeeded",
            payment("m1", 4, "startup", {
              metadata: m1.metadata,
              created_at: at(62, 60).toISOString(),
            }),
            { when: at(62, 60) },
          );
          await send(
            "subscription.active",
            subscription("m1", "startup", {
              metadata: m1.metadata,
              next_billing_date: N3.toISOString(),
              previous_billing_date: at(62, 60).toISOString(),
            }),
            { when: at(62, 60), eventAt: at(62, 61) },
          );
          row = await sub("m1");
          assert.equal(row.status, "active");
          assert.equal(row.granted, true);
          same(row.paid_through, N3);
          assert.equal(await held("m1"), "startup");
          trail = await decisions("m1");
          assert.equal(trail.length, 3);
          assert.equal(trail[2].reason, "Dodo: plaćena članarina Startup.");
          assert.equal((await periods("m1")).length, 3);
        },
      );

      await t.test("declined, then a later succeeded payment on the same session", async () => {
        await member("m9");
        const orderId = await order("m9", "startup");
        // No metadata: the order is found by its checkout session.
        await send(
          "payment.failed",
          payment("m9", 1, "startup", {
            status: "failed",
            error_code: "CARD_DECLINED",
            checkout_session_id: "cks_m9",
            charge_type: "new",
          }),
        );
        assert.equal((await orderRow(orderId)).status, "failed");
        assert.equal(await held("m9"), "basic");
        assert.equal(await sub("m9"), undefined);
        await send(
          "payment.succeeded",
          payment("m9", 2, "startup", {
            checkout_session_id: "cks_m9",
            charge_type: "new",
            created_at: at(0, 30).toISOString(),
          }),
          { eventAt: at(0, 30) },
        );
        assert.deepEqual(await orderRow(orderId), {
          status: "paid",
          hold_reason: null,
          dodo_payment_id: "pay_m9_2",
          dodo_subscription_id: "sub_m9",
        });
        assert.equal(await held("m9"), "startup");
        // A later word that the first payment failed changes nothing.
        await send(
          "payment.failed",
          payment("m9", 2, "startup", { status: "failed", checkout_session_id: "cks_m9" }),
          { eventAt: at(0, 31) },
        );
        assert.equal((await orderRow(orderId)).status, "paid");
        assert.equal(
          (await one("SELECT status FROM billing_payment WHERE dodo_payment_id='pay_m9_2'")).status,
          "succeeded",
        );
      });

      await t.test(
        "refund: a partial one is recorded, the full amount revokes at once",
        async () => {
          await buy("m10", "business");
          assert.equal(await held("m10"), "business");
          const refund = (n, amount, change = {}) => ({
            refund_id: `ref_m10_${n}`,
            payment_id: "pay_m10_1",
            business_id: "bus_fixture",
            amount,
            currency: "EUR",
            is_partial: true,
            status: "succeeded",
            reason: null,
            created_at: at(1).toISOString(),
            ...change,
          });
          const partial = await send("refund.succeeded", refund(1, 1000), { when: at(1) });
          assert.equal(partial.row.status, "processed");
          assert.equal(partial.row.user_id, "m10");
          assert.equal(await held("m10"), "business");
          assert.equal(
            (
              await one(
                "SELECT refunded_minor AS n FROM billing_payment WHERE dodo_payment_id='pay_m10_1'",
              )
            ).n,
            1000,
          );
          await send("refund.failed", refund(2, 5136, { status: "failed" }), { when: at(1) });
          assert.equal(await held("m10"), "business");
          assert.equal(
            (
              await one(
                "SELECT refunded_minor AS n FROM billing_payment WHERE dodo_payment_id='pay_m10_1'",
              )
            ).n,
            1000,
          );
          await send("refund.succeeded", refund(3, 5136), { when: at(1) });
          const row = await sub("m10");
          assert.equal(row.granted, false);
          same(row.refund_revoked_at, at(1));
          assert.equal(await held("m10"), "basic");
          assert.equal(
            (
              await one(
                "SELECT refunded_minor AS n FROM billing_payment WHERE dodo_payment_id='pay_m10_1'",
              )
            ).n,
            6136,
          );
          assert.equal(
            (await decisions("m10")).at(-1).reason,
            "Dodo: uplata za članarinu Business je vraćena.",
          );
          assert.deepEqual(
            (await q("SELECT status,amount_minor FROM billing_refund ORDER BY dodo_refund_id"))
              .rows,
            [
              { status: "succeeded", amount_minor: 1000 },
              { status: "failed", amount_minor: 5136 },
              { status: "succeeded", amount_minor: 5136 },
            ],
          );
          // A dispute is held for the administration and changes no entitlement.
          const dispute = await send(
            "dispute.opened",
            { dispute_id: "dsp_m10_1", payment_id: "pay_m10_1", amount: "6136", currency: "EUR" },
            { when: at(1) },
          );
          assert.equal(dispute.row.status, "held");
          assert.equal(dispute.row.outcome, "dispute");
          assert.equal(
            (
              await one(
                "SELECT dispute_status AS s FROM billing_payment WHERE dodo_payment_id='pay_m10_1'",
              )
            ).s,
            "opened",
          );
        },
      );

      await t.test(
        "a manual assignment is neither overwritten by a renewal nor revoked at the end",
        async () => {
          const { metadata } = await buy("m11", "startup");
          await holdPackage(pool, { user: { id: "m11" } }, "business", { user: { id: "owner" } });
          await send(
            "payment.succeeded",
            payment("m11", 2, "startup", { metadata, created_at: N1.toISOString() }),
            { when: N1 },
          );
          assert.equal(await held("m11"), "business");
          assert.equal((await decisions("m11")).length, 2);
          assert.equal((await sub("m11")).granted, true);
          await send(
            "subscription.expired",
            subscription("m11", "startup", {
              metadata,
              status: "expired",
              next_billing_date: N2.toISOString(),
              previous_billing_date: N1.toISOString(),
            }),
            { when: at(100) },
          );
          const row = await sub("m11");
          assert.equal(row.status, "expired");
          assert.equal(row.granted, false);
          assert.equal(await held("m11"), "business");
          const trail = await decisions("m11");
          assert.equal(trail.length, 2);
          assert.equal(trail[1].actor, "owner");
        },
      );

      await t.test("stale events, unknown references and a second subscription", async () => {
        await buy("m12", "startup");
        const stale = await send(
          "subscription.updated",
          subscription("m12", "startup", { cancel_at_next_billing_date: true }),
          { eventAt: at(0, -3600) },
        );
        assert.equal(stale.row.status, "ignored");
        assert.equal(stale.row.outcome, "stale");
        assert.equal((await sub("m12")).cancel_at_period_end, false);
        dodoSubscriptions.set("sub_m12", subscription("m12", "startup"));

        const unknown = await send(
          "payment.succeeded",
          payment("nobody", 1, "startup", { checkout_session_id: "cks_nobody" }),
          { pending: true },
        );
        assert.equal(unknown.row.status, "pending");
        assert.equal(unknown.row.attempts, 1);
        for (let attempt = 2; attempt <= 5; attempt++) {
          await processInboxEvent(pool, config, unknown.row.id, t0, dodo);
          const row = await inbox(unknown.id);
          assert.equal(row.status, "pending");
          assert.equal(row.attempts, attempt);
        }
        await processInboxEvent(pool, config, unknown.row.id, t0, dodo);
        const row = await inbox(unknown.id);
        assert.equal(row.status, "held");
        assert.equal(row.outcome, "unknown_reference");
        assert.equal(row.attempts, 6);
        assert.equal(
          (
            await one(
              "SELECT count(*)::integer AS n FROM billing_payment WHERE dodo_payment_id='pay_nobody_1'",
            )
          ).n,
          0,
        );

        const second = await order("m12", "business", { session: "cks_m12b" });
        const other = await send(
          "subscription.active",
          {
            ...subscription("m12", "business", { metadata: meta(second, "business") }),
            subscription_id: "sub_m12b",
          },
          { eventAt: at(0, 5) },
        );
        dodoSubscriptions.delete("sub_m12b");
        assert.equal(other.row.status, "held");
        assert.equal(other.row.outcome, "second_subscription");
        assert.equal(
          (await one("SELECT count(*)::integer AS n FROM billing_subscription WHERE user_id='m12'"))
            .n,
          1,
        );
        assert.equal(await held("m12"), "startup");
        // An event type the app does not use is kept and ignored.
        const ignored = await send("payment.processing", payment("m12", 5, "startup"));
        assert.equal(ignored.row.status, "ignored");
      });

      let m8;
      await t.test(
        "change of package: up at the change date, down without touching a business",
        async () => {
          m8 = await buy("m8", "startup");
          const { metadata } = m8;
          const change = (pkg, when) => ({
            id: `sch_${pkg}`,
            product_id: products[pkg],
            quantity: 1,
            effective_at: when.toISOString(),
            created_at: t0.toISOString(),
          });
          await send(
            "subscription.updated",
            subscription("m8", "startup", { metadata, scheduled_change: change("business", N1) }),
            { eventAt: at(0, 10) },
          );
          let row = await sub("m8");
          assert.equal(row.scheduled_package, "business");
          same(row.scheduled_effective_at, N1);
          assert.equal(row.package, "startup");
          assert.equal(await held("m8"), "startup");

          await send(
            "payment.succeeded",
            payment("m8", 2, "business", {
              metadata,
              charge_type: "plan_change",
              created_at: N1.toISOString(),
            }),
            { when: N1 },
          );
          assert.equal(await held("m8"), "business");
          await send(
            "subscription.plan_changed",
            subscription("m8", "business", {
              metadata,
              next_billing_date: N2.toISOString(),
              previous_billing_date: N1.toISOString(),
            }),
            { when: N1, eventAt: at(31, 1) },
          );
          row = await sub("m8");
          assert.equal(row.package, "business");
          assert.equal(row.scheduled_package, null);
          assert.equal(row.scheduled_effective_at, null);
          let trail = await decisions("m8");
          assert.equal(trail.length, 2);
          assert.equal(trail[1].reason, "Dodo: plaćena članarina Business.");

          const category = randomUUID();
          await q(
            "INSERT INTO directory_category(id,name,slug) VALUES($1,'Zanati','zanati-fixture')",
            [category],
          );
          for (let n = 1; n <= 5; n++)
            await q(
              `INSERT INTO directory_business(id,owner_user_id,title,category_id,description,city,latitude,longitude,status,published_at)
             VALUES($1,'m8',$2,$3,$4,'Zenica',44.2,17.9,'published',clock_timestamp())`,
              [randomUUID(), `Djelatnost m8 ${n}`, category, "x".repeat(120)],
            );
          await send(
            "subscription.updated",
            subscription("m8", "business", {
              metadata,
              next_billing_date: N2.toISOString(),
              scheduled_change: change("basic", N2),
            }),
            { when: N1, eventAt: at(31, 10) },
          );
          assert.equal((await sub("m8")).scheduled_package, "basic");
          assert.equal(await held("m8"), "business");
          await send(
            "payment.succeeded",
            payment("m8", 3, "basic", {
              metadata,
              charge_type: "plan_change",
              created_at: N2.toISOString(),
            }),
            { when: N2 },
          );
          await send(
            "subscription.plan_changed",
            subscription("m8", "basic", {
              metadata,
              next_billing_date: N3.toISOString(),
              previous_billing_date: N2.toISOString(),
            }),
            { when: N2, eventAt: at(62, 1) },
          );
          row = await sub("m8");
          assert.equal(row.package, "basic");
          assert.equal(row.granted, true);
          assert.equal(await held("m8"), "basic");
          trail = await decisions("m8");
          assert.equal(trail.length, 3);
          assert.deepEqual(trail[2], {
            previous: "business",
            package: "basic",
            actor: null,
            reason: "Dodo: članarina promijenjena na Basic.",
            subscription: row.id,
          });
          // Every business is still there and published; the account only cannot add one.
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM directory_business WHERE owner_user_id='m8' AND status='published' AND deleted_at IS NULL",
              )
            ).n,
            5,
          );
          const allowance = await readBusinessAllowance(pool, "m8");
          assert.deepEqual(allowance, { package: "basic", limit: 1, used: 5 });

          // A change scheduled and then taken back leaves everything as it was.
          await send(
            "subscription.updated",
            subscription("m8", "basic", {
              metadata,
              next_billing_date: N3.toISOString(),
              scheduled_change: change("startup", N3),
            }),
            { when: N2, eventAt: at(62, 10) },
          );
          assert.equal((await sub("m8")).scheduled_package, "startup");
          await send(
            "subscription.updated",
            subscription("m8", "basic", { metadata, next_billing_date: N3.toISOString() }),
            { when: N2, eventAt: at(62, 20) },
          );
          row = await sub("m8");
          assert.equal(row.scheduled_package, null);
          assert.equal(row.package, "basic");
          assert.equal((await decisions("m8")).length, 3);
        },
      );

      await t.test(
        "cancellation: kept until the paid time ends; the sweep closes what is left",
        async () => {
          const { metadata } = await buy("m7", "startup");
          await send(
            "subscription.updated",
            subscription("m7", "startup", { metadata, cancel_at_next_billing_date: true }),
            { eventAt: at(0, 10) },
          );
          assert.equal((await sub("m7")).cancel_at_period_end, true);
          await send(
            "subscription.cancelled",
            subscription("m7", "startup", {
              metadata,
              status: "cancelled",
              cancel_at_next_billing_date: true,
              cancelled_at: at(0, 20).toISOString(),
            }),
            { eventAt: at(0, 20) },
          );
          let row = await sub("m7");
          assert.equal(row.status, "cancelled");
          assert.equal(row.granted, true);
          assert.equal(await held("m7"), "startup");

          // What the sweep finds besides: an order never opened, an open order nobody paid, an
          // open order that was paid without any event reaching us, fees, and an old event body.
          await member("m13");
          const created = await order("m13", "startup", { status: "created" });
          await member("m14");
          const paidLate = await order("m14", "startup");
          const sweepAt = at(40);
          dodoCheckouts.set("cks_m14", {
            id: "cks_m14",
            payment_id: "pay_m14_1",
            payment_status: "succeeded",
          });
          dodoPayments.set(
            "pay_m14_1",
            payment("m14", 1, "startup", {
              metadata: meta(paidLate, "startup"),
              checkout_session_id: "cks_m14",
              charge_type: "new",
              created_at: at(39).toISOString(),
            }),
          );
          dodoSubscriptions.set(
            "sub_m14",
            subscription("m14", "startup", {
              metadata: meta(paidLate, "startup"),
              next_billing_date: at(70).toISOString(),
              previous_billing_date: at(39).toISOString(),
            }),
          );
          const abandoned = (
            await one("SELECT id FROM billing_order WHERE dodo_session_id='cks_m12b'")
          ).id;
          const entry = (id, type, amount, credit) => ({
            id,
            business_id: "bus_fixture",
            event_type: type,
            amount,
            currency: "EUR",
            is_credit: credit,
            reference_object_id: "pay_m1_1",
            created_at: t0.toISOString(),
          });
          dodoLedger.set("pay_m1_1", [
            entry("led_1", "payment", 4090, true),
            entry("led_2", "payment_fees", 115, false),
            entry("led_3", "tax_fee", 12, false),
            entry("led_4", "refund_fees", 2, true),
          ]);
          await q("UPDATE billing_webhook_inbox SET received_at=$2 WHERE event_id=$1", [
            m1.first.id,
            at(-60),
          ]);

          assert.equal(await billingSweep(pool, config, dodo, sweepAt), true);

          row = await sub("m7");
          assert.equal(row.granted, false);
          assert.equal(await held("m7"), "basic");
          assert.equal(
            (await decisions("m7")).at(-1).reason,
            "Dodo: članarina Startup je istekla.",
          );
          assert.equal((await orderRow(created)).status, "abandoned");
          assert.equal((await orderRow(abandoned)).status, "abandoned");
          assert.deepEqual(await orderRow(paidLate), {
            status: "paid",
            hold_reason: null,
            dodo_payment_id: "pay_m14_1",
            dodo_subscription_id: "sub_m14",
          });
          assert.equal(await held("m14"), "startup");
          const late = await sub("m14");
          assert.equal(late.status, "active");
          assert.equal(late.granted, true);
          same(late.paid_through, at(70));
          assert.deepEqual(
            await one(
              "SELECT fee_minor,fee_currency,fee_sync_attempts,fees_synced_at IS NOT NULL AS synced FROM billing_payment WHERE dodo_payment_id='pay_m1_1'",
            ),
            { fee_minor: 125, fee_currency: "EUR", fee_sync_attempts: 1, synced: true },
          );
          assert.equal((await one("SELECT count(*)::integer AS n FROM billing_ledger_entry")).n, 4);
          // A payment with no ledger entries yet keeps an unknown fee, never zero.
          assert.deepEqual(
            await one(
              "SELECT fee_minor,fee_sync_attempts,fees_synced_at FROM billing_payment WHERE dodo_payment_id='pay_m2_1'",
            ),
            { fee_minor: null, fee_sync_attempts: 1, fees_synced_at: null },
          );
          assert.equal((await inbox(m1.first.id)).body, "{}");
          assert.notEqual((await inbox("msg_route_1")).body, "{}");
          // Nothing but reads went to Dodo.
          assert.ok(dodoCalls.length > 0 && dodoCalls.every((call) => call.startsWith("GET ")));
          // A sweep cannot run beside another one.
          const guard = await pool.connect();
          try {
            await guard.query("BEGIN");
            await guard.query("SELECT pg_advisory_xact_lock(7302079)");
            assert.equal(await billingSweep(pool, config, dodo, sweepAt), false);
          } finally {
            await guard.query("ROLLBACK");
            guard.release();
          }
        },
      );

      await t.test(
        "erasure is refused while a subscription is live and clears the card after",
        async () => {
          const erase = async (id) => {
            const client = await pool.connect();
            try {
              await client.query("BEGIN");
              await eraseAccountRows(
                client,
                { id, email: `${id}@fixture.invalid` },
                randomUUID(),
                "owner",
                config,
              );
              await client.query("COMMIT");
            } catch (error) {
              await client.query("ROLLBACK");
              throw error;
            } finally {
              client.release();
            }
          };
          await assert.rejects(
            erase("m12"),
            (error) => error.status === 409 && error.code === "SUBSCRIPTION_ACTIVE",
          );
          assert.equal(
            (await one("SELECT erased_at FROM auth_user WHERE id='m12'")).erased_at,
            null,
          );
          assert.equal((await sub("m7")).card_last4, "4242");
          await erase("m7");
          const row = await sub("m7");
          assert.equal(row.card_network, null);
          assert.equal(row.card_last4, null);
          assert.equal(
            (await one("SELECT count(*)::integer AS n FROM billing_customer WHERE user_id='m7'")).n,
            0,
          );
          const bodies = (
            await q("SELECT DISTINCT body FROM billing_webhook_inbox WHERE user_id='m7'")
          ).rows;
          assert.deepEqual(bodies, [{ body: "{}" }]);
          // The payment, its period and the subscription stay: they hold no name and no address.
          assert.equal(
            (await one("SELECT count(*)::integer AS n FROM billing_payment WHERE user_id='m7'")).n,
            1,
          );
          assert.equal((await periods("m7")).length, 1);
          assert.notEqual(
            (await one("SELECT erased_at FROM auth_user WHERE id='m7'")).erased_at,
            null,
          );
        },
      );

      await t.test(
        "mode switch: a granted test subscription is revoked when the mode is live",
        async () => {
          assert.equal((await sub("m14")).granted, true);
          const live = {
            ...config,
            mode: "live",
            baseUrl: "https://live.dodopayments.com",
            apiKey: "dodo_live_fixture",
          };
          const before = dodoCalls.length;
          assert.equal(
            await billingSweep(
              pool,
              live,
              createDodoClient(live, async () => {
                throw new Error("Nothing is read from Dodo for another mode's rows.");
              }),
              at(41),
            ),
            true,
          );
          assert.equal(dodoCalls.length, before);
          assert.equal((await sub("m14")).granted, false);
          assert.equal(await held("m14"), "basic");
          assert.equal(
            (await decisions("m14")).at(-1).reason,
            "Dodo: testna članarina je isključena.",
          );
          // A package the administration set by hand stays through the switch.
          assert.equal(await held("m11"), "business");
          assert.equal(
            (await one("SELECT count(*)::integer AS n FROM billing_subscription WHERE granted")).n,
            0,
          );
        },
      );
      await t.test(
        "a subscription still pending takes a snapshot dated before its payment",
        async () => {
          await member("s1");
          const orderId = await order("s1", "startup");
          const metadata = meta(orderId, "startup");
          await send(
            "payment.succeeded",
            payment("s1", 1, "startup", {
              metadata,
              checkout_session_id: "cks_s1",
              charge_type: "new",
              card_network: " Visa ",
              created_at: at(0, 5).toISOString(),
            }),
            { eventAt: at(0, 5) },
          );
          let row = await sub("s1");
          assert.equal(row.status, "pending");
          // The brand is kept in lower case, whatever the case Dodo sends it in.
          assert.equal(row.card_network, "visa");
          assert.equal(row.card_last4, "4242");
          const early = await send(
            "subscription.active",
            subscription("s1", "startup", { metadata }),
            {
              eventAt: t0,
            },
          );
          assert.equal(early.row.status, "processed");
          row = await sub("s1");
          assert.equal(row.status, "active");
          same(row.paid_through, N1);
          // Once it is no longer pending, an older event is stale again.
          const stale = await send(
            "subscription.updated",
            subscription("s1", "startup", { metadata, cancel_at_next_billing_date: true }),
            { eventAt: at(0, -10) },
          );
          assert.equal(stale.row.outcome, "stale");
          assert.equal((await sub("s1")).cancel_at_period_end, false);
        },
      );

      await t.test(
        "a refund without an amount is read from Dodo, and never counted as nothing",
        async () => {
          await buy("r1", "business");
          const refund = (user, n) => ({
            refund_id: `ref_${user}_${n}`,
            payment_id: `pay_${user}_1`,
            business_id: "bus_fixture",
            amount: null,
            currency: null,
            is_partial: false,
            status: "succeeded",
            reason: null,
            created_at: at(1).toISOString(),
          });
          dodoPayments.set(
            "pay_r1_1",
            payment("r1", 1, "business", {
              refunds: [
                {
                  refund_id: "ref_r1_1",
                  payment_id: "pay_r1_1",
                  amount: 6136,
                  status: "succeeded",
                },
              ],
            }),
          );
          const full = await send("refund.succeeded", refund("r1", 1), { when: at(1) });
          assert.equal(full.row.status, "processed");
          assert.equal(
            (
              await one(
                "SELECT refunded_minor AS n FROM billing_payment WHERE dodo_payment_id='pay_r1_1'",
              )
            ).n,
            6136,
          );
          assert.equal(
            (
              await one(
                "SELECT amount_minor AS n FROM billing_refund WHERE dodo_refund_id='ref_r1_1'",
              )
            ).n,
            6136,
          );
          assert.equal((await sub("r1")).granted, false);
          assert.equal(await held("r1"), "basic");

          // Dodo does not know the amount either: tried again, then held for the administration.
          await buy("r2", "business");
          const unknown = await send("refund.succeeded", refund("r2", 1), {
            when: at(1),
            pending: true,
          });
          assert.equal(unknown.row.status, "pending");
          assert.equal(unknown.row.attempts, 1);
          for (let attempt = 2; attempt <= 6; attempt++)
            await processInboxEvent(pool, config, unknown.row.id, at(1), dodo);
          const row = await inbox(unknown.id);
          assert.equal(row.status, "held");
          assert.equal(row.outcome, "refund_amount_unknown");
          assert.equal(row.user_id, "r2");
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM billing_refund WHERE dodo_refund_id='ref_r2_1'",
              )
            ).n,
            0,
          );
          assert.equal(await held("r2"), "business");
        },
      );

      await t.test(
        "an event with a field of the wrong type is held after six attempts",
        async () => {
          await member("s2");
          const orderId = await order("s2", "startup");
          const broken = await send(
            "payment.succeeded",
            payment("s2", 1, "startup", {
              metadata: meta(orderId, "startup"),
              total_amount: "4090",
            }),
            { pending: true },
          );
          assert.equal(broken.row.status, "pending");
          assert.equal(broken.row.attempts, 1);
          for (let attempt = 2; attempt <= 6; attempt++)
            await processInboxEvent(pool, config, broken.row.id, t0, dodo);
          const row = await inbox(broken.id);
          assert.equal(row.status, "held");
          assert.equal(row.outcome, "invalid_event");
          assert.equal(row.attempts, 6);
          assert.equal(await held("s2"), "basic");
          assert.equal((await orderRow(orderId)).status, "open");
        },
      );

      // The shop: Dodo as order creation sees it. Its answers are set by each case.
      const shop = {
        checkouts: [],
        prices: { ...amounts },
        answer: null,
      };
      const shopClient = createDodoClient(config, async (url, init) => {
        const { pathname } = new URL(url);
        const [, kind, id] = pathname.split("/");
        if (init.method === "GET" && kind === "products") {
          const pkg = Object.keys(products).find((key) => products[key] === id);
          return Response.json({
            product_id: id,
            is_recurring: true,
            price: {
              type: "recurring_price",
              currency: "EUR",
              price: shop.prices[pkg],
              payment_frequency_interval: "Month",
              payment_frequency_count: 1,
              tax_inclusive: true,
            },
          });
        }
        assert.equal(`${init.method} ${pathname}`, "POST /checkouts");
        const body = JSON.parse(init.body);
        shop.checkouts.push(body);
        if (shop.answer) return shop.answer(body);
        const session = `cks_shop_${shop.checkouts.length}`;
        return Response.json({
          session_id: session,
          checkout_url: `https://test.checkout.dodopayments.com/session/${session}`,
        });
      });
      const shopDeps = { pool, config, dodo: shopClient, origin: "https://ahibizz.example" };
      const input = (pkg, change = {}) => ({
        requestId: randomUUID(),
        package: pkg,
        theme: "dark",
        retry: false,
        ...change,
      });
      const refused = (status, code) => (error) => error.status === status && error.code === code;
      const stored = (id) =>
        one(
          "SELECT status,package,trial_days,theme,retry,dodo_session_id,checkout_url,amount_minor,product_id FROM billing_order WHERE id=$1",
          [id],
        );

      let o1;
      await t.test(
        "an order: created once, replayed, reused while open, replaced by another package",
        async () => {
          forgetProductCheck();
          await member("o1");
          const first = input("startup");
          const made = await placeOrder(shopDeps, "o1", first, "bs", undefined, t0);
          assert.equal(made.status, 201);
          assert.equal(made.body.mode, "test");
          assert.equal(
            made.body.checkoutUrl,
            "https://test.checkout.dodopayments.com/session/cks_shop_1",
          );
          assert.deepEqual(await stored(made.body.orderId), {
            status: "open",
            package: "startup",
            trial_days: 0,
            theme: "dark",
            retry: false,
            dodo_session_id: "cks_shop_1",
            checkout_url: made.body.checkoutUrl,
            amount_minor: 4090,
            product_id: products.startup,
          });
          const sent = shop.checkouts[0];
          assert.deepEqual(sent.product_cart, [{ product_id: products.startup, quantity: 1 }]);
          assert.deepEqual(sent.customer, { email: "o1@fixture.invalid", name: "Osoba o1" });
          assert.equal(
            sent.return_url,
            `https://ahibizz.example/naplata/povratak?narudzba=${made.body.orderId}`,
          );
          assert.deepEqual(sent.metadata, meta(made.body.orderId, "startup"));
          assert.equal(sent.customization.force_language, "hr");
          assert.equal(sent.customization.theme_config.pay_button_text, "Plati 40,90 €");
          // The same request again, and a new request for the same thing, give the same order.
          const replay = await placeOrder(shopDeps, "o1", first, "bs", undefined, t0);
          assert.deepEqual(replay, { status: 200, body: made.body });
          const again = await placeOrder(shopDeps, "o1", input("startup"), "bs", undefined, t0);
          assert.deepEqual(again, { status: 200, body: made.body });
          assert.equal(shop.checkouts.length, 1);
          // Another package closes the open order and makes a new one; the customer is not known
          // to Dodo yet, so the address is sent again.
          const other = await placeOrder(
            shopDeps,
            "o1",
            input("business", { theme: "light", retry: true }),
            "de",
            undefined,
            t0,
          );
          assert.equal(other.status, 201);
          assert.equal((await stored(made.body.orderId)).status, "abandoned");
          assert.equal(shop.checkouts[1].customization.theme, "light");
          assert.equal(shop.checkouts[1].customization.force_language, "de");
          assert.equal(
            shop.checkouts[1].customization.theme_config.pay_button_text,
            "Erneut versuchen · 61,36 €",
          );
          await assert.rejects(
            placeOrder(shopDeps, "o1", first, "bs", undefined, t0),
            refused(409, "ORDER_CLOSED"),
          );
          o1 = { orderId: other.body.orderId, session: "cks_shop_2" };
        },
      );

      await t.test(
        "an order is refused for those who cannot buy, and Basic waits for its last 30 days",
        async () => {
          await assert.rejects(
            placeOrder(shopDeps, "owner", input("startup"), "bs", undefined, t0),
            refused(409, "NOT_ELIGIBLE"),
          );
          await assert.rejects(
            placeOrder(shopDeps, "s1", input("business"), "bs", undefined, t0),
            refused(409, "ALREADY_SUBSCRIBED"),
          );
          await assert.rejects(
            placeOrder(shopDeps, "m11", input("startup"), "bs", undefined, at(101)),
            refused(409, "PACKAGE_BELOW_CURRENT"),
          );
          await member("o5");
          await assert.rejects(
            placeOrder(shopDeps, "o5", input("basic"), "bs", undefined, t0),
            refused(409, "BASIC_FREE"),
          );
          await q(
            `INSERT INTO account_free_period(user_id,package,started_at,free_until,source)
           VALUES('o5','basic',$1,$2,'first-access')`,
            [at(-345), at(20)],
          );
          await assert.rejects(
            placeOrder(shopDeps, "o5", input("basic"), "bs", undefined, at(-11)),
            refused(409, "BASIC_FREE"),
          );
          const before = shop.checkouts.length;
          const made = await placeOrder(shopDeps, "o5", input("basic"), "bs", undefined, t0);
          assert.equal(made.status, 201);
          assert.equal((await stored(made.body.orderId)).trial_days, 20);
          const sent = shop.checkouts[before];
          assert.deepEqual(sent.subscription_data, { trial_period_days: 20 });
          assert.equal(sent.customization.theme_config.pay_button_text, "Plati Basic");
          assert.equal(shop.checkouts.length, before + 1);
        },
      );

      await t.test(
        "an order when Dodo refuses, does not answer, answers oddly, or sells something else",
        async () => {
          const latest = async (user) =>
            one(
              "SELECT id,status FROM billing_order WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1",
              [user],
            );
          await member("o2");
          shop.answer = () => Response.json({ code: "INVALID_REQUEST" }, { status: 422 });
          await assert.rejects(
            placeOrder(shopDeps, "o2", input("startup"), "bs", undefined, t0),
            refused(502, "CHECKOUT_UNAVAILABLE"),
          );
          assert.equal((await latest("o2")).status, "failed");

          await member("o3");
          shop.answer = () => {
            throw new Error("network");
          };
          const lost = input("startup");
          await assert.rejects(
            placeOrder(shopDeps, "o3", lost, "bs", undefined, t0),
            refused(502, "CHECKOUT_UNAVAILABLE"),
          );
          // Dodo may have made a session: the order stays as it is and is never sent again.
          assert.equal((await latest("o3")).status, "created");
          const sentBefore = shop.checkouts.length;
          await assert.rejects(
            placeOrder(shopDeps, "o3", lost, "bs", undefined, t0),
            refused(409, "ORDER_IN_PROGRESS"),
          );
          assert.equal(shop.checkouts.length, sentBefore);

          await member("o4");
          shop.answer = () =>
            Response.json({
              session_id: "cks_shop_foreign",
              checkout_url: "https://test.checkout.dodopayments.com.example.net/session/x",
            });
          await assert.rejects(
            placeOrder(shopDeps, "o4", input("startup"), "bs", undefined, t0),
            refused(502, "CHECKOUT_UNAVAILABLE"),
          );
          assert.deepEqual(
            await one("SELECT status,dodo_session_id FROM billing_order WHERE user_id='o4'"),
            { status: "failed", dodo_session_id: null },
          );
          shop.answer = null;

          // The price in Dodo is not the price list's: nothing is sold.
          await member("o6");
          forgetProductCheck();
          shop.prices.startup = 2550;
          const sent = shop.checkouts.length;
          const error = console.error;
          const said = [];
          console.error = (...values) => said.push(values);
          try {
            await assert.rejects(
              placeOrder(shopDeps, "o6", input("startup"), "bs", undefined, t0),
              refused(503, "BILLING_UNAVAILABLE"),
            );
          } finally {
            console.error = error;
          }
          assert.deepEqual(said, [["Dodo product does not match the price list."]]);
          assert.equal((await latest("o6")).status, "failed");
          assert.equal(shop.checkouts.length, sent);
          shop.prices.startup = 4090;
          forgetProductCheck();
        },
      );

      await t.test(
        "verification: only Dodo's word counts, at most every ten seconds, for the owner alone",
        async () => {
          const deps = { pool, config, dodo };
          const calls = () => dodoCalls.length;
          await assert.rejects(verifyOrder(deps, o1.orderId, "o2", t0), refused(404, "NOT_FOUND"));
          await assert.rejects(
            verifyOrder(deps, randomUUID(), "o1", t0),
            refused(404, "NOT_FOUND"),
          );
          // Nothing paid yet.
          let before = calls();
          assert.deepEqual(await verifyOrder(deps, o1.orderId, "o1", t0), {
            orderId: o1.orderId,
            package: "business",
            state: "pending",
            paidThrough: null,
          });
          assert.equal(calls(), before + 1);
          // Asked again within ten seconds, Dodo is not asked again.
          before = calls();
          assert.equal((await verifyOrder(deps, o1.orderId, "o1", at(0, 9))).state, "pending");
          assert.equal(calls(), before);

          // The card was declined.
          dodoCheckouts.set(o1.session, {
            id: o1.session,
            payment_id: "pay_o1_1",
            payment_status: "failed",
          });
          dodoPayments.set(
            "pay_o1_1",
            payment("o1", 1, "business", {
              status: "failed",
              error_code: "CARD_DECLINED",
              metadata: meta(o1.orderId, "business"),
              checkout_session_id: o1.session,
              charge_type: "new",
            }),
          );
          assert.equal((await verifyOrder(deps, o1.orderId, "o1", at(0, 20))).state, "failed");
          assert.equal((await orderRow(o1.orderId)).status, "failed");
          assert.equal(await held("o1"), "basic");

          // The member tried again inside the same frame and it went through.
          dodoCheckouts.set(o1.session, {
            id: o1.session,
            payment_id: "pay_o1_2",
            payment_status: "succeeded",
          });
          dodoPayments.set(
            "pay_o1_2",
            payment("o1", 2, "business", {
              metadata: meta(o1.orderId, "business"),
              checkout_session_id: o1.session,
              charge_type: "new",
              created_at: at(0, 40).toISOString(),
            }),
          );
          dodoSubscriptions.set(
            "sub_o1",
            subscription("o1", "business", { metadata: meta(o1.orderId, "business") }),
          );
          const paid = await verifyOrder(deps, o1.orderId, "o1", at(0, 40));
          assert.equal(paid.state, "paid");
          assert.equal(paid.paidThrough, N1.toISOString());
          assert.equal(await held("o1"), "business");
          assert.equal((await sub("o1")).status, "active");
          // A paid order is answered from its row.
          before = calls();
          assert.equal((await verifyOrder(deps, o1.orderId, "o1", at(0, 90))).state, "paid");
          assert.equal(calls(), before);
          assert.equal(await paidOrderAmount(pool, o1.orderId, "o1"), 6136);
          assert.equal(await paidOrderAmount(pool, o1.orderId, "o2"), null);
          assert.equal((await storedOrderState(pool, o1.orderId, "o1")).state, "paid");
          assert.equal(await storedOrderState(pool, o1.orderId, "o2"), null);
        },
      );

      await t.test(
        "the free Basic year starts once, with the app open, for a member only",
        async () => {
          await member("f1");
          await startFreeTerm(pool, "f1", () => true, config);
          // With billing off nothing starts, open or not.
          await startFreeTerm(pool, "f1", () => false, null);
          assert.equal(
            await one("SELECT 1 AS n FROM account_free_period WHERE user_id='f1'"),
            undefined,
          );
          await startFreeTerm(pool, "f1", () => false, config);
          const term = await one(
            `SELECT package, source, free_until, started_at,
                  free_until = started_at + interval '12 months' AS year
             FROM account_free_period WHERE user_id='f1'`,
          );
          assert.equal(term.package, "basic");
          assert.equal(term.source, "first-access");
          assert.equal(term.year, true);
          await startFreeTerm(pool, "f1", () => false, config);
          same(
            (await one("SELECT free_until FROM account_free_period WHERE user_id='f1'")).free_until,
            term.free_until,
          );
          // Not the administration, and not an account already moved to a larger package.
          await startFreeTerm(pool, "owner", () => false, config);
          await startFreeTerm(pool, "m11", () => false, config);
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM account_free_period WHERE user_id IN ('owner','m11')",
              )
            ).n,
            0,
          );
          const state = await readMembershipStanding(pool, "f1", config, t0);
          assert.equal(state.standing, "free");
          assert.equal(state.package, "basic");
          assert.equal(state.freeUntil, term.free_until.toISOString());
          assert.deepEqual(state.canBuy, ["startup", "business"]);
          assert.deepEqual(state.usage, {
            businesses: { used: 0, limit: 1 },
            reels: { used: 0, limit: 1, per: "week" },
          });
          assert.equal(state.card, null);
          assert.equal(state.paymentProblem, false);
          const exempt = await readMembershipStanding(pool, "owner", config, t0);
          assert.equal(exempt.standing, "exempt");
          assert.equal(exempt.package, null);
          assert.equal((await readMembershipStanding(pool, "m11", config, t0)).standing, "manual");
        },
      );

      await t.test(
        "reminders: 30 days, 7 days and the end, each once; nobody lapses within 7 days of the notice",
        async () => {
          const term = (user, days) =>
            q(
              `INSERT INTO account_free_period(user_id,package,started_at,free_until,source)
             VALUES($1,'basic',$2,$3,'first-access')
             ON CONFLICT (user_id) DO UPDATE SET started_at=EXCLUDED.started_at, free_until=EXCLUDED.free_until`,
              [user, at(days - 365), at(days)],
            );
          await term("f1", 20);
          await member("f2");
          await term("f2", 5);
          await member("f3");
          await term("f3", -3);
          // A paying member, and one the administration gave a package, are never reminded.
          await term("o1", 5);
          await term("m11", 5);
          const kinds = async (user) =>
            (
              await q(
                "SELECT kind FROM billing_notice_mail WHERE recipient_user_id=$1 ORDER BY kind",
                [user],
              )
            ).rows.map((row) => row.kind);
          const lapse = async (user) =>
            (await one("SELECT lapses_at FROM billing_free_term WHERE user_id=$1", [user]))
              ?.lapses_at;

          await queueFreeTermReminders(pool, config, t0);
          assert.deepEqual(await kinds("f1"), ["free-30"]);
          assert.deepEqual(await kinds("f2"), ["free-7"]);
          assert.deepEqual(await kinds("f3"), ["free-7"]);
          assert.deepEqual(await kinds("o1"), []);
          assert.deepEqual(await kinds("m11"), []);
          assert.equal(await lapse("f1"), undefined);
          // Five free days are left, but the lapse is seven days after the notice.
          same(await lapse("f2"), at(7));
          // The year ended before billing was switched on: still seven days from the notice.
          same(await lapse("f3"), at(7));
          const count = async () =>
            (await one("SELECT count(*)::integer AS n FROM billing_notice_mail")).n;
          const before = await count();
          await queueFreeTermReminders(pool, config, t0);
          assert.equal(await count(), before);

          await queueFreeTermReminders(pool, config, at(14));
          assert.deepEqual(await kinds("f1"), ["free-30", "free-7"]);
          same(await lapse("f1"), at(21));
          assert.deepEqual(await kinds("f2"), ["free-7", "free-ended"]);
          assert.deepEqual(await kinds("f3"), ["free-7", "free-ended"]);
          same(await lapse("f2"), at(7));
          await queueFreeTermReminders(pool, config, at(14));
          assert.deepEqual(await kinds("f3"), ["free-7", "free-ended"]);
          for (const row of (
            await q(
              "SELECT term_end, recipient_user_id AS u FROM billing_notice_mail WHERE recipient_user_id='f1'",
            )
          ).rows)
            same(row.term_end, at(20));

          // Delivery, with a sender that only collects. While the app is closed nothing leaves.
          await q("UPDATE billing_notice_mail SET next_attempt_at=now() - interval '1 second'");
          const sent = [];
          const sender = async (message) => {
            sent.push(message);
          };
          const base = "https://ahibizz.example";
          assert.equal(await deliverNextBillingNotice(pool, config, base, sender, true), "idle");
          assert.equal(sent.length, 0);
          // f2 was moved to a larger package in the meantime: his reminders are closed unsent.
          await holdPackage(pool, { user: { id: "f2" } }, "startup", { user: { id: "owner" } });
          const results = [];
          for (let n = 0; n < 40; n++) {
            const result = await deliverNextBillingNotice(pool, config, base, sender, false);
            if (result === "idle") break;
            results.push(result);
          }
          assert.equal(results.filter((result) => result === "skipped").length, 2);
          assert.equal(results.includes("failed"), false);
          const to = (user) =>
            sent
              .filter((message) => message.to === `${user}@fixture.invalid`)
              .map((message) => message.kind)
              .sort();
          assert.deepEqual(to("f1"), ["membership-free-30", "membership-free-7"]);
          assert.deepEqual(to("f3"), ["membership-free-7", "membership-free-ended"]);
          assert.deepEqual(to("f2"), []);
          assert.deepEqual(to("o1"), []);
          for (const message of sent) {
            assert.equal(message.url, "https://ahibizz.example/naplata");
            assert.match(message.mailId, /^[0-9a-f-]{36}$/);
            assert.match(message.until, /^\d{2}\. \d{2}\. \d{4}\.$/);
          }
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM billing_notice_mail WHERE accepted_at IS NULL AND skipped_at IS NULL",
              )
            ).n,
            0,
          );
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM billing_notice_mail WHERE recipient_user_id='f2' AND skipped_at IS NOT NULL",
              )
            ).n,
            2,
          );
          // A sender that fails leaves the row for a later attempt.
          await q(
            "UPDATE account_free_period SET free_until=$1, started_at=$2 WHERE user_id='f1'",
            [at(21), at(-344)],
          );
          await queueFreeTermReminders(pool, config, t0);
          await q(
            "UPDATE billing_notice_mail SET next_attempt_at=now() - interval '1 second' WHERE accepted_at IS NULL AND skipped_at IS NULL",
          );
          assert.equal(
            await deliverNextBillingNotice(
              pool,
              config,
              base,
              async () => {
                throw new Error("smtp");
              },
              false,
            ),
            "failed",
          );
          assert.deepEqual(
            await one(
              "SELECT failures, claim_id, accepted_at FROM billing_notice_mail WHERE accepted_at IS NULL AND skipped_at IS NULL",
            ),
            { failures: 1, claim_id: null, accepted_at: null },
          );
        },
      );

      await t.test("a lapsed account keeps everything and cannot add until it pays", async () => {
        const category = (await one("SELECT id FROM directory_category LIMIT 1")).id;
        await q(
          `INSERT INTO directory_business(id,owner_user_id,title,category_id,description,city,latitude,longitude,status,published_at)
           VALUES($1,'f3','Djelatnost f3',$2,$3,'Zenica',44.2,17.9,'published',clock_timestamp())`,
          [randomUUID(), category, "x".repeat(120)],
        );
        // Before the lapse day: the package's own limits.
        assert.equal(await accountLapsed(pool, "f3", config), false);
        assert.deepEqual(await readBusinessAllowance(pool, "f3", config), {
          package: "basic",
          limit: 1,
          used: 1,
        });
        await q(
          "UPDATE billing_free_term SET lapses_at=now() - interval '1 minute' WHERE user_id='f3'",
        );
        assert.equal(await accountLapsed(pool, "f3", config), true);
        assert.deepEqual(await readBusinessAllowance(pool, "f3", config), {
          package: "basic",
          limit: 0,
          used: 1,
        });
        assert.deepEqual(await readUnitAllowance(pool, "f3", config), {
          package: "basic",
          limit: 0,
        });
        // With billing off nothing lapses.
        assert.deepEqual(await readBusinessAllowance(pool, "f3", null), {
          package: "basic",
          limit: 1,
          used: 1,
        });
        assert.deepEqual(await readUnitAllowance(pool, "f3", null), { package: "basic", limit: 1 });
        const state = await readMembershipStanding(pool, "f3", config, new Date());
        assert.equal(state.standing, "lapsed");
        assert.deepEqual(state.canBuy, ["basic", "startup", "business"]);
        assert.deepEqual(state.usage.businesses, { used: 1, limit: 0 });
        assert.equal(
          (
            await one(
              "SELECT count(*)::integer AS n FROM directory_business WHERE owner_user_id='f3' AND status='published' AND deleted_at IS NULL",
            )
          ).n,
          1,
        );
        // An account whose lapse day has not come is not lapsed.
        assert.equal(await accountLapsed(pool, "f1", config), false);
      });

      await t.test(
        "Moj paket: change from the next payment, take it back, cancel, a new card, the invoices",
        async () => {
          const { metadata } = await buy("c1", "startup");
          const remote = subscription("c1", "startup", { metadata });
          const asked = [];
          const club = createDodoClient(config, async (url, init) => {
            const { pathname } = new URL(url);
            const body = init.body ? JSON.parse(init.body) : undefined;
            asked.push([init.method, pathname, body]);
            if (init.method === "GET" && pathname === "/subscriptions/sub_c1")
              return Response.json(remote);
            if (init.method === "POST" && pathname === "/subscriptions/sub_c1/change-plan") {
              remote.scheduled_change = {
                id: "sch_c1",
                product_id: body.product_id,
                quantity: 1,
                effective_at: N1.toISOString(),
                created_at: t0.toISOString(),
              };
              return Response.json({});
            }
            if (
              init.method === "DELETE" &&
              pathname === "/subscriptions/sub_c1/change-plan/scheduled"
            ) {
              remote.scheduled_change = null;
              return new Response(null, { status: 204 });
            }
            if (init.method === "PATCH" && pathname === "/subscriptions/sub_c1") {
              remote.cancel_at_next_billing_date = body.cancel_at_next_billing_date;
              return Response.json({});
            }
            if (
              init.method === "POST" &&
              pathname === "/subscriptions/sub_c1/update-payment-method"
            )
              return Response.json({
                payment_link: "https://test.checkout.dodopayments.com/update/c1",
                payment_id: null,
                expires_on: null,
              });
            return Response.json({ code: "NOT_FOUND" }, { status: 404 });
          });
          const deps = { pool, config, dodo: club, origin: "https://ahibizz.example" };

          let state = await readMembershipStanding(pool, "c1", config, at(1));
          assert.equal(state.standing, "paid");
          assert.equal(state.package, "startup");
          assert.equal(state.nextChargeAt, N1.toISOString());
          assert.deepEqual(state.card, { network: "visa", last4: "4242" });
          assert.deepEqual(
            [state.canCancel, state.canChange, state.paymentProblem],
            [true, true, false],
          );
          assert.deepEqual(state.canBuy, []);

          state = await changeMembership(deps, "c1", { package: "business" }, at(1));
          assert.deepEqual(asked[0], [
            "POST",
            "/subscriptions/sub_c1/change-plan",
            {
              product_id: products.business,
              quantity: 1,
              proration_billing_mode: "full_immediately",
              effective_at: "next_billing_date",
              on_payment_failure: "prevent_change",
              cancel_scheduled_change_plan: true,
            },
          ]);
          assert.equal(state.nextPackage, "business");
          assert.equal(state.nextPackageAt, N1.toISOString());
          // Until the change date the account keeps its package and its limits.
          assert.equal(state.package, "startup");
          assert.equal(await held("c1"), "startup");
          assert.equal((await decisions("c1")).length, 1);

          state = await cancelScheduledMembershipChange(deps, "c1", at(1, 10));
          assert.equal(state.nextPackage, null);
          assert.equal(state.nextPackageAt, null);
          assert.equal((await sub("c1")).scheduled_package, null);
          await assert.rejects(
            cancelScheduledMembershipChange(deps, "c1", at(1, 11)),
            (error) => error.status === 409 && error.code === "NOTHING_SCHEDULED",
          );

          // Cancelling with a change scheduled: the change is taken back first, then the PATCH.
          await changeMembership(deps, "c1", { package: "basic" }, at(1, 20));
          asked.length = 0;
          state = await cancelMembership(deps, "c1", at(1, 30));
          assert.deepEqual(
            asked.map(([method, pathname]) => `${method} ${pathname}`),
            [
              "DELETE /subscriptions/sub_c1/change-plan/scheduled",
              "PATCH /subscriptions/sub_c1",
              "GET /subscriptions/sub_c1",
            ],
          );
          assert.deepEqual(asked[1][2], { cancel_at_next_billing_date: true });
          assert.equal(state.cancelAtPeriodEnd, true);
          assert.equal(state.nextChargeAt, null);
          assert.equal(state.paidThrough, N1.toISOString());
          assert.equal(state.nextPackage, null);
          assert.deepEqual([state.canCancel, state.canChange], [false, false]);
          assert.equal(await held("c1"), "startup");
          await assert.rejects(
            cancelMembership(deps, "c1", at(1, 31)),
            (error) => error.status === 409 && error.code === "NOTHING_TO_CANCEL",
          );
          await assert.rejects(
            changeMembership(deps, "c1", { package: "business" }, at(1, 31)),
            (error) => error.status === 409 && error.code === "CANNOT_CHANGE",
          );
          await assert.rejects(
            membershipCardLink(deps, "c1"),
            (error) => error.status === 409 && error.code === "NO_PAYMENT_PROBLEM",
          );

          // The invoices: the member's own, with what was charged; nobody else's.
          const invoices = await listInvoices(pool, "c1", config);
          assert.equal(invoices.length, 1);
          assert.deepEqual(
            {
              package: invoices[0].package,
              kmPrice: invoices[0].kmPrice,
              eurMinor: invoices[0].eurMinor,
              paidAt: invoices[0].paidAt,
            },
            { package: "startup", kmPrice: 80, eurMinor: 4090, paidAt: t0.toISOString() },
          );
          assert.deepEqual(await listInvoices(pool, "f1", config), []);
          assert.deepEqual(await listInvoices(pool, "c1", { mode: "live" }), []);

          // A failed charge: the membership has a payment problem and a new card can be entered.
          await send(
            "subscription.on_hold",
            subscription("c1", "startup", {
              metadata,
              status: "on_hold",
              cancel_at_next_billing_date: true,
              previous_billing_date: t0.toISOString(),
            }),
            { when: N1, eventAt: at(31, 1) },
          );
          state = await readMembershipStanding(pool, "c1", config, N1);
          assert.equal(state.standing, "paid");
          assert.equal(state.paymentProblem, true);
          // The card shows what is being paid for, though the account is back on Basic meanwhile.
          assert.equal(state.package, "startup");
          assert.equal(await held("c1"), "basic");
          assert.deepEqual(await membershipCardLink(deps, "c1"), {
            checkoutUrl: "https://test.checkout.dodopayments.com/update/c1?forceLanguage=hr",
            mode: "test",
          });
          assert.deepEqual(asked.at(-1), [
            "POST",
            "/subscriptions/sub_c1/update-payment-method",
            { type: "new", return_url: "https://ahibizz.example/naplata" },
          ]);
        },
      );

      await t.test(
        "the administration: how memberships stand, and the events held for a look",
        async () => {
          await q(
            `INSERT INTO directory_business(id,owner_user_id,title,category_id,description,city,latitude,longitude,status,published_at)
             SELECT $1,'s1','Djelatnost s1',id,$2,'Zenica',44.2,17.9,'published',clock_timestamp()
               FROM directory_category LIMIT 1`,
            [randomUUID(), "x".repeat(120)],
          );
          const view = await readAdminBilling(pool, config, new Date());
          assert.equal(view.mode, "test");
          const of = (id) => view.accounts.find((account) => account.userId === id);
          // Only accounts that keep a business are listed, as in the membership table.
          assert.equal(of("m1"), undefined);
          assert.equal(of("f3").standing, "lapsed");
          // What was left of test mode ended with the switch to live; m8 is a plain member now.
          assert.equal(of("m8").standing, "free");
          assert.equal(of("m8").paidThrough, null);
          assert.equal(of("s1").standing, "paid");
          assert.equal(of("s1").paidThrough, N1.toISOString());
          assert.equal(of("s1").paymentProblem, false);
          assert.ok(view.held.length >= 5 && view.held.length <= 100);
          const mismatch = view.held.find((event) => event.outcome === "amount_mismatch");
          assert.equal(mismatch.eventType, "payment.succeeded");
          assert.equal(mismatch.userName, "Osoba m4a");
          assert.equal(mismatch.amountMinor, 2550);
          assert.equal(mismatch.currency, "EUR");
          assert.match(mismatch.inboxId, /^\d+$/);
          for (const outcome of [
            "currency_mismatch",
            "product_mismatch",
            "unknown_reference",
            "second_subscription",
            "dispute",
          ])
            assert.ok(
              view.held.some((event) => event.outcome === outcome),
              outcome,
            );

          await resolveHeldEvent(pool, config, "owner", {
            inboxId: mismatch.inboxId,
            note: "Provjereno u Dodo panelu.",
          });
          assert.deepEqual(
            await one(
              "SELECT status, resolved_by, resolution_note, resolved_at IS NOT NULL AS resolved FROM billing_webhook_inbox WHERE id=$1",
              [mismatch.inboxId],
            ),
            {
              status: "held",
              resolved_by: "owner",
              resolution_note: "Provjereno u Dodo panelu.",
              resolved: true,
            },
          );
          const after = await readAdminBilling(pool, config, new Date());
          assert.equal(after.held.length, view.held.length - 1);
          assert.equal(
            after.held.some((event) => event.inboxId === mismatch.inboxId),
            false,
          );
          await assert.rejects(
            resolveHeldEvent(pool, config, "owner", { inboxId: mismatch.inboxId, note: "Opet." }),
            (error) => error.status === 404 && error.code === "NOT_FOUND",
          );
          // Looking at an event changes no package.
          assert.equal(await held("m4a"), "basic");
          assert.deepEqual(await decisions("m4a"), []);
        },
      );

      await t.test(
        "review: a trial runs from activation to its first charge without ever being held",
        async () => {
          const trialOrder = async (user) => {
            await member(user);
            await q(
              `INSERT INTO account_free_period(user_id,package,started_at,free_until,source)
             VALUES($1,'basic',$2,$3,'first-access')`,
              [user, at(-355), at(10)],
            );
            const id = randomUUID();
            await q(
              `INSERT INTO billing_order(id,user_id,request_id,mode,package,product_id,amount_minor,currency,trial_days,theme,status,dodo_session_id,checkout_url)
             VALUES($1,$2,$3,'test','basic',$4,2556,'EUR',10,'dark','open',$5,$6)`,
              [
                id,
                user,
                randomUUID(),
                products.basic,
                `cks_${user}`,
                `https://test.checkout.dodopayments.com/session/cks_${user}`,
              ],
            );
            return id;
          };
          // Activation with no payment at all: the package is given and the order is done.
          const order1 = await trialOrder("t1");
          const meta1 = meta(order1, "basic");
          await send(
            "subscription.active",
            subscription("t1", "basic", {
              metadata: meta1,
              next_billing_date: at(10).toISOString(),
            }),
          );
          let row = await sub("t1");
          assert.deepEqual([row.status, row.trial, row.granted], ["active", true, true]);
          same(row.paid_through, at(10));
          assert.deepEqual(
            (await periods("t1")).map((period) => period.kind),
            ["trial"],
          );
          assert.equal((await orderRow(order1)).status, "open");
          assert.equal((await storedOrderState(pool, order1, "t1")).state, "paid");
          assert.equal(await paidOrderAmount(pool, order1, "t1"), null);
          // The sweep finds the order open and long unpaid, and leaves it: its subscription gives
          // the package.
          assert.equal(await billingSweep(pool, config, dodo, at(0, 7200)), true);
          assert.equal((await orderRow(order1)).status, "open");
          // A zero-amount payment, if Dodo makes one, closes the order and charges nothing.
          const zero = await send(
            "payment.succeeded",
            payment("t1", 0, "basic", {
              metadata: meta1,
              total_amount: 0,
              settlement_amount: 0,
              checkout_session_id: "cks_t1",
              charge_type: "new",
            }),
            { eventAt: at(0, 2) },
          );
          assert.equal(zero.row.status, "processed");
          assert.equal((await orderRow(order1)).status, "paid");
          assert.deepEqual(
            (await periods("t1")).map((period) => period.kind),
            ["trial"],
          );
          // The first real charge, when the free days are over.
          const first = await send(
            "payment.succeeded",
            payment("t1", 1, "basic", { metadata: meta1, created_at: at(10).toISOString() }),
            { when: at(10) },
          );
          assert.equal(first.row.status, "processed");
          assert.deepEqual(
            (await periods("t1")).map((period) => period.kind),
            ["trial", "paid"],
          );
          assert.equal((await sub("t1")).granted, true);
          assert.deepEqual(
            await one(
              "SELECT status, package, gross_minor FROM billing_payment WHERE dodo_payment_id='pay_t1_1'",
            ),
            { status: "succeeded", package: "basic", gross_minor: 2556 },
          );

          // A package changed during the trial, with no payment before: the first charge is the new
          // package's, and it is not held against the order's amount.
          const order2 = await trialOrder("t2");
          const meta2 = meta(order2, "basic");
          await send(
            "subscription.active",
            subscription("t2", "basic", {
              metadata: meta2,
              next_billing_date: at(10).toISOString(),
            }),
          );
          await send(
            "subscription.updated",
            subscription("t2", "basic", {
              metadata: meta2,
              next_billing_date: at(10).toISOString(),
              scheduled_change: {
                id: "sch_t2",
                product_id: products.startup,
                quantity: 1,
                effective_at: at(10).toISOString(),
                created_at: t0.toISOString(),
              },
            }),
            { eventAt: at(0, 5) },
          );
          assert.equal((await sub("t2")).scheduled_package, "startup");
          const changed = await send(
            "payment.succeeded",
            payment("t2", 1, "startup", {
              metadata: meta2,
              charge_type: "plan_change",
              created_at: at(10).toISOString(),
            }),
            { when: at(10) },
          );
          assert.equal(changed.row.status, "processed");
          row = await sub("t2");
          assert.deepEqual(
            [row.package, row.scheduled_package, row.granted],
            ["startup", null, true],
          );
          assert.equal(await held("t2"), "startup");
          assert.equal((await orderRow(order2)).status, "paid");
        },
      );

      await t.test(
        "review: only an active subscription's next billing date is paid time",
        async () => {
          const hold = await buy("p9", "startup");
          await send(
            "subscription.on_hold",
            subscription("p9", "startup", {
              metadata: hold.metadata,
              status: "on_hold",
              next_billing_date: at(45).toISOString(),
            }),
            { when: at(20), eventAt: at(20) },
          );
          let row = await sub("p9");
          assert.equal(row.status, "on_hold");
          // On hold with a date ahead: the paid time is what was paid, not Dodo's next attempt.
          same(row.paid_through, N1);
          const cancel = await buy("p10", "startup");
          await send(
            "subscription.cancelled",
            subscription("p10", "startup", {
              metadata: cancel.metadata,
              status: "cancelled",
              cancel_at_next_billing_date: true,
              cancelled_at: at(5).toISOString(),
              next_billing_date: at(45).toISOString(),
            }),
            { when: at(5), eventAt: at(5) },
          );
          row = await sub("p10");
          assert.equal(row.status, "cancelled");
          same(row.paid_through, N1);
          // The paid month is kept to its end.
          assert.equal(row.granted, true);
          assert.equal(await held("p10"), "startup");
        },
      );

      await t.test(
        "review: optional fields may be empty; an event that keeps failing is held",
        async () => {
          await member("e1");
          const orderId = await order("e1", "startup");
          const empty = await send(
            "payment.succeeded",
            payment("e1", 1, "startup", {
              metadata: meta(orderId, "startup"),
              checkout_session_id: "cks_e1",
              charge_type: "",
              error_code: "",
              settlement_currency: "",
              card_network: "",
              card_last_four: "",
            }),
          );
          assert.equal(empty.row.status, "processed");
          assert.equal(await held("e1"), "startup");
          // A required field stays strict.
          await member("e2");
          const strict = await send(
            "payment.succeeded",
            payment("e2", 1, "startup", {
              metadata: meta(await order("e2", "startup"), "startup"),
              payment_id: "",
            }),
            { pending: true },
          );
          assert.equal(strict.row.status, "pending");

          // Processing that throws every time: held after the twelfth attempt, with its own outcome.
          await member("e5");
          const failing = await send(
            "payment.succeeded",
            payment("e5", 1, "startup", {
              metadata: meta(await order("e5", "startup"), "startup"),
              currency: "eur",
            }),
            { pending: true },
          );
          assert.deepEqual([failing.row.status, failing.row.attempts], ["pending", 1]);
          for (let attempt = 2; attempt <= 12; attempt++)
            await assert.rejects(processInboxEvent(pool, config, failing.row.id, t0, dodo));
          const row = await inbox(failing.id);
          assert.deepEqual(
            [row.status, row.outcome, row.attempts],
            ["held", "processing_error", 12],
          );
          // Held is final: nothing more is tried.
          await processInboxEvent(pool, config, failing.row.id, t0, dodo);
          assert.equal((await inbox(failing.id)).attempts, 12);
        },
      );

      await t.test("review: no more than five orders in ten minutes", async () => {
        await member("lim");
        for (let n = 0; n < 6; n++) {
          const made = await placeOrder(
            shopDeps,
            "lim",
            input(n % 2 ? "business" : "startup"),
            "bs",
            undefined,
            t0,
          );
          assert.equal(made.status, 201, `order ${n + 1}`);
        }
        await assert.rejects(
          placeOrder(shopDeps, "lim", input("startup"), "bs", undefined, t0),
          refused(429, "TOO_MANY_ORDERS"),
        );
        assert.equal(
          (await one("SELECT count(*)::integer AS n FROM billing_order WHERE user_id='lim'")).n,
          6,
        );
        // Ten minutes later the member may order again.
        await q(
          "UPDATE billing_order SET created_at=created_at - interval '11 minutes' WHERE user_id='lim'",
        );
        assert.equal(
          (await placeOrder(shopDeps, "lim", input("startup"), "bs", undefined, new Date())).status,
          201,
        );
      });

      await t.test(
        "review: erasure by mode, and by what an event names when it names no account",
        async () => {
          const erase = async (id, billing) => {
            const client = await pool.connect();
            try {
              await client.query("BEGIN");
              await eraseAccountRows(
                client,
                { id, email: `${id}@fixture.invalid` },
                randomUUID(),
                "owner",
                billing,
              );
              await client.query("COMMIT");
            } catch (error) {
              await client.query("ROLLBACK");
              throw error;
            } finally {
              client.release();
            }
          };
          const live = {
            ...config,
            mode: "live",
            baseUrl: "https://live.dodopayments.com",
            apiKey: "dodo_live_fixture",
          };
          await buy("x8", "startup");
          const orphan = (id, text) =>
            q(
              `INSERT INTO billing_webhook_inbox(mode,event_id,event_type,event_at,body,body_sha256,status,outcome)
             VALUES('test',$1,'payment.processing',now(),$2,$3,'ignored','ignored')`,
              [
                id,
                JSON.stringify({
                  type: "payment.processing",
                  data: { customer: { customer_id: text, email: `${text}@fixture.invalid` } },
                }),
                "a".repeat(64),
              ],
            );
          await orphan("msg_x8_orphan", "cus_x8");
          await orphan("msg_other_orphan", "cus_somebody_else");
          // A running subscription of the current mode stops the erasure; one of the other mode does not.
          await assert.rejects(
            erase("x8", config),
            (error) => error.status === 409 && error.code === "SUBSCRIPTION_ACTIVE",
          );
          await erase("x8", live);
          assert.notEqual(
            (await one("SELECT erased_at FROM auth_user WHERE id='x8'")).erased_at,
            null,
          );
          // The event that named only the Dodo customer is emptied too; another person's is not.
          assert.equal((await inbox("msg_x8_orphan")).body, "{}");
          assert.notEqual((await inbox("msg_other_orphan")).body, "{}");
          assert.equal(
            (await one("SELECT count(*)::integer AS n FROM billing_customer WHERE user_id='x8'")).n,
            0,
          );
          // A later payment of the erased account does not bring the customer row back.
          await send(
            "payment.succeeded",
            payment("x8", 2, "startup", { metadata: {}, created_at: N1.toISOString() }),
            { when: N1 },
          );
          assert.equal(
            (await one("SELECT count(*)::integer AS n FROM billing_customer WHERE user_id='x8'")).n,
            0,
          );
          // With billing off (after it was on) the person's billing data goes all the same.
          await member("x9");
          await orphan("msg_x9_named", "cus_x9");
          await q("UPDATE billing_webhook_inbox SET user_id='x9' WHERE event_id='msg_x9_named'");
          await q(
            "INSERT INTO billing_customer(user_id,mode,dodo_customer_id) VALUES('x9','test','cus_x9')",
          );
          await orphan("msg_x9_orphan", "cus_x9");
          await erase("x9", null);
          assert.equal((await inbox("msg_x9_named")).body, "{}");
          assert.equal((await inbox("msg_x9_orphan")).body, "{}");
          assert.equal(
            (await one("SELECT count(*)::integer AS n FROM billing_customer WHERE user_id='x9'")).n,
            0,
          );
        },
      );

      await t.test(
        "review: a test configuration never judges live subscriptions; old held bodies are emptied",
        async () => {
          // A paying member in live mode, whose paid time has passed, seen by a test-mode sweep.
          await member("l1");
          const liveOrder = randomUUID();
          const liveSub = randomUUID();
          await q(
            `INSERT INTO billing_order(id,user_id,request_id,mode,package,product_id,amount_minor,currency,theme,status,dodo_session_id,checkout_url)
           VALUES($1,'l1',$2,'live','startup',$3,4090,'EUR','dark','paid','cks_l1','https://checkout.dodopayments.com/session/cks_l1')`,
            [liveOrder, randomUUID(), products.startup],
          );
          await q(
            `INSERT INTO billing_subscription(id,user_id,mode,dodo_subscription_id,order_id,package,product_id,status,granted,paid_through,last_event_at)
           VALUES($1,'l1','live','sub_l1',$2,'startup',$3,'cancelled',true,$4,$4)`,
            [liveSub, liveOrder, products.startup, at(-5)],
          );
          await q("INSERT INTO account_package(user_id,package,version) VALUES('l1','startup',1)");
          await q(
            `INSERT INTO account_package_decision(user_id,result_version,previous_package,package,actor_user_id,reason,billing_subscription_id)
           VALUES('l1',1,'basic','startup',NULL,'Dodo: plaćena članarina Startup.',$1)`,
            [liveSub],
          );
          // Held events: one resolved long ago, one unresolved for half a year, one recent.
          const heldRows = (
            await q(
              "SELECT event_id FROM billing_webhook_inbox WHERE status='held' AND body<>'{}' ORDER BY id LIMIT 3",
            )
          ).rows.map((r) => r.event_id);
          assert.equal(heldRows.length, 3);
          await q(
            "UPDATE billing_webhook_inbox SET resolved_at=now() - interval '91 days', resolved_by='owner', resolution_note='x' WHERE event_id=$1",
            [heldRows[0]],
          );
          await q(
            "UPDATE billing_webhook_inbox SET resolved_at=NULL, resolved_by=NULL, resolution_note=NULL, received_at=now() - interval '181 days' WHERE event_id=$1",
            [heldRows[1]],
          );
          await q(
            "UPDATE billing_webhook_inbox SET resolved_at=NULL, resolved_by=NULL, resolution_note=NULL, received_at=now() WHERE event_id=$1",
            [heldRows[2]],
          );

          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            await settleSubscription(client, config, liveSub, new Date());
            await client.query("COMMIT");
          } finally {
            client.release();
          }
          assert.equal(
            (await one("SELECT granted FROM billing_subscription WHERE id=$1", [liveSub])).granted,
            true,
          );
          assert.equal(await billingSweep(pool, config, dodo, new Date()), true);
          // The test-mode sweep left the live subscription and its package alone.
          assert.equal(
            (await one("SELECT granted, status FROM billing_subscription WHERE id=$1", [liveSub]))
              .granted,
            true,
          );
          assert.equal(await held("l1"), "startup");
          assert.equal((await decisions("l1")).length, 1);
          assert.equal((await inbox(heldRows[0])).body, "{}");
          assert.equal((await inbox(heldRows[1])).body, "{}");
          assert.notEqual((await inbox(heldRows[2])).body, "{}");
          // Under the live configuration the same subscription is judged, and it has ended.
          assert.equal(
            await billingSweep(pool, { ...config, mode: "live" }, dodo, new Date()),
            true,
          );
          assert.equal(
            (await one("SELECT granted FROM billing_subscription WHERE id=$1", [liveSub])).granted,
            false,
          );
          assert.equal(await held("l1"), "basic");
          // And what is left of test mode is marked ended, so it blocks nothing.
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM billing_subscription WHERE mode='test' AND status IN ('pending','active','past_due','on_hold','paused')",
              )
            ).n,
            0,
          );
        },
      );

      await t.test(
        "probe: a paid order is granted from its payment even when the subscription cannot be read",
        async () => {
          await member("v1");
          const made = await placeOrder(shopDeps, "v1", input("startup"), "bs", undefined, t0);
          const session = (await stored(made.body.orderId)).dodo_session_id;
          dodoCheckouts.set(session, {
            id: session,
            payment_id: "pay_v1_1",
            payment_status: "succeeded",
          });
          // Dodo's own Mastercard test card: the last four and no brand.
          dodoPayments.set(
            "pay_v1_1",
            payment("v1", 1, "startup", {
              metadata: meta(made.body.orderId, "startup"),
              checkout_session_id: session,
              charge_type: "new",
              card_network: null,
              card_last_four: "4444",
            }),
          );
          // Nothing is set for sub_v1: the faked Dodo refuses the read, as a key without the scope does.
          const error = console.error;
          const said = [];
          console.error = (...values) => said.push(values);
          let state;
          try {
            state = await verifyOrder({ pool, config, dodo }, made.body.orderId, "v1", t0);
          } finally {
            console.error = error;
          }
          assert.equal(state.state, "paid");
          assert.deepEqual(said, [
            ["A subscription could not be read from Dodo after its payment."],
          ]);
          assert.equal(await held("v1"), "startup");
          let row = await sub("v1");
          assert.deepEqual([row.status, row.granted], ["pending", true]);
          // The last four stand alone when Dodo names no brand.
          assert.deepEqual([row.card_network, row.card_last4], [null, "4444"]);
          assert.deepEqual((await readMembershipStanding(pool, "v1", config, t0)).card, {
            network: null,
            last4: "4444",
          });
          // The sweep reads the subscription again once Dodo answers.
          dodoSubscriptions.set(
            "sub_v1",
            subscription("v1", "startup", { metadata: meta(made.body.orderId, "startup") }),
          );
          assert.equal(await billingSweep(pool, config, dodo, new Date(Date.now() + 120000)), true);
          row = await sub("v1");
          assert.equal(row.status, "active");
          same(row.paid_through, N1);
        },
      );

      await t.test(
        "probe: two order requests at once: the second waits, it does not abandon the first",
        async () => {
          await member("w1");
          const first = randomUUID();
          await q(
            `INSERT INTO billing_order(id,user_id,request_id,mode,package,product_id,amount_minor,currency,theme,status)
           VALUES($1,'w1',$2,'test','startup',$3,4090,'EUR','dark','created')`,
            [first, randomUUID(), products.startup],
          );
          const sent = shop.checkouts.length;
          await assert.rejects(
            placeOrder(shopDeps, "w1", input("startup"), "bs", undefined, new Date()),
            refused(409, "ORDER_IN_PROGRESS"),
          );
          assert.equal((await stored(first)).status, "created");
          assert.equal(shop.checkouts.length, sent);
          // The first request opens its order; the one that waited now gets that same order.
          await q(
            "UPDATE billing_order SET status='open', dodo_session_id='cks_w1', checkout_url='https://test.checkout.dodopayments.com/session/cks_w1' WHERE id=$1",
            [first],
          );
          const taken = await placeOrder(
            shopDeps,
            "w1",
            input("startup"),
            "bs",
            undefined,
            new Date(),
          );
          assert.deepEqual([taken.status, taken.body.orderId], [200, first]);
          // An order left `created` for more than two minutes is nobody's any more.
          await member("w2");
          const stale = randomUUID();
          await q(
            `INSERT INTO billing_order(id,user_id,request_id,mode,package,product_id,amount_minor,currency,theme,status,created_at)
           VALUES($1,'w2',$2,'test','startup',$3,4090,'EUR','dark','created',now() - interval '3 minutes')`,
            [stale, randomUUID(), products.startup],
          );
          assert.equal(
            (await placeOrder(shopDeps, "w2", input("startup"), "bs", undefined, new Date()))
              .status,
            201,
          );
          assert.equal((await stored(stale)).status, "abandoned");
        },
      );

      await t.test("probe: a renewal whose webhook was lost is found by the sweep", async () => {
        const { metadata } = await buy("rn1", "startup");
        assert.equal((await periods("rn1")).length, 1);
        // Dodo renewed and charged; no event ever reached us.
        dodoSubscriptions.set(
          "sub_rn1",
          subscription("rn1", "startup", {
            metadata,
            next_billing_date: N2.toISOString(),
            previous_billing_date: N1.toISOString(),
          }),
        );
        dodoPaymentLists.set("sub_rn1", ["pay_rn1_2", "pay_rn1_1"]);
        dodoPayments.set(
          "pay_rn1_2",
          payment("rn1", 2, "startup", {
            metadata,
            charge_type: "renewal",
            checkout_session_id: null,
            created_at: N1.toISOString(),
          }),
        );
        // Twenty minutes past the paid time nothing is asked yet; an hour past, it is.
        assert.equal(await billingSweep(pool, config, dodo, at(31, 1200)), true);
        assert.equal(
          (
            await one(
              "SELECT count(*)::integer AS n FROM billing_payment WHERE dodo_payment_id='pay_rn1_2'",
            )
          ).n,
          0,
        );
        assert.equal(await billingSweep(pool, config, dodo, at(31, 3600)), true);
        assert.deepEqual(
          await one(
            "SELECT status, package, gross_minor, charge_type, order_id FROM billing_payment WHERE dodo_payment_id='pay_rn1_2'",
          ),
          {
            status: "succeeded",
            package: "startup",
            gross_minor: 4090,
            charge_type: "renewal",
            order_id: null,
          },
        );
        const rows = await periods("rn1");
        assert.equal(rows.length, 2);
        same(rows[1].starts_at, N1);
        const row = await sub("rn1");
        assert.equal(row.granted, true);
        assert.ok(row.paid_through.getTime() >= N2.getTime());
        assert.equal(await held("rn1"), "startup");
        // The invoice list has it, and a second sweep adds nothing.
        assert.equal((await listInvoices(pool, "rn1", config)).length, 2);
        assert.equal(await billingSweep(pool, config, dodo, at(31, 7200)), true);
        assert.equal(
          (await one("SELECT count(*)::integer AS n FROM billing_payment WHERE user_id='rn1'")).n,
          2,
        );
        assert.equal((await periods("rn1")).length, 2);
        assert.equal((await decisions("rn1")).length, 1);
      });

      // Ahi credits (migration 0084): Dodo as the credit checkout sees it, one-time products.
      const creditCheckouts = [];
      const creditShop = createDodoClient(config, async (url, init) => {
        const { pathname } = new URL(url);
        const [, kind, id] = pathname.split("/");
        if (init.method === "GET" && kind === "products") {
          const pack = Object.keys(creditProducts).find((key) => creditProducts[key] === id);
          assert.ok(pack, "only the credit products are read");
          return Response.json({
            product_id: id,
            is_recurring: false,
            price: {
              type: "one_time_price",
              currency: "EUR",
              price: creditPrices[pack],
              tax_inclusive: true,
            },
          });
        }
        assert.equal(`${init.method} ${pathname}`, "POST /checkouts");
        const body = JSON.parse(init.body);
        creditCheckouts.push(body);
        const session = `cks_credit_${creditCheckouts.length}`;
        return Response.json({
          session_id: session,
          checkout_url: `https://test.checkout.dodopayments.com/session/${session}`,
        });
      });
      const creditDeps = { pool, config, dodo: creditShop, origin: "https://ahibizz.example" };
      /** A member with an open order of a small pack, placed as the route places it. */
      const creditOrder = async (user) => {
        await member(user);
        const made = await placeCreditOrder(
          creditDeps,
          user,
          { requestId: randomUUID(), pack: "small", theme: "dark" },
          "bs",
          undefined,
          t0,
        );
        const { dodo_session_id: session } = await one(
          "SELECT dodo_session_id FROM credit_order WHERE id=$1",
          [made.body.orderId],
        );
        return { made, orderId: made.body.orderId, session };
      };
      const creditPayment = (user, n, orderId, session, change = {}) =>
        payment(user, n, "basic", {
          total_amount: creditPrices.small,
          settlement_amount: creditPrices.small,
          subscription_id: null,
          metadata: {
            ahibizz_credit_order_id: orderId,
            ahibizz_credit_pack: "small",
            ahibizz_mode: "test",
          },
          product_cart: [{ product_id: creditProducts.small, quantity: 1 }],
          checkout_session_id: session,
          charge_type: "new",
          ...change,
        });
      const creditRow = (id) =>
        one("SELECT status,hold_reason,dodo_payment_id FROM credit_order WHERE id=$1", [id]);
      const ledger = async (user) =>
        (
          await q(
            "SELECT kind,delta,order_id,entry_key FROM credit_ledger WHERE user_id=$1 ORDER BY id",
            [user],
          )
        ).rows;
      const balance = async (user, mode = config) => (await readCredits(pool, mode, user)).balance;

      await t.test(
        "credits: the migration made both tables and the append-only guard",
        async () => {
          assert.deepEqual(
            await one(
              `SELECT to_regclass('credit_order') IS NOT NULL AS orders,
                    to_regclass('credit_ledger') IS NOT NULL AS ledger,
                    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='credit_ledger_append_only') AS guard`,
            ),
            { orders: true, ledger: true, guard: true },
          );
        },
      );

      let kr1;
      await t.test(
        "credits: an order opens a one-time checkout; its payment gives the pack once",
        async () => {
          forgetProductCheck();
          kr1 = await creditOrder("kr1");
          assert.equal(kr1.made.status, 201);
          assert.equal(kr1.made.body.mode, "test");
          assert.equal(
            kr1.made.body.checkoutUrl,
            `https://test.checkout.dodopayments.com/session/${kr1.session}`,
          );
          assert.equal((await creditRow(kr1.orderId)).status, "open");
          const body = creditCheckouts.at(-1);
          assert.deepEqual(body.product_cart, [{ product_id: creditProducts.small, quantity: 1 }]);
          assert.deepEqual(body.metadata, {
            ahibizz_credit_order_id: kr1.orderId,
            ahibizz_credit_pack: "small",
            ahibizz_mode: "test",
          });
          assert.equal(body.subscription_data, undefined);
          assert.equal(
            body.return_url,
            `https://ahibizz.example/naplata/krediti/povratak?narudzba=${kr1.orderId}`,
          );

          const paid = await send(
            "payment.succeeded",
            creditPayment("kr1", 1, kr1.orderId, kr1.session),
          );
          kr1.first = paid;
          assert.equal(paid.row.status, "processed");
          assert.equal(paid.row.user_id, "kr1");
          assert.deepEqual(await creditRow(kr1.orderId), {
            status: "paid",
            hold_reason: null,
            dodo_payment_id: "pay_kr1_1",
          });
          assert.deepEqual(await ledger("kr1"), [
            {
              kind: "purchase",
              delta: 200,
              order_id: kr1.orderId,
              entry_key: `purchase:${kr1.orderId}`,
            },
          ]);
          assert.equal(await balance("kr1"), 200);
          // Credits are not a membership: no payment row, no package, no badge.
          assert.equal(
            (await one("SELECT count(*)::integer AS n FROM billing_payment WHERE user_id='kr1'")).n,
            0,
          );
          assert.equal(await held("kr1"), "basic");
          assert.equal(
            (await one("SELECT profile_verified FROM auth_user WHERE id='kr1'")).profile_verified,
            false,
          );
        },
      );

      await t.test(
        "credits: the same event again or under another id gives nothing more",
        async () => {
          const { id, raw } = kr1.first;
          assert.deepEqual(
            await receiveWebhook({ pool, config, dodo }, signed(id, raw, t0), raw, t0),
            { status: 200, body: { received: true, duplicate: true } },
          );
          const again = await send(
            "payment.succeeded",
            creditPayment("kr1", 1, kr1.orderId, kr1.session),
          );
          assert.equal(again.row.status, "processed");
          assert.equal((await ledger("kr1")).length, 1);
          assert.equal(await balance("kr1"), 200);
        },
      );

      await t.test("credits: a test-mode purchase is never a live balance", async () => {
        const live = {
          ...config,
          mode: "live",
          baseUrl: "https://live.dodopayments.com",
          apiKey: "dodo_live_fixture",
        };
        const state = await readCredits(pool, live, "kr1");
        assert.equal(state.balance, 0);
        assert.deepEqual(state.history, []);
        assert.equal(state.openOrder, null);
        assert.equal(await balance("kr1"), 200);
      });

      await t.test(
        "credits: verification after the webhook, and the webhook after verification, give once",
        async () => {
          const after = await verifyCreditOrder(
            { pool, config, dodo },
            kr1.orderId,
            "kr1",
            at(0, 60),
          );
          assert.equal(after.state, "paid");
          assert.equal((await ledger("kr1")).length, 1);

          // The return page reads the payment from Dodo before the event arrives.
          const kr2 = await creditOrder("kr2");
          dodoCheckouts.set(kr2.session, {
            id: kr2.session,
            payment_id: "pay_kr2_1",
            payment_status: "succeeded",
          });
          dodoPayments.set("pay_kr2_1", creditPayment("kr2", 1, kr2.orderId, kr2.session));
          const verified = await verifyCreditOrder(
            { pool, config, dodo },
            kr2.orderId,
            "kr2",
            at(0, 60),
          );
          assert.deepEqual([verified.state, verified.credits], ["paid", 200]);
          assert.equal((await creditRow(kr2.orderId)).dodo_payment_id, "pay_kr2_1");
          const late = await send(
            "payment.succeeded",
            creditPayment("kr2", 1, kr2.orderId, kr2.session),
          );
          assert.equal(late.row.status, "processed");
          assert.equal((await ledger("kr2")).length, 1);
          assert.equal(await balance("kr2"), 200);
        },
      );

      await t.test("credits: a payment that does not match is held and gives nothing", async () => {
        const cases = [
          ["kr3", { total_amount: 1022 }, "amount_mismatch"],
          ["kr4", { currency: "USD" }, "currency_mismatch"],
          [
            "kr5",
            { product_cart: [{ product_id: creditProducts.medium, quantity: 1 }] },
            "product_mismatch",
          ],
          ["kr6", { subscription_id: "sub_kr6" }, "product_mismatch"],
        ];
        for (const [user, change, reason] of cases) {
          const { orderId, session } = await creditOrder(user);
          const sent = await send(
            "payment.succeeded",
            creditPayment(user, 1, orderId, session, change),
          );
          assert.equal(sent.row.status, "held", user);
          assert.equal(sent.row.outcome, reason, user);
          assert.deepEqual(
            await creditRow(orderId),
            { status: "held", hold_reason: reason, dodo_payment_id: null },
            user,
          );
          assert.deepEqual(await ledger(user), [], user);
          assert.equal(await balance(user), 0, user);
        }
      });

      await t.test(
        "credits: a refund takes back its share, rounded up, never more than the pack",
        async () => {
          const refund = (n, amount) => ({
            refund_id: `ref_kr1_${n}`,
            payment_id: "pay_kr1_1",
            business_id: "bus_fixture",
            amount,
            currency: "EUR",
            is_partial: true,
            status: "succeeded",
            reason: null,
            created_at: at(1).toISOString(),
          });
          // Half of 10,23 € is 5,11 €: ceil(200 * 511 / 1023) = 100 credits.
          const partial = await send("refund.succeeded", refund(1, 511), { when: at(1) });
          assert.equal(partial.row.status, "processed");
          assert.equal(partial.row.user_id, "kr1");
          assert.equal(await balance("kr1"), 100);
          assert.equal((await creditRow(kr1.orderId)).status, "paid");
          assert.equal((await listCreditPurchases(pool, "kr1", config)).length, 1);
          await send("refund.succeeded", refund(1, 511), { when: at(1) });
          assert.equal(await balance("kr1"), 100);
          // The rest would round to 101; only the 100 still held are taken.
          await send("refund.succeeded", refund(2, 512), { when: at(1) });
          assert.equal(await balance("kr1"), 0);
          assert.equal((await creditRow(kr1.orderId)).status, "refunded");
          await send("refund.succeeded", refund(2, 512), { when: at(1) });
          assert.equal(await balance("kr1"), 0);
          assert.deepEqual(
            (await ledger("kr1")).map(({ kind, delta, entry_key }) => [kind, delta, entry_key]),
            [
              ["purchase", 200, `purchase:${kr1.orderId}`],
              ["refund", -100, "refund:ref_kr1_1"],
              ["refund", -100, "refund:ref_kr1_2"],
            ],
          );
        },
      );

      await t.test(
        "credits: the packs that stay paid are listed for their member alone",
        async () => {
          const bought = await one(
            "SELECT order_id, created_at FROM credit_ledger WHERE user_id='kr2'",
          );
          assert.deepEqual(await listCreditPurchases(pool, "kr2", config), [
            {
              id: bought.order_id,
              paidAt: bought.created_at.toISOString(),
              credits: 200,
              kmPrice: 20,
            },
          ]);
          // Refunded in full, held, or bought in the other mode: no purchase that stands.
          for (const [user, mode] of [
            ["kr1", "test"],
            ["kr3", "test"],
            ["kr2", "live"],
          ])
            assert.deepEqual(
              await listCreditPurchases(pool, user, { mode }),
              [],
              `${user} ${mode}`,
            );
        },
      );

      await t.test(
        "credits: a membership payment goes as before and touches no credits",
        async () => {
          await buy("kr7", "startup");
          assert.equal(await held("kr7"), "startup");
          assert.equal((await sub("kr7")).granted, true);
          assert.equal(
            (
              await one(
                "SELECT status,package FROM billing_payment WHERE dodo_payment_id='pay_kr7_1'",
              )
            ).package,
            "startup",
          );
          assert.equal(
            (await one("SELECT count(*)::integer AS n FROM credit_order WHERE user_id='kr7'")).n,
            0,
          );
          assert.deepEqual(await ledger("kr7"), []);
          assert.equal(await balance("kr7"), 0);
        },
      );

      await t.test("credits: the ledger refuses UPDATE and DELETE", async () => {
        await assert.rejects(
          q("UPDATE credit_ledger SET delta=1 WHERE user_id='kr1'"),
          /credit_ledger_is_append_only/,
        );
        await assert.rejects(
          q("DELETE FROM credit_ledger WHERE user_id='kr1'"),
          /credit_ledger_is_append_only/,
        );
        assert.equal((await ledger("kr1")).length, 3);
      });

      await t.test("credits: an account with credit orders and ledger rows is erased", async () => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await eraseAccountRows(
            client,
            { id: "kr1", email: "kr1@fixture.invalid" },
            randomUUID(),
            "owner",
            config,
          );
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          client.release();
        }
        assert.notEqual(
          (await one("SELECT erased_at FROM auth_user WHERE id='kr1'")).erased_at,
          null,
        );
        // The order and the ledger stay; Dodo's event bodies that named them are emptied.
        assert.equal(
          (await one("SELECT count(*)::integer AS n FROM credit_order WHERE user_id='kr1'")).n,
          1,
        );
        assert.equal((await ledger("kr1")).length, 3);
        assert.deepEqual(
          (await q("SELECT DISTINCT body FROM billing_webhook_inbox WHERE user_id='kr1'")).rows,
          [{ body: "{}" }],
        );
      });

      // "Sponzorisano" paid with Ahi credits (migration 0085), on real rows and real triggers.
      const spCategory = randomUUID();
      await q(
        "INSERT INTO directory_category(id,name,slug) VALUES($1,'Restorani','sp-restorani')",
        [spCategory],
      );
      const spBusiness = async (user, city) => {
        const id = randomUUID();
        await q(
          `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,country_code,status,published_at)
           VALUES($1,$2,$3,$4,$5,'BA','published',now())`,
          [id, user, `Djelatnost ${user}`, spCategory, city],
        );
        return id;
      };
      const inTransaction = async (body) => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await body(client);
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          client.release();
        }
      };
      const give = (user, credits) =>
        q(
          "INSERT INTO credit_ledger(user_id,mode,kind,delta,entry_key) VALUES($1,'test','admin',$2,$3)",
          [user, credits, `admin:${randomUUID()}`],
        );
      const place = (user, businessId, kind, extra = {}) =>
        inTransaction((client) =>
          switchOnPlace(
            client,
            "test",
            user,
            {
              requestId: randomUUID(),
              businessId,
              kind,
              days: 7,
              reach: kind === "banner" || kind === "category" ? "city" : null,
              city: null,
              image: null,
              ...extra,
            },
            kind === "banner" ? { bytes: Buffer.from("webp"), width: 1600, height: 1200 } : null,
            new Date(),
          ),
        );

      await t.test(
        "sponzorisano: the migration relaxed only what credit-paid rows need",
        async () => {
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM pg_trigger WHERE tgname IN ('promotion_credit_return','promotion_capacity')",
              )
            ).n,
            2,
          );
          await member("sp0");
          const b = await spBusiness("sp0", "Tuzla");
          const scope = (
            await one(
              "INSERT INTO promotion_scope(kind,scope_key) VALUES('home','*') ON CONFLICT (kind,scope_key) DO UPDATE SET kind=EXCLUDED.kind RETURNING id",
            )
          ).id;
          // An order without credits still needs its bank details, as in 0054.
          await assert.rejects(
            q(
              `INSERT INTO promotion_order(id,business_id,owner_id,kind,scope_id,scope_key,duration_days,starts_at,ends_at,
               amount_bam_minor,amount_eur_minor,payment_reference)
             VALUES($1,$2,'sp0','home',$3,'*',7,now(),now()+interval '7 days',2500,1278,$4)`,
              [randomUUID(), b, scope, `AHI-${randomBytes(16).toString("hex")}`],
            ),
            /promotion_order_bank_details/,
          );
        },
      );

      await t.test("sponzorisano: the order and its spend are written together, once", async () => {
        await member("sp1");
        const b = await spBusiness("sp1", "Sarajevo");
        await give("sp1", 1000);
        const requestId = randomUUID();
        const input = {
          requestId,
          businessId: b,
          kind: "nearby",
          days: 7,
          city: null,
          image: null,
        };
        const first = await inTransaction((client) =>
          switchOnPlace(client, "test", "sp1", input, null, new Date()),
        );
        const again = await inTransaction((client) =>
          switchOnPlace(client, "test", "sp1", input, null, new Date()),
        );
        assert.equal(again.orderId, first.orderId);
        assert.equal(await balance("sp1"), 850);
        assert.deepEqual(
          await one(
            "SELECT status,scope_key,paid_credits,credit_mode,bank_details FROM promotion_order WHERE id=$1",
            [first.orderId],
          ),
          {
            status: "active",
            scope_key: "sarajevo",
            paid_credits: 150,
            credit_mode: "test",
            bank_details: null,
          },
        );
        assert.deepEqual(
          (
            await q("SELECT kind,delta,entry_key FROM credit_ledger WHERE promotion_order_id=$1", [
              first.orderId,
            ])
          ).rows,
          [{ kind: "spend", delta: -150, entry_key: `spend:promotion:${first.orderId}` }],
        );
        // Not enough credits: nothing is written.
        await assert.rejects(
          place("sp1", b, "banner", { city: "Sarajevo", days: 30 }),
          /Account action/,
        );
        assert.equal(await balance("sp1"), 850);
      });

      await t.test("sponzorisano: a rejected banner returns its credits once", async () => {
        await member("sp2");
        const b = await spBusiness("sp2", "Sarajevo");
        await give("sp2", 400);
        const done = await place("sp2", b, "banner", { city: "sarajevo" });
        assert.equal(done.status, "pending");
        assert.equal(await balance("sp2"), 0);
        await inTransaction((client) =>
          decideBanner(client, "owner", done.orderId, false, new Date()),
        );
        assert.equal(await balance("sp2"), 400);
        // Closed is closed, and the reversal's key cannot be used again.
        await assert.rejects(
          q("UPDATE promotion_order SET status='pending' WHERE id=$1", [done.orderId]),
          /promotion_closed/,
        );
        await assert.rejects(
          q(
            `INSERT INTO credit_ledger(user_id,mode,kind,delta,entry_key,promotion_order_id)
             VALUES('sp2','test','spend_reversal',400,$1,$2)`,
            [`reversal:promotion:${done.orderId}`, done.orderId],
          ),
          /duplicate key/,
        );
        assert.equal(await balance("sp2"), 400);
        assert.equal(
          (
            await one(
              "SELECT count(*)::integer AS n FROM promotion_banner_image WHERE order_id=$1",
              [done.orderId],
            )
          ).n,
          0,
        );
      });

      await t.test(
        "sponzorisano: an approved banner starts on approval and holds its city",
        async () => {
          await member("sp3");
          await member("sp4");
          const b3 = await spBusiness("sp3", "Mostar");
          const b4 = await spBusiness("sp4", "Mostar");
          await give("sp3", 400);
          await give("sp4", 400);
          const done = await place("sp3", b3, "banner", { city: "Mostar" });
          const approvedAt = new Date(Date.now() + 1000);
          await inTransaction((client) =>
            decideBanner(client, "owner", done.orderId, true, approvedAt),
          );
          const row = await one(
            "SELECT status,starts_at,ends_at,scope_key FROM promotion_order WHERE id=$1",
            [done.orderId],
          );
          assert.equal(row.status, "active");
          assert.equal(row.scope_key, "mostar");
          assert.equal(row.starts_at.getTime(), approvedAt.getTime());
          assert.equal(row.ends_at.getTime() - row.starts_at.getTime(), 7 * 86400000);
          // Up to five banners in one city (0124): four more owners get theirs, waiting or not.
          await new Promise((done) => setTimeout(done, Math.max(0, approvedAt - Date.now() + 20)));
          const others = ["sp4", "spb5", "spb6", "spb7"];
          for (const user of others.slice(1)) {
            await member(user);
            await give(user, 400);
          }
          for (const user of others)
            assert.equal(
              (
                await place(
                  user,
                  user === "sp4" ? b4 : await spBusiness(user, "Mostar"),
                  "banner",
                  {
                    city: "Mostar",
                  },
                )
              ).status,
              "pending",
            );
          // The sixth is told it is taken until the first frees, and keeps the credits.
          const { until } = await one(
            "SELECT min(ends_at) AS until FROM promotion_order WHERE kind='banner' AND scope_key='mostar' AND status IN ('pending','active')",
          );
          await member("spb8");
          await give("spb8", 400);
          const b8 = await spBusiness("spb8", "Mostar");
          await assert.rejects(
            place("spb8", b8, "banner", { city: "Mostar" }),
            (error) => error.code === "PLACE_TAKEN" && error.detail.until === until.toISOString(),
          );
          // The database holds the same line when the code's own count does not see the five
          // (a period that starts before them): the guard of 0124 refuses the sixth.
          await assert.rejects(
            inTransaction((client) =>
              switchOnPlace(
                client,
                "test",
                "spb8",
                {
                  requestId: randomUUID(),
                  businessId: b8,
                  kind: "banner",
                  days: 7,
                  reach: "city",
                  city: "Mostar",
                  image: null,
                },
                { bytes: Buffer.from("webp"), width: 1600, height: 1200 },
                new Date(Date.now() - 3600000),
              ),
            ),
            (error) => error.code === "PLACE_TAKEN",
          );
          assert.equal(await balance("spb8"), 400);
          // The owner's screen says which cities are full, and until when.
          const state = await readSponsoredState(pool, "test", "spb8", b8, new Date());
          assert.deepEqual(state.fullCities, [{ name: "Mostar", until: until.toISOString() }]);
          assert.ok(state.cities.includes("Mostar"));
          assert.equal(state.places.find((entry) => entry.kind === "banner").takenUntil, undefined);
        },
      );

      await t.test(
        "sponzorisano: a city, a country or the world, each seen where it was bought for",
        async () => {
          const country = async (id, code) =>
            q("UPDATE directory_business SET country_code=$2 WHERE id=$1", [id, code]);
          // Places bought with test credits are shown only by a server in test mode.
          process.env.AHIBIZZ_BILLING = "test";
          const users = ["rc1", "rc2", "rc3", "rc4"];
          for (const user of users) {
            await member(user);
            await give(user, 5000);
          }
          const [town, land, world, abroad] = [
            await spBusiness("rc1", "Travnik"),
            await spBusiness("rc2", "Bihać"),
            await spBusiness("rc3", "Travnik"),
            await spBusiness("rc4", "Beč"),
          ];
          await country(abroad, "AT");
          await place("rc1", town, "category");
          await place("rc2", land, "category", { reach: "country" });
          await place("rc3", world, "category", { reach: "world" });
          await place("rc4", abroad, "category", { reach: "country" });
          const directory = createPublicDirectoryService({ database: pool });
          const mine = [town, land, world, abroad];
          const paid = async (input, viewer) =>
            (
              await directory.listPublic(
                { categoryId: spCategory, pageSize: 50, ...input },
                false,
                viewer,
              )
            ).items
              .filter((item) => item.sponsored && mine.includes(item.id))
              .map((item) => item.id)
              .sort();
          // Everywhere: the world's and the home country's; in Travnik also the city's own.
          assert.deepEqual(await paid({}), [land, world].sort());
          assert.deepEqual(await paid({ city: "Travnik" }), [town, world].sort());
          await q(
            "INSERT INTO personal_profile(user_id,city,country_code,version) VALUES('rc4','Beč','AT',1) ON CONFLICT (user_id) DO UPDATE SET city='Beč', country_code='AT'",
          );
          assert.deepEqual(await paid({}, "rc4"), [abroad, world].sort());
          // The app reads the whole list once and is told what each business holds.
          const all = (await directory.listPublic({ pageSize: 50, city: "Travnik" })).items;
          assert.deepEqual(all.find((item) => item.id === town).placed, { category: "city" });
          assert.deepEqual(all.find((item) => item.id === world).placed, { category: "world" });

          // Banners: a Travnik one, a country one and a world one, by where the viewer looks.
          const show = async (user, id, extra) => {
            const { orderId } = await place(user, id, "banner", extra);
            await inTransaction((client) =>
              decideBanner(client, "owner", orderId, true, new Date()),
            );
          };
          await show("rc1", town, { city: "Travnik" });
          await show("rc2", land, { reach: "country" });
          await show("rc3", world, { reach: "world" });
          const seen = async (city, viewer = null) =>
            (await q(liveSponsoredBannerSql("place", false), [city, viewer])).rows
              .map((row) => row.businessId)
              .filter((id) => mine.includes(id))
              .sort();
          assert.deepEqual(await seen("Travnik"), [town, land, world].sort());
          assert.deepEqual(await seen(""), [land, world].sort());
          assert.deepEqual(await seen("", "rc4"), [world]);
          assert.deepEqual(await seen("Beč"), [world]);

          // Widening: the state shows the widest place, and the narrower keeps its days.
          await place("rc1", town, "category", { reach: "world" });
          const state = await readSponsoredState(pool, "test", "rc1", town, new Date());
          assert.equal(state.places.find((entry) => entry.kind === "category").reach, "world");
          assert.deepEqual(state.reachPrices.banner.world, { 7: 1200, 14: 2100, 30: 3600 });
          // Moved to another city: only the place bought for the old city ends.
          await q("UPDATE directory_business SET city='Vitez' WHERE id=$1", [town]);
          assert.deepEqual(
            (
              await q(
                "SELECT scope_key,status FROM promotion_order WHERE business_id=$1 AND kind='category' ORDER BY created_at",
                [town],
              )
            ).rows.map((row) => [row.scope_key.split("@")[1] ?? "", row.status]),
            [
              ["city:travnik", "cancelled"],
              ["", "active"],
            ],
          );
          // The database refuses a key of another city, whatever the code says.
          assert.equal(
            (
              await one(
                "SELECT promotion_category_scope_fits($1||'@city:mostar',$1::uuid,'Vitez','BA') AS fits",
                [spCategory],
              )
            ).fits,
            false,
          );
          delete process.env.AHIBIZZ_BILLING;
        },
      );

      await t.test(
        "sponzorisano in the app: credits read and spent without any purchase, the web's checks",
        async () => {
          // A session as better-auth keeps it; the stand-in only finds it by a test header.
          const sessions = new Map();
          const auth = {
            api: {
              getSession: async ({ headers }) =>
                sessions.get(headers.get("x-test-session")) ?? null,
            },
          };
          const signIn = async (user) => {
            const id = randomUUID();
            const token = randomUUID();
            await q(
              `INSERT INTO auth_session (id,"expiresAt",token,"userId") VALUES ($1, now() + interval '1 day', $2, $3)`,
              [id, token, user],
            );
            sessions.set(id, { session: { id, token, userId: user }, user: { id: user } });
            return { "x-test-session": id, "X-AhiBizz-Account-ID": user };
          };
          const origin = "https://ahibizz.test";
          const deps = () => ({ pool, auth, config: { mode: "test" }, origin });
          const reads = createCreditReads(deps);
          const spend = createSwitchOnHandler(deps);
          const get = async (read, path, headers) => {
            const response = await read(new Request(`${origin}${path}`, { headers }));
            return { status: response.status, body: await response.json() };
          };
          const post = async (headers, fields) => {
            const form = new FormData();
            for (const [key, value] of Object.entries(fields)) form.set(key, value);
            const body = new Request(`${origin}/api/credits/sponsored`, {
              method: "POST",
              body: form,
            });
            const bytes = await body.arrayBuffer();
            const response = await spend(
              new Request(`${origin}/api/credits/sponsored`, {
                method: "POST",
                body: bytes,
                headers: {
                  ...headers,
                  origin,
                  "content-type": body.headers.get("content-type"),
                  "content-length": String(bytes.byteLength),
                },
              }),
            );
            return { status: response.status, body: await response.json() };
          };

          await member("spa1");
          const b = await spBusiness("spa1", "Zenica");
          await give("spa1", 300);
          const headers = await signIn("spa1");

          // The balance and its history, without a pack, a price in money or an open order.
          const credits = await get(reads.credits, "/api/credits", headers);
          assert.equal(credits.status, 200);
          assert.deepEqual(Object.keys(credits.body).sort(), ["balance", "history"]);
          assert.equal(credits.body.balance, 300);
          assert.deepEqual(
            credits.body.history.map((entry) => [entry.kind, entry.delta]),
            [["admin", 300]],
          );

          // Prices in credits, the four places of the business, and no placements yet.
          const before = await get(
            reads.sponsored,
            `/api/credits/sponsored?business=${b}`,
            headers,
          );
          assert.equal(before.status, 200);
          assert.equal(before.body.business.id, b);
          assert.equal(before.body.prices.category[7], 100);
          assert.deepEqual(
            before.body.places.map((entry) => [entry.kind, entry.state]),
            [
              ["banner", "off"],
              ["nearby", "off"],
              ["category", "off"],
              ["home", "off"],
            ],
          );
          assert.deepEqual(before.body.placements, []);

          // Switching "Prvi u kategoriji" on takes the credits once, however often it is sent.
          const requestId = randomUUID();
          const fields = { requestId, businessId: b, kind: "category", days: "7" };
          const first = await post(headers, fields);
          assert.equal(first.status, 201);
          assert.deepEqual(first.body, {
            orderId: first.body.orderId,
            status: "active",
            balance: 200,
          });
          const again = await post(headers, fields);
          assert.equal(again.status, 201);
          assert.equal(again.body.orderId, first.body.orderId);
          assert.equal(await balance("spa1"), 200);
          // The same kind again while it stands: refused.
          assert.deepEqual(await post(headers, { ...fields, requestId: randomUUID() }), {
            status: 409,
            body: { code: "ALREADY_ON" },
          });
          // Too few credits: how many are missing, nothing written.
          assert.deepEqual(
            await post(headers, { ...fields, requestId: randomUUID(), kind: "home", days: "30" }),
            { status: 409, body: { code: "NOT_ENOUGH_CREDITS", missing: 600 } },
          );
          // Another owner's business, an unknown kind.
          await member("spa2");
          const foreign = await spBusiness("spa2", "Zenica");
          assert.deepEqual(
            await post(headers, { ...fields, requestId: randomUUID(), businessId: foreign }),
            { status: 404, body: { code: "BUSINESS_NOT_FOUND" } },
          );
          assert.deepEqual(
            await post(headers, { ...fields, requestId: randomUUID(), kind: "naslovna" }),
            { status: 400, body: { code: "INVALID_INPUT" } },
          );
          assert.equal(await balance("spa1"), 200);

          // The place now stands, and "Moje promocije" lists it with its city or category.
          const after = await get(reads.sponsored, "/api/credits/sponsored", headers);
          const category = after.body.places.find((entry) => entry.kind === "category");
          assert.equal(category.state, "active");
          assert.equal(category.scope, "Restorani");
          assert.deepEqual(
            after.body.placements.map((entry) => ({
              ...entry,
              startsAt: typeof entry.startsAt,
              endsAt: typeof entry.endsAt,
            })),
            [
              {
                id: first.body.orderId,
                businessId: b,
                businessTitle: "Djelatnost spa1",
                kind: "category",
                state: "active",
                startsAt: "string",
                endsAt: "string",
                days: 7,
                scope: "Restorani",
                reach: "city",
                credits: 100,
              },
            ],
          );
          // Its spend is in the history with the place and its days.
          const spent = await get(reads.credits, "/api/credits", headers);
          assert.deepEqual(spent.body.history[0], {
            kind: "spend",
            delta: -100,
            at: spent.body.history[0].at,
            place: "category",
            days: 7,
          });
          // Once its days are over it is "ended"; a business not the caller's is not found.
          const later = new Date(Date.now() + 8 * 86400000);
          assert.equal(
            (await readSponsoredPlacements(pool, "test", "spa1", later))[0].state,
            "ended",
          );
          assert.deepEqual(
            await get(reads.sponsored, `/api/credits/sponsored?business=${foreign}`, headers),
            { status: 404, body: { code: "BUSINESS_NOT_FOUND" } },
          );
          // Live credits and places are another account book: none of them here.
          assert.deepEqual(await readSponsoredPlacements(pool, "live", "spa1", new Date()), []);

          // The administration holds no credits: refused, as on the web.
          const operator = await signIn("owner");
          assert.deepEqual(await get(reads.credits, "/api/credits", operator), {
            status: 409,
            body: { code: "NOT_ELIGIBLE" },
          });
          // Another account's id with this session: refused before anything is read.
          assert.deepEqual(
            await get(reads.credits, "/api/credits", {
              ...headers,
              "X-AhiBizz-Account-ID": "spa2",
            }),
            { status: 401, body: { code: "ACCOUNT_IDENTITY_CHANGED" } },
          );
        },
      );

      await t.test(
        "sponzorisano: one mail when a place starts, ends soon and has ended",
        async () => {
          await member("spm1");
          const b = await spBusiness("spm1", "Tuzla");
          await give("spm1", 1000);
          const done = await place("spm1", b, "nearby");
          const day = 86400000;
          const now = Date.now();
          const kinds = async () =>
            (
              await q("SELECT kind FROM promotion_notice_mail WHERE order_id=$1 ORDER BY kind", [
                done.orderId,
              ])
            ).rows.map((row) => row.kind);
          await queueSponsoredNotices(pool, { mode: "test" }, new Date(now + 1000));
          assert.deepEqual(await kinds(), ["started"]);
          // Live places are never mailed about from test credits, and the reverse.
          await queueSponsoredNotices(pool, { mode: "live" }, new Date(now + 5 * day));
          assert.deepEqual(await kinds(), ["started"]);
          await queueSponsoredNotices(pool, { mode: "test" }, new Date(now + 5 * day));
          assert.deepEqual(await kinds(), ["ending", "started"]);
          await queueSponsoredNotices(pool, { mode: "test" }, new Date(now + 8 * day));
          await queueSponsoredNotices(pool, { mode: "test" }, new Date(now + 8 * day));
          assert.deepEqual(await kinds(), ["ended", "ending", "started"]);
          // Long after it ended nothing new is queued about it.
          await q("DELETE FROM promotion_notice_mail WHERE order_id=$1 AND kind='ended'", [
            done.orderId,
          ]);
          await queueSponsoredNotices(pool, { mode: "test" }, new Date(now + 30 * day));
          assert.deepEqual(await kinds(), ["ending", "started"]);
          await queueSponsoredNotices(pool, { mode: "test" }, new Date(now + 8 * day));

          await q("UPDATE promotion_notice_mail SET next_attempt_at=now() - interval '1 second'");
          const sent = [];
          const collect = async (message) => {
            sent.push(message);
          };
          assert.equal(
            await deliverNextSponsoredNotice(pool, "https://ahibizz.test", collect, true),
            "idle",
          );
          // Other tests' places (up to five banners per city since 0124) share the queue.
          for (let i = 0; i < 100; i++)
            if (
              (await deliverNextSponsoredNotice(pool, "https://ahibizz.test", collect, false)) ===
              "idle"
            )
              break;
          const ours = sent.filter((message) => message.to === "spm1@fixture.invalid");
          assert.deepEqual(ours.map((message) => message.kind).sort(), [
            "sponsored-ended",
            "sponsored-ending",
            "sponsored-started",
          ]);
          for (const message of ours) {
            assert.equal(message.business, "Djelatnost spm1");
            assert.equal(message.place, "Prvi u blizini");
            assert.equal(message.url, `https://ahibizz.test/naplata/sponzorisano?djelatnost=${b}`);
          }
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM promotion_notice_mail WHERE accepted_at IS NULL AND order_id=$1",
                [done.orderId],
              )
            ).n,
            0,
          );
        },
      );

      await t.test("objave za mreže: Startup one a month, Business four by week", async () => {
        const posts = async (user) =>
          (
            await q(
              "SELECT period, slot, business_id, body, status FROM social_post WHERE account_id=$1 ORDER BY period, slot",
              [user],
            )
          ).rows;
        const hold = async (user, pkg) =>
          q("INSERT INTO account_package(user_id,package,version) VALUES($1,$2,1)", [user, pkg]);
        for (const user of ["so1", "so2", "so3"]) await member(user);
        await hold("so1", "startup");
        await hold("so2", "business");
        const s1 = await spBusiness("so1", "Mostar");
        const [b1, b2] = [await spBusiness("so2", "Sarajevo"), await spBusiness("so2", "Sarajevo")];
        await spBusiness("so3", "Tuzla");
        // 10 January in Sarajevo: Startup has its one, Business its first two (1st and 8th).
        const jan10 = new Date("2031-01-10T10:00:00Z");
        await prepareDuePosts(pool, jan10, null);
        await prepareDuePosts(pool, jan10, null);
        const one = await posts("so1");
        assert.deepEqual(
          one.map((post) => [post.period, post.slot, post.business_id, post.status]),
          [["2031-01", 1, s1, "waiting"]],
        );
        assert.match(one[0].body, /^Djelatnost so1 · Mostar\n/);
        assert.match(one[0].body, /^#ahibizz .*#mostar$/m);
        assert.deepEqual(
          (await posts("so2")).map((post) => [post.slot, post.business_id]),
          [
            [1, b1],
            [2, b2],
          ],
        );
        // Basic gets none.
        assert.equal((await posts("so3")).length, 0);
        // Each prepared post tells its owner, once (migration 0088).
        const notices = await q(
          "SELECT subject_id, action, business_id, owner_side FROM account_activity WHERE recipient_id=$1 AND kind=$2",
          ["so1", "social_post"],
        );
        assert.equal(notices.rows.length, 1);
        assert.equal(notices.rows[0].business_id, s1);
        assert.equal(notices.rows[0].action, "waiting");
        assert.equal(notices.rows[0].owner_side, true);
        // The 22nd: Business has all four, its businesses in turn; one account alone is asked.
        await prepareDuePosts(pool, new Date("2031-01-22T10:00:00Z"), "so2");
        assert.deepEqual(
          (await posts("so2")).map((post) => post.business_id),
          [b1, b2, b1, b2],
        );
        assert.equal((await posts("so1")).length, 1);
        // A waiting post has no decision; a published one has its time.
        await assert.rejects(
          q("UPDATE social_post SET status=$1 WHERE account_id=$2", ["published", "so1"]),
          /check/i,
        );
      });

      await t.test("sponzorisano: the capacity trigger still holds three per city", async () => {
        const scopeId = async () =>
          (await one("SELECT id FROM promotion_scope WHERE kind='nearby' AND scope_key='zenica'"))
            ?.id;
        for (const user of ["sp5", "sp6", "sp7", "sp8"]) {
          await member(user);
          await give(user, 150);
        }
        for (const user of ["sp5", "sp6", "sp7"])
          await place(user, await spBusiness(user, "Zenica"), "nearby");
        const b8 = await spBusiness("sp8", "Zenica");
        // Past the code's own check, the database refuses a fourth.
        await assert.rejects(
          q(
            `INSERT INTO promotion_order(id,business_id,owner_id,kind,scope_id,scope_key,duration_days,starts_at,ends_at,
               amount_bam_minor,amount_eur_minor,payment_reference,status,confirmed_by,confirmed_at,paid_credits,credit_mode,request_id)
             VALUES($1,$2,'sp8','nearby',$3,'zenica',7,now(),now()+interval '7 days',1500,767,$4,'active','sp8',now(),150,'test',$5)`,
            [
              randomUUID(),
              b8,
              await scopeId(),
              `AHI-${randomBytes(16).toString("hex")}`,
              randomUUID(),
            ],
          ),
          /promotion_capacity_full/,
        );
        await assert.rejects(place("sp8", b8, "nearby"), (error) => error.code === "PLACE_TAKEN");
        assert.equal(await balance("sp8"), 150);
      });

      await t.test(
        "sponzorisano: erasing an owner removes the banner picture and keeps the rows",
        async () => {
          await member("sp9");
          const b = await spBusiness("sp9", "Bihać");
          await give("sp9", 400);
          const done = await place("sp9", b, "banner", { city: "Bihać" });
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            await eraseAccountRows(
              client,
              { id: "sp9", email: "sp9@fixture.invalid" },
              randomUUID(),
              "owner",
              config,
            );
            await client.query("COMMIT");
          } catch (error) {
            await client.query("ROLLBACK");
            throw error;
          } finally {
            client.release();
          }
          assert.equal(
            (
              await one(
                "SELECT count(*)::integer AS n FROM promotion_banner_image WHERE order_id=$1",
                [done.orderId],
              )
            ).n,
            0,
          );
          assert.equal(
            (
              await one("SELECT count(*)::integer AS n FROM promotion_order WHERE id=$1", [
                done.orderId,
              ])
            ).n,
            1,
          );
          assert.ok(
            (await q("SELECT 1 FROM credit_ledger WHERE promotion_order_id=$1", [done.orderId]))
              .rowCount >= 1,
          );
        },
      );
    } finally {
      await pool?.end();
      await administration.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
      await administration.end();
    }
  });
}
