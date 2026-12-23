import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { overPackage, readAdminMemberships } from "../../src/lib/admin-overview.ts";
import { readPaymentPage } from "../../src/lib/admin-payments.ts";
import { homeDayLine } from "../../src/lib/display-date.ts";
import { readMemberCard } from "../../src/server/admin/member-card.ts";
import { paymentsCsv, readPayments } from "../../src/server/admin/payments.ts";
import { readActivePlaces } from "../../src/server/admin/places.ts";
import { membershipsCsv, readAdminMembershipRows } from "../../src/server/admin-memberships.ts";
import { resolveHeldEvent } from "../../src/server/billing/admin.ts";
import { decideBanner, switchOnPlace } from "../../src/server/promotions/sponsored.ts";

const day = 86_400_000;
const received = (value) => JSON.parse(JSON.stringify(value));

/**
 * "Članarine", "Krediti i uplate" and "Plaćena mjesta" on the made-up rows of
 * admin-dashboard.test.mjs, with what billing writes in its test mode. m1 pays Startup, m4
 * Business until the end of its period, m5's free year ends in two days and m5 holds more than
 * Basic allows, m6's has ended, m7 got Startup by hand, and a payment of m2 waits for a look.
 * Everything written here is undone at the end.
 */
export async function numberCases(client, { b1, b4, b5 }) {
  const mode = process.env.AHIBIZZ_BILLING;
  const q = (sql, values = []) => client.query(sql, values);
  const order = async (user, item, amount, status = "abandoned") => {
    const id = randomUUID();
    await q(
      `INSERT INTO billing_order(id,user_id,request_id,mode,package,product_id,amount_minor,currency,theme,status,hold_reason,dodo_session_id)
       VALUES($1::uuid,$2,$3,'test',$4,'pdt_fixture',$5,'EUR','dark',$6,
              CASE WHEN $6='held' THEN 'amount_mismatch' END, 'cks_'||$1::uuid::text)`,
      [id, user, randomUUID(), item, amount, status],
    );
    return id;
  };
  const subscription = async (user, item, amount, { days, cancels = false }) =>
    q(
      `INSERT INTO billing_subscription(id,user_id,mode,dodo_subscription_id,order_id,package,product_id,status,granted,cancel_at_period_end,paid_through,last_event_at)
       VALUES($1,$2,'test','sub_'||$2,$3,$4,'pdt_fixture','active',true,$5,now()+make_interval(days=>$6),now())`,
      [randomUUID(), user, await order(user, item, amount, "paid"), item, cancels, days],
    );
  const payment = (user, id, item, gross, { refunded = 0, at = "now()", ...more } = {}) =>
    q(
      `INSERT INTO billing_payment(id,mode,dodo_payment_id,user_id,order_id,package,status,gross_minor,currency,refunded_minor,paid_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,'EUR',$9,CASE WHEN $7='succeeded' THEN ${at} END)`,
      [
        randomUUID(),
        more.mode ?? "test",
        id,
        user,
        more.order ?? null,
        item,
        item ? "succeeded" : "failed",
        gross,
        refunded,
      ],
    );
  const pack = async (user, name, credits, amount, status, payment = null) => {
    const id = randomUUID();
    await q(
      `INSERT INTO credit_order(id,user_id,request_id,mode,pack,credits,amount_minor,status,hold_reason,dodo_payment_id)
       VALUES($1,$2,$3,'test',$4,$5,$6,$7,CASE WHEN $7='held' THEN 'second_payment' END,$8)`,
      [id, user, randomUUID(), name, credits, amount, status, payment],
    );
    return id;
  };
  const credits = (user, kind, delta, key, order = null) =>
    q(
      "INSERT INTO credit_ledger(user_id,mode,kind,delta,order_id,entry_key) VALUES($1,'test',$2,$3,$4,$5)",
      [user, kind, delta, order, key],
    );
  const event = (user, type, outcome, data, note = null) =>
    q(
      `INSERT INTO billing_webhook_inbox(mode,event_id,event_type,event_at,body,body_sha256,user_id,status,outcome,resolved_at,resolved_by,resolution_note)
       VALUES('test',$1,$2,now(),$3,repeat('a',64),$4,'held',$5,CASE WHEN $6::text IS NOT NULL THEN now() END,
              CASE WHEN $6::text IS NOT NULL THEN 'owner' END,$6::text)`,
      [`evt_${randomUUID()}`, type, JSON.stringify({ data }), user, outcome, note],
    );

  await q("BEGIN");
  process.env.AHIBIZZ_BILLING = "test";
  try {
    // --- What billing would have written -------------------------------------------------
    await q(
      "INSERT INTO account_package(user_id,package,version) VALUES('m1','startup',1),('m4','business',1),('m7','startup',1)",
    );
    await q(
      `INSERT INTO account_package_decision(user_id,result_version,previous_package,package,actor_user_id,reason)
       VALUES('m7',1,'basic','startup','owner','Partner udruženja')`,
    );
    await subscription("m1", "startup", 4090, { days: 20 });
    await subscription("m4", "business", 6136, { days: 3, cancels: true });
    await q(
      `INSERT INTO account_free_period(user_id,package,started_at,free_until,source)
       VALUES('m5','basic',now()-interval '363 days',now()+interval '2 days','first-access'),
             ('m6','basic',now()-interval '366 days',now()-interval '1 day','first-access')`,
    );
    await q("INSERT INTO billing_free_term(user_id,lapses_at) VALUES('m6',now()-interval '1 day')");
    await q(
      `INSERT INTO directory_business(id,owner_user_id,title,category_id,description,city,status)
       SELECT gen_random_uuid(),'m5',title,category_id,description,city,'draft'
         FROM directory_business, generate_series(1,2) WHERE id=$1`,
      [b5],
    );
    await q(
      `INSERT INTO stay_unit(id,business_id,free_slot,name,type,beds,price_minor,enabled)
       SELECT gen_random_uuid(),$1,slot,'Soba','room',2,100,true FROM generate_series(1,4) slot`,
      [b5],
    );
    const lastMonth = "date_trunc('month', now()) - interval '2 days'";
    await payment("m1", "pay_m1", "startup", 4090);
    await payment("m4", "pay_m4_first", "business", 6136, { at: lastMonth });
    await payment("m4", "pay_m4", "business", 6136, { refunded: 6136 });
    await payment("m7", "pay_m7", "startup", 4090, { refunded: 2045 });
    await payment("m5", "pay_m5", null, 2556, { order: await order("m5", "basic", 2556) });
    // Neither a free month nor another mode is a payment here.
    await payment("m6", "pay_m6", "basic", 0);
    await payment("m6", "pay_live", "business", 6136, { mode: "live" });

    // --- Credits and paid places -----------------------------------------------------------
    const large = await pack("m4", "large", 1150, 5113, "paid", "pay_large");
    await credits("m4", "purchase", 1150, `purchase:${large}`, large);
    await credits("m4", "refund", -115, "refund:ref_2", large);
    const small = await pack("m4", "small", 200, 1023, "refunded", "pay_small");
    await credits("m4", "purchase", 200, `purchase:${small}`, small);
    await credits("m4", "refund", -200, "refund:ref_1", small);
    await credits("m1", "admin", 10, "admin:1");
    await pack("m5", "small", 200, 1023, "failed");
    const place = (user, businessId, input, picture = null, now = new Date()) =>
      switchOnPlace(
        client,
        "test",
        user,
        { requestId: randomUUID(), businessId, reach: null, city: null, image: null, ...input },
        picture,
        now,
        user === "m1",
      );
    const picture = { bytes: Buffer.from([1]), width: 1200, height: 675 };
    const banner = { kind: "banner", reach: "world" };
    await place("m4", b4, { kind: "home", days: 7 }, null, new Date(Date.now() - 5 * day));
    await place("m1", b1, { kind: "category", days: 14, reach: "city" });
    const refused = await place(
      "m4",
      b4,
      { kind: "banner", days: 7, reach: "city", city: "Zenica" },
      picture,
    );
    assert.equal(refused.status, "pending");
    await decideBanner(client, "owner", refused.orderId, false, new Date());
    await place("m1", b1, { ...banner, days: 30 }, picture);

    // --- Payments held for a look ----------------------------------------------------------
    const held = await order("m2", "startup", 4090, "held");
    await event("m2", "payment.succeeded", "amount_mismatch", {
      total_amount: 3000,
      currency: "EUR",
      payment_id: "pay_m2",
      metadata: { ahibizz_order_id: held },
    });
    const medium = await pack("m7", "medium", 550, 2556, "held");
    await event("m7", "payment.succeeded", "second_payment", {
      total_amount: 2556,
      currency: "EUR",
      payment_id: "pay_m7_credits",
      metadata: { ahibizz_credit_order_id: medium },
    });
    await event(null, "dispute.opened", "dispute", { payment_id: "pay_m1" });
    await event(
      "m3",
      "subscription.active",
      "second_subscription",
      {},
      "Dupla pretplata, ugašena.",
    );

    // --- "Članarine" -----------------------------------------------------------------------
    const members = async (view = {}, size) => {
      const data = await readAdminMembershipRows(
        client,
        { show: "svi", q: "", page: 1, ...view },
        size,
      );
      // What the server says is what the screen accepts.
      if (size === undefined) assert.deepEqual(readAdminMemberships(received(data)), data);
      return data;
    };
    const list = await members();
    assert.deepEqual(list.members, { basic: 4, startup: 2, business: 1 });
    // 80 of m1, half of m7's 80, nothing of m4's refunded one, and a pack of 100 less a tenth.
    assert.equal(list.paidMonth, 210);
    assert.deepEqual(list.counts, {
      svi: 8,
      placaju: 2,
      istice: 2,
      provjera: 2,
      iznad: 1,
      basic: 4,
      startup: 2,
      business: 1,
    });
    const who = (page) => page.rows.map((row) => row.userId);
    // What waits, then the higher membership, then the one that ends sooner.
    assert.deepEqual(who(list), ["m7", "m2", "m4", "m1", "m6", "m5", "m3", "owner"]);
    for (const [show, expected] of [
      ["placaju", ["m4", "m1"]],
      // m1's is renewed by Dodo by itself, so it does not run out.
      ["istice", ["m4", "m5"]],
      ["provjera", ["m7", "m2"]],
      ["iznad", ["m5"]],
      ["business", ["m4"]],
    ])
      assert.deepEqual(who(await members({ show })), expected, show);
    const of = (id) => list.rows.find((row) => row.userId === id);
    assert.deepEqual(
      ["m1", "m4", "m5", "m6", "m7", "m3", "owner"].map((id) => of(id).billing.standing),
      ["paid", "paid", "free", "lapsed", "manual", "free", "exempt"],
    );
    assert.equal(of("m4").billing.cancelAtPeriodEnd, true);
    assert.deepEqual([of("owner").package, of("owner").limit], [null, null]);
    assert.deepEqual(overPackage(of("m5")), [
      "3 djelatnosti od dozvoljenih 1",
      "3 jedinice iznad članarine",
    ]);
    assert.equal(of("m1").lastPayment.km, 80);
    // The refunded one does not stand; the one of the month before does.
    assert.equal(of("m4").lastPayment.km, 120);
    assert.ok(new Date(of("m4").lastPayment.at) < new Date(of("m1").lastPayment.at));
    assert.equal(of("m5").lastPayment, null);
    assert.equal(of("m7").lastChange.reason, "Partner udruženja");
    // The words find an owner or a business of theirs; the strip keeps counting everybody.
    const found = await members({ q: "djelatnost m5" });
    assert.deepEqual(who(found), ["m5"]);
    assert.deepEqual([found.counts.svi, found.counts.placaju, found.members.basic], [1, 0, 4]);
    assert.deepEqual(who(await members({ q: "M4@FIXTURE" })), ["m4"]);
    assert.deepEqual(who(await members({ page: 2 })), []);
    const table = membershipsCsv(await members({ show: "placaju" }, null));
    assert.equal(table.trim().split("\r\n").length, 3);
    assert.match(table, /"m4@fixture\.invalid";"Business";"Otkazano, važi do /);

    // --- "Krediti i uplate" ----------------------------------------------------------------
    const pay = async (view = {}) => {
      const page = await readPayments(client, {
        show: "sve",
        q: "",
        page: 1,
        member: null,
        ...view,
      });
      assert.deepEqual(readPaymentPage(received(page)), page);
      return page;
    };
    const all = await pay();
    assert.deepEqual(all.counts, { sve: 20, provjera: 3, clanarine: 8, krediti: 12, vraceno: 5 });
    assert.equal(all.rows.length, 20);
    assert.deepEqual(
      all.rows.slice(0, 4).map((row) => row.state === "held"),
      [true, true, true, false],
    );
    const month = homeDayLine(new Date(), "bs").split(" ").at(-1);
    const row = (page, member, what) =>
      page.rows.find((item) => (item.member?.id ?? null) === member && item.what === what);
    const said = (item) => [item.amount, item.state, item.detail, item.reason];
    const wrong = row(all, "m2", `Startup za ${month}`);
    assert.deepEqual(said(wrong), ["30,00 EUR", "held", null, "Iznos se ne slaže"]);
    assert.deepEqual([wrong.held.came, wrong.held.ordered], ["Uplata", "Startup, 80,00 KM"]);
    // The same amount as Basic, but the order it names is of credits.
    const twice = all.rows.find((item) => item.member?.id === "m7" && item.held);
    assert.deepEqual(
      [twice.what, ...said(twice)],
      ["550 Ahi kredita", "50,00 KM", "held", null, "Druga uplata za istu narudžbu kredita"],
    );
    // A dispute names only the payment, and nobody.
    const dispute = row(all, null, `Startup za ${month}`);
    assert.deepEqual(said(dispute), ["", "held", null, "Osporena uplata"]);
    assert.deepEqual(
      [dispute.held.came, dispute.held.ordered],
      ["Osporena uplata", "Startup, 80,00 KM"],
    );
    assert.deepEqual(said(row(all, "m3", "Izmjena pretplate")), [
      "",
      "resolved",
      null,
      "Dupla pretplata, ugašena.",
    ]);
    assert.deepEqual(said(row(all, "m1", `Startup za ${month}`)), ["80,00 KM", "paid", null, null]);
    assert.deepEqual(said(row(all, "m4", `Business za ${month}`)), [
      "120,00 KM",
      "refunded",
      null,
      null,
    ]);
    assert.deepEqual(
      said(all.rows.find((item) => item.member?.id === "m7" && item.state === "refunded")),
      ["80,00 KM", "refunded", "Vraćeno 40,00 KM", null],
    );
    // A card that was refused pays for no package; its order says which one it was for.
    assert.deepEqual(said(row(all, "m5", `Basic za ${month}`)), ["50,00 KM", "failed", null, null]);
    assert.deepEqual(said(row(all, "m5", "200 Ahi kredita")), ["20,00 KM", "failed", null, null]);
    assert.deepEqual(said(row(all, "m4", "Prvi u pretrazi, 7 dana")), [
      "−250 kredita",
      "paid",
      "Djelatnost m4",
      null,
    ]);
    const both = (what) =>
      all.rows
        .filter((item) => item.member?.id === "m4" && item.what === what)
        .map((item) => [item.amount, item.state, item.detail])
        .sort();
    assert.deepEqual(both("1.150 Ahi kredita"), [
      ["100,00 KM", "paid", null],
      ["−115 kredita", "refunded", "Povrat uplate"],
    ]);
    assert.deepEqual(both("Baner na početnoj, 7 dana"), [
      ["+400 kredita", "refunded", "Djelatnost m4"],
      ["−400 kredita", "paid", "Djelatnost m4"],
    ]);
    assert.deepEqual(said(row(all, "m1", "Ručna izmjena kredita")), [
      "+10 kredita",
      "manual",
      null,
      null,
    ]);
    assert.deepEqual((await pay({ page: 2 })).rows, []);

    const mine = await pay({ member: "m4" });
    assert.deepEqual(mine.member, { id: "m4", name: "Osoba m4" });
    assert.deepEqual(mine.counts, { sve: 9, provjera: 0, clanarine: 2, krediti: 7, vraceno: 4 });
    assert.equal((await pay({ q: "djelatnost m5" })).counts.sve, 2);
    assert.equal((await pay({ q: "nema takvog" })).counts.sve, 0);
    for (const show of ["provjera", "clanarine", "krediti", "vraceno"])
      assert.equal((await pay({ show })).rows.length, all.counts[show], show);
    const file = await paymentsCsv(client, { show: "krediti", q: "", page: 5, member: "m4" });
    assert.equal(file.trim().split("\r\n").length, 8);
    // Numbers stay numbers, a minus included.
    assert.match(
      file,
      /"Prvi u pretrazi, 7 dana";"Djelatnost m4";"−250 kredita";"";"-250";"";"Plaćeno"/,
    );
    // A tenth of the pack went back, so a tenth of its price did.
    assert.match(file, /"Povrat uplate";"−115 kredita";"";"-115";"10";"Vraćeno"/);

    // Resolved: it leaves what waits and keeps the note; twice is refused.
    const note = { inboxId: wrong.held.inboxId, note: "Uplaćeno pogrešno, vraćeno u Dodou." };
    await resolveHeldEvent(client, { mode: "test" }, "owner", note);
    await assert.rejects(
      resolveHeldEvent(client, { mode: "test" }, "owner", note),
      (error) => error.status === 404 && error.code === "NOT_FOUND",
    );
    const after = await pay();
    assert.equal(after.counts.provjera, 2);
    assert.deepEqual(said(row(after, "m2", `Startup za ${month}`)), [
      "30,00 EUR",
      "resolved",
      null,
      note.note,
    ]);
    assert.equal((await members()).counts.provjera, 1);

    // --- "Plaćena mjesta" ------------------------------------------------------------------
    const places = async () =>
      (await readActivePlaces(client)).map((item) => [
        item.name,
        item.category,
        item.business.title,
        item.owner.name,
        item.reach,
        item.soon,
      ]);
    assert.deepEqual(await places(), [
      ["Prvi u pretrazi", null, "Djelatnost m4", "Osoba m4", "Sve pretrage", true],
      ["Prvi u kategoriji", "Auto", "Djelatnost m1", "Osoba m1", "Zenica", false],
      ["Baner na početnoj", null, "Djelatnost m1", "Osoba m1", "Cijeli svijet", false],
    ]);

    // An erased account leaves both lists; its payments stay, without a name.
    await q(
      `UPDATE auth_user SET erased_at=now(), approval='suspended', "emailVerified"=false, name='Obrisan nalog',
              email='erased-'||$1::text||'@ahibizz.invalid' WHERE id='m7'`,
      [randomUUID()],
    );
    assert.equal((await members()).counts.svi, 7);
    const gone = (await pay({ show: "clanarine" })).rows.find((item) => item.detail);
    assert.deepEqual(gone.member, { id: null, name: "Obrisan nalog" });
    assert.equal((await pay({ member: "m7" })).member, null);

    // A refused renewal names only its subscription; the member's card says what it was for.
    await q(
      `INSERT INTO billing_payment(id,mode,dodo_payment_id,user_id,subscription_id,status,gross_minor,currency)
       SELECT $1,'test','pay_refused',user_id,id,'failed',4090,'EUR' FROM billing_subscription WHERE user_id='m1'`,
      [randomUUID()],
    );
    const { events } = await readMemberCard(client, "m1");
    assert.ok(events.some((item) => item.title === "Uplata za Startup nije prošla"));

    // The other mode sees its own payment only, and nothing bought with test credits.
    process.env.AHIBIZZ_BILLING = "live";
    assert.deepEqual(
      (await pay()).rows.map((item) => [item.what, item.amount]),
      [[`Business za ${month}`, "120,00 KM"]],
    );
    assert.deepEqual(await places(), []);
    // Off: the memberships stay, and nothing of billing is said.
    delete process.env.AHIBIZZ_BILLING;
    const off = await members();
    assert.deepEqual([off.paidMonth, off.counts.placaju, off.counts.provjera], [null, 0, 0]);
    assert.equal((await pay()).counts.sve, 0);
  } finally {
    await q("ROLLBACK");
    if (mode === undefined) delete process.env.AHIBIZZ_BILLING;
    else process.env.AHIBIZZ_BILLING = mode;
  }
}
