import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addDays, dateKey } from "../../src/lib/booking-time.ts";
import { readAdminHome } from "../../src/server/admin/home.ts";
import { readMemberCard } from "../../src/server/admin/member-card.ts";
import { membersCsv, readMembers } from "../../src/server/admin/members.ts";
import { addNote, changeReminder } from "../../src/server/admin/notes.ts";

const refused = (status, code) => (error) => error.status === status && error.code === code;

/**
 * "Članovi" and "Kartica člana" on the made-up rows of admin-dashboard.test.mjs: m1 and m4 have
 * a published business, m5 one that waits, m2 waits for approval, m3, m6 and m7 have not
 * confirmed the address. Everything written here is undone at the end.
 */
export async function memberCases(client, { b1, b4 }) {
  const mode = process.env.AHIBIZZ_BILLING;
  await client.query("BEGIN");
  process.env.AHIBIZZ_BILLING = "test";
  try {
    const all = { show: "svi", q: "", page: 1 };
    const list = async (view = {}) => readMembers(client, { ...all, ...view });
    const ids = (page) => page.rows.map((row) => row.id).sort();

    const first = await list();
    assert.deepEqual(first.counts, {
      svi: 8,
      odobrenje: 1,
      email: 3,
      "email-dugo": 2,
      "bez-djelatnosti": 0,
      nacrt: 0,
      objavljena: 2,
      placaju: 0,
      suspendovani: 0,
    });
    const row = (page, id) => page.rows.find((item) => item.id === id);
    assert.deepEqual(row(first, "m1"), {
      id: "m1",
      name: "Osoba m1",
      email: "m1@fixture.invalid",
      stage: "published",
      businesses: 1,
      membership: "basic",
      lastSeen: null,
      reminder: null,
    });
    assert.equal(row(first, "m5").stage, "review");
    assert.equal(row(first, "owner").stage, "admin");
    assert.equal(row(first, "owner").membership, null);
    for (const [show, expected] of [
      ["email", ["m3", "m6", "m7"]],
      ["email-dugo", ["m3", "m7"]],
      ["odobrenje", ["m2"]],
      ["objavljena", ["m1", "m4"]],
      ["suspendovani", []],
    ])
      assert.deepEqual(ids(await list({ show })), expected, show);

    // The search reads a name, an address and the digits of a business's telephone.
    await client.query(
      "UPDATE directory_business SET contact_phone='+387 61 234 567' WHERE id=$1",
      [b1],
    );
    for (const q of ["m1@fixture", "osoba M1", "061 234 567", "00387 61234567", "234-567"])
      assert.deepEqual(ids(await list({ q })), ["m1"], q);
    assert.deepEqual(ids(await list({ q: "nema takvog" })), []);
    assert.equal((await list({ q: "osoba", show: "email" })).counts.svi, 8);

    // Who was here last stands first.
    await client.query(
      `INSERT INTO auth_session(id,token,"userId","userAgent","createdAt","updatedAt","expiresAt")
       VALUES('s1','t1','m4','AhiBizz/1.1.0 (Android)',now()-interval '5 days',now()+interval '1 minute',now()+interval '9 days'),
             ('s2','t2','m4','Mozilla/5.0 (Windows NT 10.0) Chrome/143.0 Safari/537.36',now()-interval '6 days',now()-interval '6 days',now()+interval '9 days')`,
    );
    const seen = await list();
    assert.equal(seen.rows[0].id, "m4");
    assert.ok(seen.rows[0].lastSeen);

    // Notes: one written twice is one, a reminder shows in the list, on the card and on Danas.
    const today = dateKey(new Date(), "Europe/Sarajevo");
    const given = (id, body) => ({ params: { id }, actorId: "owner", body });
    const note = { id: randomUUID(), body: " Nazvati oko fotografija \nTraži popust. ", on: today };
    await addNote(client, given("m1", note));
    await addNote(client, given("m1", note));
    await addNote(client, given("m1", { id: randomUUID(), body: "Javlja se u petak.", on: null }));
    for (const [body, code] of [
      [{ ...note, body: "  " }, "INVALID_INPUT"],
      [{ ...note, id: "nije-id" }, "INVALID_INPUT"],
      [{ ...note, on: addDays(today, -1) }, "INVALID_DAY"],
      [{ ...note, on: "2026-02-30" }, "INVALID_INPUT"],
      [{ ...note, extra: 1 }, "INVALID_INPUT"],
      [null, "INVALID_INPUT"],
    ])
      await assert.rejects(addNote(client, given("m1", body)), refused(400, code));
    await assert.rejects(
      addNote(client, given("nikog", { ...note, id: randomUUID() })),
      refused(404, "NOT_FOUND"),
    );
    assert.deepEqual(row(await list(), "m1").reminder, {
      body: "Nazvati oko fotografija \nTraži popust.",
      on: today,
    });
    assert.deepEqual(
      (await readAdminHome(client)).reminders.map((item) => [item.id, item.memberId, item.on]),
      [[note.id, "m1", today]],
    );

    // What was paid and bought, in the current mode only.
    const order = randomUUID();
    await client.query(
      `INSERT INTO billing_payment(id,mode,dodo_payment_id,user_id,package,status,gross_minor,currency,paid_at)
       VALUES($1,'test','pay_1','m1','startup','succeeded',4090,'EUR',now()-interval '3 days'),
             ($2,'live','pay_2','m1','business','succeeded',6136,'EUR',now())`,
      [randomUUID(), randomUUID()],
    );
    await client.query(
      `INSERT INTO credit_order(id,user_id,request_id,mode,pack,credits,amount_minor,status,dodo_payment_id)
       VALUES($1,'m1',$2,'test','medium',550,2556,'paid','pay_3')`,
      [order, randomUUID()],
    );
    await client.query(
      `INSERT INTO credit_ledger(user_id,mode,kind,delta,order_id,entry_key)
       VALUES('m1','test','purchase',550,$1::uuid,'purchase:'||$1::uuid::text)`,
      [order],
    );
    await client.query(
      `INSERT INTO billing_webhook_inbox(mode,event_id,event_type,event_at,body,body_sha256,user_id,status,outcome,received_at)
       VALUES('test','evt_1','payment.succeeded',now(),'{"data":{"total_amount":4090,"currency":"EUR"}}',repeat('a',64),'m1','held','amount_mismatch',now()-interval '1 hour')`,
    );
    // A question answered in words, and one that waits.
    await client.query(
      `INSERT INTO support_request(id,actor_id,subject,reference,details,created_at,resolved_at,resolved_by,answer)
       VALUES($1::uuid,'m1','help',$1::uuid::text,'Kako da dodam reel?',now()-interval '4 hours',now()-interval '2 hours','owner','U profilu, Reels.'),
             ($2::uuid,'m1','help',$2::uuid::text,'Gdje su računi?',now()-interval '30 minutes',NULL,NULL,NULL)`,
      [randomUUID(), randomUUID()],
    );
    await client.query(
      `UPDATE directory_business SET editorial_revision='{"fields":{"description":"Novi opis","city":"Zenica"}}' WHERE id=$1`,
      [b1],
    );

    const card = await readMemberCard(client, "m1");
    assert.equal(await readMemberCard(client, "nikog"), null);
    assert.equal(card.name, "Osoba m1");
    assert.equal(card.city, "Zenica");
    assert.equal(card.phone, "+387 61 234 567");
    assert.match(card.number, /^AB-\d{6}$/);
    assert.equal(card.credits, 550);
    assert.equal(card.paidThrough, null);
    assert.deepEqual(card.reviews, { count: 0, sum: 0 });
    assert.deepEqual(card.reminders, [
      { id: note.id, body: "Nazvati oko fotografija \nTraži popust.", on: today },
    ]);
    assert.deepEqual(card.businesses, [
      {
        id: b1,
        title: "Djelatnost m1",
        label: "Izmjene čekaju pregled",
        tone: "accent",
        published: true,
      },
    ]);
    const told = (title) => card.events.find((event) => event.title === title);
    assert.equal(card.events.filter((event) => event.kind === "note").length, 2);
    assert.match(told("Uplata čeka provjeru").detail, /^Startup, 80,00 KM\./);
    assert.equal(told("Plaćena članarina Startup").detail, "80,00 KM");
    assert.equal(told("Plaćena članarina Business"), undefined);
    assert.equal(told("Kupljeno 550 kredita").detail, "50,00 KM");
    assert.equal(told("Izmjene poslane na pregled").detail, "Djelatnost m1: opis i adresa");
    assert.deepEqual(
      card.events.filter((event) => event.title === "Pitanje za pomoć").map((item) => item.detail),
      ["Gdje su računi? Čeka odgovor.", "Kako da dodam reel? Odgovoreno za 2 sata."],
    );
    assert.equal(told("Nalog napravljen").detail, "Prijava emailom");
    assert.deepEqual(
      card.events.map((event) => event.at),
      card.events
        .map((event) => event.at)
        .sort()
        .reverse(),
    );
    // What m1 reported about the business of m4 stands on the card of m1 only.
    assert.equal(told("Poslana prijava: djelatnost").detail, "Pogrešna adresa. Čeka odgovor.");
    const other = await readMemberCard(client, "m4");
    assert.equal(other.businesses[0].label, "Bez tačke na mapi");
    assert.deepEqual(other.devices.sort(), ["Android", "preglednik"]);
    const administration = await readMemberCard(client, "owner");
    assert.equal(administration.administration, true);
    assert.equal(administration.membership, null);
    assert.equal(administration.credits, null);

    // Moved, then done: it leaves the list, the card and Danas, and the note stays.
    const change = (body, id = "m1") => changeReminder(client, given(id, body));
    await change({ id: note.id, on: addDays(today, 3) });
    assert.equal(row(await list(), "m1").reminder.on, addDays(today, 3));
    await assert.rejects(change({ id: note.id, on: today }, "m4"), refused(404, "NOT_FOUND"));
    await change({ id: note.id, on: null });
    await change({ id: note.id, on: null });
    assert.equal(row(await list(), "m1").reminder, null);
    const after = await readMemberCard(client, "m1");
    assert.deepEqual(after.reminders, []);
    assert.equal(after.events.filter((event) => event.kind === "note").length, 2);

    const table = await membersCsv(client, { ...all, show: "objavljena" });
    assert.equal(table.trim().split("\r\n").length, 3);
    assert.match(table, /m1@fixture\.invalid/);
    assert.doesNotMatch(table, /m5@fixture/);

    // The notes go with the account that is erased.
    await client.query(
      `UPDATE auth_user SET erased_at=now(), approval='suspended', "emailVerified"=false, name='Obrisan nalog',
              email='erased-'||$1::text||'@ahibizz.invalid' WHERE id='m1'`,
      [randomUUID()],
    );
    assert.equal(
      (await client.query("SELECT 1 FROM admin_member_note WHERE user_id='m1'")).rowCount,
      0,
    );
    assert.equal(await readMemberCard(client, "m1"), null);
    void b4;
  } finally {
    await client.query("ROLLBACK");
    if (mode === undefined) delete process.env.AHIBIZZ_BILLING;
    else process.env.AHIBIZZ_BILLING = mode;
  }
}
