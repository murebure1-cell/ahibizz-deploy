import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addMonths, readAdminAids as readPage, sortedAids } from "../../src/lib/association-aid.ts";
import { addDays, dateKey } from "../../src/lib/booking-time.ts";
import {
  addAid,
  addAidPayment,
  readAdminAids,
  readMemberAids,
  voidAid,
} from "../../src/server/admin/aid.ts";
import { readMemberCard } from "../../src/server/admin/member-card.ts";
import { readMembershipRecord } from "../../src/server/membership-record.ts";

const refused = (status, code) => (error) => error.status === status && error.code === code;

/**
 * "Pomoć udruženja" on the made-up members of admin-dashboard.test.mjs: what the administration
 * writes, what each member sees of it, and what stays after an account is erased. And "Članarina"
 * as the member reads it. Everything written here is undone at the end.
 */
export async function aidCases(client) {
  const mode = process.env.AHIBIZZ_BILLING;
  const today = dateKey(new Date(), "Europe/Sarajevo");
  const given = (body, params = {}) => ({ params, actorId: "owner", body });
  const aid = (change = {}) => ({
    id: randomUUID(),
    member: "m1",
    amountMinor: 120_000,
    givenOn: addMonths(today, -2),
    instalments: 12,
    // Days, not a month back: on the 31st a month back is the 30th, and the second one is late.
    firstDue: addDays(today, -10),
    note: "Mašina za radionicu",
    ...change,
  });
  await client.query("BEGIN");
  process.env.AHIBIZZ_BILLING = "test";
  try {
    assert.deepEqual((await readAdminAids(client)).rows, []);
    assert.equal((await readMemberCard(client, "m1")).aidLeft, null);

    const first = aid();
    await addAid(client, given(first));
    // The same request once more, after a lost answer.
    await addAid(client, given(first));
    await addAid(client, given(aid({ member: "m4", amountMinor: 60_000, firstDue: today })));
    for (const [change, code] of [
      [{ amountMinor: 0 }, "INVALID_INPUT"],
      [{ amountMinor: 10.5 }, "INVALID_INPUT"],
      [{ instalments: 121 }, "INVALID_INPUT"],
      [{ givenOn: addDays(today, 1), firstDue: addDays(today, 2) }, "INVALID_DAY"],
      [{ firstDue: addMonths(today, -3) }, "INVALID_DAY"],
      [{ interest: 5 }, "INVALID_INPUT"],
    ])
      await assert.rejects(addAid(client, given(aid(change))), refused(400, code), code);
    await assert.rejects(
      addAid(client, given(aid({ member: "nobody" }))),
      refused(404, "NOT_FOUND"),
    );

    const to = { id: first.id };
    const payment = { id: randomUUID(), amountMinor: 10_000, paidOn: today };
    const wrong = { id: randomUUID(), amountMinor: 5_000, paidOn: today };
    await addAidPayment(client, given(payment, to));
    await addAidPayment(client, given(payment, to));
    await addAidPayment(client, given(wrong, to));
    await assert.rejects(
      addAidPayment(client, given({ ...payment, id: randomUUID(), amountMinor: 105_001 }, to)),
      refused(409, "MORE_THAN_LEFT"),
    );
    await assert.rejects(
      addAidPayment(client, given({ ...payment, id: randomUUID(), paidOn: addDays(today, 1) }, to)),
      refused(400, "INVALID_DAY"),
    );
    // Taken back: it stays written, with who took it back, and counts no more.
    await voidAid(client, given({ payment: wrong.id }, to));
    await assert.rejects(
      voidAid(client, given({ payment: wrong.id }, to)),
      refused(404, "NOT_FOUND"),
    );

    const page = readPage(JSON.parse(JSON.stringify(await readAdminAids(client))));
    const rows = sortedAids(page.rows, page.today);
    assert.deepEqual(
      rows.map(({ aid: row, plan }) => [row.userId, plan.paidMinor, plan.leftMinor, plan.late]),
      [
        ["m4", 0, 60_000, null],
        ["m1", 10_000, 110_000, null],
      ],
    );
    assert.equal(rows[1].aid.note, "Mašina za radionicu");
    assert.equal(rows[1].aid.billing.standing, "free");
    assert.equal((await readMemberCard(client, "m1")).aidLeft, 110_000);

    // A member reads their own, without the administration's note.
    const own = await readMemberAids(client, "m1");
    assert.deepEqual(own, [
      {
        id: first.id,
        amountMinor: 120_000,
        givenOn: first.givenOn,
        instalments: 12,
        firstDue: first.firstDue,
        payments: [{ id: payment.id, amountMinor: 10_000, paidOn: today }],
      },
    ]);
    assert.deepEqual(await readMemberAids(client, "m5"), []);

    // Erasing the account takes the note and the name of the account; the debt keeps its own.
    await client.query(
      `UPDATE auth_user SET name='Obrisan nalog',email=$1,"emailVerified"=false,image=NULL,
              approval='suspended',erased_at=now() WHERE id='m1'`,
      [`erased-${randomUUID()}@ahibizz.invalid`],
    );
    const after = (await readAdminAids(client)).rows.find((row) => row.id === first.id);
    assert.deepEqual([after.userId, after.name, after.note], [null, "Osoba m1", ""]);

    // "Članarina": one paid month, and a payment that went back whole is no payment.
    const [order, subscription] = [randomUUID(), randomUUID()];
    await client.query(
      "INSERT INTO account_package(user_id,package,version) VALUES('m4','startup',1)",
    );
    await client.query(
      `INSERT INTO billing_order(id,user_id,request_id,mode,package,product_id,amount_minor,currency,theme,status,dodo_session_id)
       VALUES($1,'m4',$2,'test','startup','pdt_fixture',4090,'EUR','dark','paid','cks_aid')`,
      [order, randomUUID()],
    );
    await client.query(
      `INSERT INTO billing_subscription(id,user_id,mode,dodo_subscription_id,order_id,package,product_id,status,granted,cancel_at_period_end,paid_through,last_event_at)
       VALUES($1,'m4','test','sub_aid',$2,'startup','pdt_fixture','active',true,false,now()+interval '14 days',now())`,
      [subscription, order],
    );
    for (const [id, refunded] of [
      ["pay_kept", 0],
      ["pay_back", 4090],
    ])
      await client.query(
        `INSERT INTO billing_payment(id,mode,dodo_payment_id,user_id,package,status,gross_minor,currency,refunded_minor,paid_at)
         VALUES($1,'test',$2,'m4','startup','succeeded',4090,'EUR',$3,now())`,
        [randomUUID(), id, refunded],
      );
    const record = await readMembershipRecord(client, "m4");
    assert.deepEqual(
      [record.package, record.standing, record.paidKm, record.daysLeft, record.late],
      ["startup", "paid", 80, 14, null],
    );
    assert.equal(record.months[0].state, "paid");
    const exempt = await readMembershipRecord(client, "owner");
    assert.deepEqual([exempt.package, exempt.standing, exempt.months], [null, "exempt", []]);
  } finally {
    await client.query("ROLLBACK");
    if (mode === undefined) delete process.env.AHIBIZZ_BILLING;
    else process.env.AHIBIZZ_BILLING = mode;
  }
}
