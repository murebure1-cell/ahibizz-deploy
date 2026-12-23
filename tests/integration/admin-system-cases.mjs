import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readAdministrators, readAdminSystem } from "../../src/server/admin/system.ts";
import { worked } from "../../src/server/system-log.ts";

/**
 * "Sistem" on the made-up rows of admin-dashboard.test.mjs, where one account holds the
 * administration. Everything written here is undone at the end.
 */
export async function systemCases(client) {
  const names = ["AHIBIZZ_BILLING", "AHIBIZZ_OPENING_AT"];
  const before = names.map((name) => process.env[name]);
  await client.query("BEGIN");
  try {
    process.env.AHIBIZZ_BILLING = "off";
    process.env.AHIBIZZ_OPENING_AT = "off";
    const empty = await readAdminSystem(client);
    assert.equal(empty.faults, 0);
    assert.equal(empty.fault, null);
    assert.equal(empty.openingMails, 0);
    assert.equal(empty.openingMailAt, null);
    assert.equal(empty.administrators, 1);
    assert.deepEqual(empty.opening, { closed: false, at: null });
    assert.deepEqual(
      empty.jobs.map((job) => job.off),
      [false, false, true, false],
    );

    // The newest fault is named, all of them are counted, not only the hundred that are listed.
    await client.query(
      `INSERT INTO system_error(source,place,cause,seen,first_at,last_at)
       SELECT 'server','GET /api/'||n,'HTTP 503',1,now()-interval '2 days',now()-interval '1 day' FROM generate_series(1,120) n
       UNION ALL SELECT 'job','push','Error 57014',2,now()-interval '3 hours',now()-interval '1 hour'`,
    );
    // Two got the opening mail; the third one's failed and still waits.
    await client.query(
      `INSERT INTO opening_mail(user_id,mail_id,attempt_at,failures,sent_at)
       VALUES('m1',$1,now(),0,'2026-12-20T10:00:00Z'),('m4',$2,now(),0,'2026-12-21T10:00:00Z'),
             ('m5',$3,now(),1,NULL)`,
      [randomUUID(), randomUUID(), randomUUID()],
    );
    await client.query("UPDATE auth_user SET founder=true WHERE id='m1'");
    worked("push");
    // An offset counts, and a day that has passed is the day since when the app is open.
    process.env.AHIBIZZ_OPENING_AT = "2026-12-06T13:10:00+01:00";
    const system = await readAdminSystem(client);
    assert.equal(system.faults, 121);
    assert.equal(system.fault.title, "Posao nije uspio: Slanje obavijesti na uređaje");
    assert.equal(system.fault.seen, 2);
    assert.equal(system.openingMails, 2);
    assert.equal(system.openingMailAt, "2026-12-21T10:00:00.000Z");
    assert.deepEqual(system.opening, { closed: false, at: "2026-12-06T12:10:00.000Z" });
    assert.ok(system.jobs[1].at);
    process.env.AHIBIZZ_OPENING_AT = "closed";
    assert.deepEqual((await readAdminSystem(client)).opening, { closed: true, at: null });

    assert.equal(system.administrators, 2);
    assert.deepEqual(await readAdministrators(client), [
      {
        id: "owner",
        name: "Osoba owner",
        email: "owner@fixture.invalid",
        owner: true,
        founder: false,
      },
      { id: "m1", name: "Osoba m1", email: "m1@fixture.invalid", owner: false, founder: true },
    ]);
  } finally {
    await client.query("ROLLBACK");
    names.forEach((name, index) => {
      if (before[index] === undefined) delete process.env[name];
      else process.env[name] = before[index];
    });
  }
}
