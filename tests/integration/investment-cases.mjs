import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readInvestorApplication } from "../../src/lib/investment.ts";
import {
  createInvestorApplications,
  investorAttemptRules,
} from "../../src/server/investment/applications.ts";
import { createInvestorApplicationHandler } from "../../src/server/investment-http.ts";

/**
 * Investors' applications (AHI Investment, first phase; migration 0067): the table's own bounds,
 * a send from anyone, the repeated send, the attempt counters, and the administration's list,
 * state, note and deletion. Run before the administration is separated, while `owner` still
 * holds the administrator's role.
 */
export async function testInvestorApplications(t, { auth, pool, owner, member, baseURL }) {
  const applications = createInvestorApplications(auth, pool, {
    secret: "investment-ci-fixture-secret",
  });
  const refused = (operation, status, code) =>
    assert.rejects(operation, (error) => error.status === status && error.code === code);
  const input = (email, change = {}) => ({
    name: "Emir Primjerović",
    email,
    phone: "+387 61 000 000",
    town: "Sarajevo",
    amount: "10k_to_50k",
    models: ["mudaraba", "murabaha"],
    ...change,
  });
  const rows = async (email) =>
    (
      await pool.query(
        `SELECT id,name,email,phone,town,amount_range,models,status,admin_note,updated_by,
                consent_at IS NOT NULL AS consented, updated_at
           FROM investor_application WHERE email=$1 ORDER BY created_at,id`,
        [email],
      )
    ).rows;
  const insert = (change = {}) => {
    const row = {
      name: "Proba Ograničenja",
      email: `bounds-${randomUUID()}@investment-fixture.invalid`,
      phone: "+387 61 000 000",
      town: "Tuzla",
      amount_range: "undecided",
      models: ["istisna"],
      ...change,
    };
    return pool.query(
      `INSERT INTO investor_application(id,name,email,phone,town,amount_range,models,consent_at)
       VALUES($1,$2,$3,$4,$5,$6,$7::text[],now())`,
      [randomUUID(), row.name, row.email, row.phone, row.town, row.amount_range, row.models],
    );
  };

  await t.test("the table refuses what the form could never send", async () => {
    await insert();
    for (const bad of [
      { name: "A" },
      { name: "a".repeat(81) },
      { email: "Velika@Slova.invalid" },
      { email: "a@b.c" },
      { phone: "12345" },
      { phone: "1".repeat(31) },
      { town: "S" },
      { amount_range: "100000" },
      { models: [] },
      { models: ["mudaraba", "lihva"] },
      { models: Array(8).fill("mudaraba") },
    ])
      await assert.rejects(insert(bad), (error) => error.code === "23514", JSON.stringify(bad));
    // What the form's own check lets through at its edges, the table takes: both count
    // characters, so an emoji is one and eighty of them fit.
    const emoji = String.fromCodePoint(0x1f600);
    const edge = readInvestorApplication({
      name: emoji.repeat(80),
      email: `${"A".repeat(227)}@Investment-Fixture.invalid`,
      phone: "+387 (0)61/000-000.00 00 00 0",
      town: "š".repeat(80),
      amount: "undecided",
      models: ["istisna"],
      consent: true,
    });
    assert.equal(edge.ok, true);
    assert.equal(edge.value.email.length, 254);
    await insert({ ...edge.value, amount_range: edge.value.amount });
    await assert.rejects(insert({ name: emoji }), (error) => error.code === "23514");
    const id = randomUUID();
    await pool.query(
      `INSERT INTO investor_application(id,name,email,phone,town,amount_range,models,consent_at)
       VALUES($1,'Proba Stanja','state@investment-fixture.invalid','+387 61 000 000','Tuzla',
              'undecided','{istisna}',now())`,
      [id],
    );
    const fresh = (await pool.query("SELECT * FROM investor_application WHERE id=$1", [id]))
      .rows[0];
    assert.equal(fresh.status, "new");
    assert.equal(fresh.admin_note, "");
    assert.equal(fresh.updated_at, null);
    assert.equal(fresh.updated_by, null);
    for (const [column, value] of [
      ["status", "paid"],
      ["admin_note", "a".repeat(1001)],
    ])
      await assert.rejects(
        pool.query(`UPDATE investor_application SET ${column}=$2 WHERE id=$1`, [id, value]),
        (error) => error.code === "23514",
        column,
      );
    // Who changed it never stands without when.
    await assert.rejects(
      pool.query("UPDATE investor_application SET updated_by=$2 WHERE id=$1", [id, owner.user.id]),
      (error) => error.code === "23514",
    );
    await pool.query(
      "DELETE FROM investor_application WHERE email LIKE '%@investment-fixture.invalid'",
    );
  });

  await t.test("anyone may apply, and a repeated send makes no second row", async () => {
    const email = `first-${randomUUID()}@investment-fixture.invalid`;
    assert.deepEqual(await applications.submit(input(email)), { sent: true });
    assert.deepEqual(await applications.submit(input(email, { town: "Tuzla" })), { sent: true });
    const stored = await rows(email);
    assert.equal(stored.length, 1);
    assert.deepEqual(
      {
        name: stored[0].name,
        phone: stored[0].phone,
        town: stored[0].town,
        amount: stored[0].amount_range,
        models: stored[0].models,
        status: stored[0].status,
        note: stored[0].admin_note,
        consented: stored[0].consented,
        updatedBy: stored[0].updated_by,
      },
      {
        name: "Emir Primjerović",
        phone: "+387 61 000 000",
        town: "Sarajevo",
        amount: "10k_to_50k",
        models: ["mudaraba", "murabaha"],
        status: "new",
        note: "",
        consented: true,
        updatedBy: null,
      },
    );
    // Two sends at the same moment wait for each other: still one row.
    const together = `together-${randomUUID()}@investment-fixture.invalid`;
    assert.deepEqual(await Promise.all([1, 2, 3].map(() => applications.submit(input(together)))), [
      { sent: true },
      { sent: true },
      { sent: true },
    ]);
    assert.equal((await rows(together)).length, 1);
    // Once the short time has passed the same address may apply again.
    await pool.query(
      "UPDATE investor_application SET created_at = now() - interval '11 minutes' WHERE email=$1",
      [email],
    );
    assert.deepEqual(await applications.submit(input(email)), { sent: true });
    assert.equal((await rows(email)).length, 2);
  });

  await t.test("sends from one address are bounded in our own attempt table", async () => {
    const email = `bounded-${randomUUID()}@investment-fixture.invalid`;
    for (let attempt = 0; attempt < investorAttemptRules.address.max; attempt++)
      assert.deepEqual(await applications.submit(input(email)), { sent: true });
    const next = await applications.submit(input(email));
    assert.equal(next.sent, false);
    assert.ok(next.retryAfter > 0 && next.retryAfter <= investorAttemptRules.address.windowSeconds);
    assert.equal((await rows(email)).length, 1);
    const keys = (
      await pool.query(
        "SELECT key FROM auth_attempt_limit WHERE key LIKE 'investor-application:%' ORDER BY key",
      )
    ).rows.map((row) => row.key);
    assert.ok(keys.includes("investor-application:everyone"));
    // The count everyone shares rises only with a stored row: five repeats and a refusal from
    // this address added one, and one more address adds one more.
    const shared = async () =>
      (
        await pool.query(
          "SELECT count FROM auth_attempt_limit WHERE key='investor-application:everyone'",
        )
      ).rows[0].count;
    const before = await shared();
    assert.equal((await applications.submit(input(email))).sent, false);
    assert.equal(await shared(), before);
    const other = `other-${randomUUID()}@investment-fixture.invalid`;
    assert.deepEqual(await applications.submit(input(other)), { sent: true });
    assert.deepEqual(await applications.submit(input(other)), { sent: true });
    assert.equal(await shared(), before + 1);
    // Once the day's ceiling is reached a new address is refused and told so, nothing is
    // stored, and someone who has just applied still gets "sent" for a repeat.
    await pool.query(
      "UPDATE auth_attempt_limit SET count=$1 WHERE key='investor-application:everyone'",
      [investorAttemptRules.everyone.max],
    );
    const late = `late-${randomUUID()}@investment-fixture.invalid`;
    const full = await applications.submit(input(late));
    assert.equal(full.sent, false);
    assert.equal(full.bound, "everyone");
    assert.ok(
      full.retryAfter > 0 && full.retryAfter <= investorAttemptRules.everyone.windowSeconds,
    );
    assert.equal((await rows(late)).length, 0);
    assert.deepEqual(await applications.submit(input(other)), { sent: true });
    await pool.query("DELETE FROM auth_attempt_limit WHERE key='investor-application:everyone'");
    // Where the client is known it has its own key, which does not name it.
    const client = "203.0.113.7";
    assert.deepEqual(
      await applications.submit(input(`client-${randomUUID()}@investment-fixture.invalid`), client),
      { sent: true },
    );
    const senders = (
      await pool.query(
        "SELECT key FROM auth_attempt_limit WHERE key LIKE 'investor-application:sender:%'",
      )
    ).rows.map((row) => row.key);
    assert.equal(senders.length, 1);
    assert.match(senders[0], /^investor-application:sender:[a-f0-9]{64}$/);
    assert.ok(keys.some((key) => /^investor-application:address:[a-f0-9]{64}$/.test(key)));
    // No address stands in a key, and the sign-in library's table holds none of them.
    assert.ok(keys.every((key) => !key.includes("@") && !key.includes("bounded")));
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM auth_rate_limit WHERE key LIKE 'investor-application:%'",
        )
      ).rows[0].n,
      0,
    );
  });

  await t.test(
    "the form's route stores through the same service and checks the origin",
    async () => {
      const http = createInvestorApplicationHandler({
        baseURL: () => baseURL,
        submit: () => applications.submit.bind(applications),
      });
      const email = `route-${randomUUID()}@investment-fixture.invalid`;
      const post = (origin, body) =>
        http(
          new Request(new URL("/api/investment/applications", baseURL), {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
        );
      const body = { ...input(email.toUpperCase()), consent: true };
      assert.equal((await post("https://other.invalid", body)).status, 403);
      assert.equal((await post(baseURL, { ...body, consent: false })).status, 422);
      assert.equal((await rows(email)).length, 0);
      const sent = await post(baseURL, body);
      assert.equal(sent.status, 200);
      assert.deepEqual(await sent.json(), { sent: true });
      // The address is kept in lower case, which is how the next one is matched against it.
      assert.equal((await rows(email)).length, 1);
    },
  );

  await t.test("only the administration reads, changes and deletes applications", async () => {
    const email = `admin-${randomUUID()}@investment-fixture.invalid`;
    await applications.submit(input(email));
    const [{ id }] = await rows(email);
    for (const headers of [member.headers, new Headers()]) {
      const status = headers === member.headers ? 403 : 401;
      const denied = (operation) => assert.rejects(operation, (error) => error.status === status);
      await denied(applications.list(headers, "new", 0));
      await denied(applications.read(headers, id));
      await denied(applications.find(headers, email));
      await denied(applications.update(headers, id, { status: "accepted", note: "" }));
      await denied(applications.remove(headers, id));
    }
    assert.equal((await rows(email))[0].status, "new");

    const total = async (status) =>
      (
        await pool.query("SELECT count(*)::int AS n FROM investor_application WHERE status=$1", [
          status,
        ])
      ).rows[0].n;
    const listed = await applications.list(owner.headers, "new", 0);
    assert.equal(listed.operatorId, owner.user.id);
    assert.equal(listed.counts.new, await total("new"));
    assert.deepEqual(Object.keys(listed.counts).sort(), [
      "accepted",
      "contacted",
      "declined",
      "new",
    ]);
    const mine = listed.applications.find((item) => item.id === id);
    assert.deepEqual(
      { ...mine, createdAt: typeof mine.createdAt, consentAt: typeof mine.consentAt },
      {
        id,
        createdAt: "string",
        consentAt: "string",
        name: "Emir Primjerović",
        email,
        phone: "+387 61 000 000",
        town: "Sarajevo",
        amount: "10k_to_50k",
        models: ["mudaraba", "murabaha"],
        status: "new",
        note: "",
        updatedAt: null,
        updatedBy: null,
      },
    );
    // The oldest waits first.
    const order = listed.applications.map((item) => item.createdAt);
    assert.deepEqual(order, [...order].sort());

    for (const change of [
      { status: "paid", note: "" },
      { status: "accepted", note: "a".repeat(1001) },
      { status: "accepted", note: 5 },
      { status: undefined, note: "" },
    ])
      await refused(() => applications.update(owner.headers, id, change), 400, "INVALID_REQUEST");
    await refused(
      () => applications.update(owner.headers, "not-an-id", { status: "new", note: "" }),
      400,
      "INVALID_REQUEST",
    );
    await refused(
      () => applications.update(owner.headers, randomUUID(), { status: "new", note: "" }),
      404,
      "APPLICATION_NOT_FOUND",
    );
    const contacted = await total("contacted");
    await applications.update(owner.headers, id, {
      status: "contacted",
      note: " Zvati poslije 16h. ",
    });
    const changed = (await applications.read(owner.headers, id)).application;
    assert.equal(changed.status, "contacted");
    assert.equal(changed.note, "Zvati poslije 16h.");
    assert.equal(changed.updatedBy, owner.user.name);
    assert.equal(typeof changed.updatedAt, "string");
    assert.equal((await rows(email))[0].updated_by, owner.user.id);
    const after = await applications.list(owner.headers, "contacted", 0);
    assert.equal(after.counts.contacted, contacted + 1);
    assert.ok(after.applications.some((item) => item.id === id));
    assert.ok(
      (await applications.list(owner.headers, "new", 0)).applications.every(
        (item) => item.id !== id,
      ),
    );

    // Found by the exact address it was sent from, in whatever state, the newest first.
    await pool.query(
      "UPDATE investor_application SET created_at = now() - interval '11 minutes' WHERE id=$1",
      [id],
    );
    await applications.submit(input(email, { town: "Tuzla" }));
    const found = await applications.find(owner.headers, ` ${email.toUpperCase()} `);
    assert.deepEqual(
      found.map((item) => [item.email, item.town, item.status]),
      [
        [email, "Tuzla", "new"],
        [email, "Sarajevo", "contacted"],
      ],
    );
    assert.deepEqual(
      await applications.find(owner.headers, `nobody-${randomUUID()}@investment-fixture.invalid`),
      [],
    );
    // A percent sign is a lawful character of an address and the match is exact, so it finds
    // nothing rather than being refused.
    assert.deepEqual(await applications.find(owner.headers, "%@investment-fixture.invalid"), []);
    for (const bad of ["", "admin-", null])
      await refused(() => applications.find(owner.headers, bad), 400, "INVALID_REQUEST");
    await applications.remove(owner.headers, found[0].id);

    // Deleting is for good, and a repeated press is not a failure.
    await applications.remove(owner.headers, id);
    await applications.remove(owner.headers, id);
    assert.equal((await rows(email)).length, 0);
    assert.equal((await applications.read(owner.headers, id)).application, null);
  });

  await t.test(
    "the queue of new applications is counted for the administration's home",
    async () => {
      const { rows: queue } = await pool.query(
        "SELECT count(*)::int AS n FROM investor_application WHERE status='new'",
      );
      const { readAdminTodayQueues } = await import("../../src/server/admin-today.ts");
      const client = await pool.connect();
      try {
        const investors = (await readAdminTodayQueues(client)).find(
          (row) => row.id === "investors",
        );
        assert.equal(investors.count, queue[0].n);
        assert.equal(investors.count > 0, investors.oldestAt !== null);
      } finally {
        client.release();
      }
      await pool.query(
        "DELETE FROM investor_application WHERE email LIKE '%@investment-fixture.invalid'",
      );
      await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'investor-application:%'");
    },
  );
}
