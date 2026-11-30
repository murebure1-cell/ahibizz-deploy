import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { deliverApprovalReviews } from "../../src/server/auth/approval-review.ts";
import { readCurrentAuthUser } from "../../src/server/auth/index.ts";
import { createAuthHttpHandler } from "../../src/server/auth-http.ts";
import { createOpeningMail } from "../../src/server/opening-mail/service.ts";

/**
 * The two e-mails of 2026-11-30 (migration 0069): "AhiBizz je otvoren", sent by the
 * administration's action, and the note to the administration that accounts wait for approval.
 * Every person here is made up. Runs after the pre-registrations and before the administration
 * is separated, while `owner` still holds the administrator's role and is its only account.
 */
export async function testOpeningMail(t, { auth, pool, owner, member, baseURL }) {
  const domain = "opening-fixture.invalid";
  const address = (name) => `${name}@${domain}`;
  const bound = (actor) => {
    const headers = new Headers(actor.headers);
    headers.set("X-AhiBizz-Account-ID", actor.user.id);
    return headers;
  };
  const admin = bound(owner);
  const refused = (operation, status, code) =>
    assert.rejects(
      operation,
      (error) => error.status === status && (code === undefined || error.code === code),
    );

  const ours = new Set();
  const account = async (key, name, change = {}) => {
    const id = randomUUID();
    ours.add(name);
    await pool.query(
      `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
       VALUES($1,$2,$3,$4,'member',$5)`,
      [id, name, address(key), change.verified ?? true, change.approval ?? "pending"],
    );
    if (change.password)
      await pool.query(
        `INSERT INTO auth_account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
         VALUES($1,$2,'credential',$2,'fixture-hash',now(),now())`,
        [randomUUID(), id],
      );
    if (change.google)
      await pool.query(
        `INSERT INTO auth_account(id,"accountId","providerId","userId","createdAt","updatedAt")
         VALUES($1,$2,'google',$3,now(),now())`,
        [randomUUID(), `google-${id}`, id],
      );
    if (change.imported)
      await pool.query(
        `INSERT INTO preregistration_account(user_id,imported_by,account_created,notify,notice_id)
         VALUES($1,$2,true,$3,$4)`,
        [id, owner.user.id, change.imported.notify, randomUUID()],
      );
    // An erased account carries only the anonymous identity the database demands (0051).
    if (change.erased)
      await pool.query(
        `UPDATE auth_user SET erased_at=now(), role='member', approval='suspended', "emailVerified"=false,
                profile_verified=false, image=NULL, name='Obrisan nalog', email='erased-' || id || '@ahibizz.invalid'
          WHERE id=$1`,
        [id],
      );
    return id;
  };
  // Who gets what (lib/opening-mail.ts).
  const people = {
    imported: await account("uvezena", "Uvezena Primjer", {
      verified: false,
      imported: { notify: true },
    }),
    password: await account("lozinka", "Lozinka Primjer", { password: true, approval: "approved" }),
    google: await account("google", "Google Primjer", { google: true }),
    unconfirmed: await account("potvrda", "Potvrda Primjer", { verified: false, password: true }),
    suspended: await account("suspendovana", "Suspendovana Primjer", {
      password: true,
      approval: "suspended",
    }),
    held: await account("zadrzana", "Zadržana Primjer", {
      verified: false,
      imported: { notify: false },
    }),
    erased: await account("obrisana", "Obrisana Primjer", { password: true, erased: true }),
    stranger: await account("bez-lozinke", "Bez Lozinke Primjer", { verified: false }),
  };

  const sentMail = [];
  let failFor = null;
  let closed = true;
  const service = createOpeningMail(auth, pool, {
    baseURL,
    closed: () => closed,
    send: async (message) => {
      if (message.to === failFor) throw new Error("fixture delivery failure");
      sentMail.push(message);
    },
  });
  const mine = () => sentMail.filter((message) => message.to.endsWith(`@${domain}`));
  const marks = async () =>
    (
      await pool.query(
        `SELECT split_part(u.email,'@',1) AS who, m.sent_at IS NOT NULL AS sent, m.failures
           FROM opening_mail m JOIN auth_user u ON u.id=m.user_id
          WHERE u.email LIKE $1 ORDER BY u.email`,
        [`%@${domain}`],
      )
    ).rows.map((row) => [row.who, row.sent, row.failures]);
  /** Presses as the page does: again while more can be tried. */
  const pressAll = async () => {
    let expected = (await service.status(admin)).waiting;
    const rounds = [];
    for (let round = 0; round < 60 && expected > 0; round++) {
      const result = await service.send(admin, expected);
      rounds.push(result);
      if (!result.ready || !result.delivered) break;
      expected = result.waiting;
    }
    return rounds;
  };

  await t.test("only the administration sees and sends the opening e-mail", async () => {
    await refused(() => service.status(bound(member)), 403);
    await refused(() => service.send(bound(member), 1), 403);
    await refused(() => service.status(new Headers()), 401);
    // The administrator's own session, on a page drawn for nobody.
    await refused(() => service.send(owner.headers, 1), 401, "ACCOUNT_IDENTITY_CHANGED");
    assert.deepEqual(sentMail, []);
  });

  await t.test("while the app is closed nothing is sent and nobody is taken", async () => {
    const status = await service.status(admin);
    assert.equal(status.closed, true);
    assert.ok(status.waiting >= 4);
    await refused(() => service.send(admin, status.waiting), 409, "APP_CLOSED");
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM opening_mail")).rows[0].n, 0);
    assert.deepEqual(sentMail, []);
  });

  await t.test("once open, each person gets one message in the form that gets her in", async () => {
    closed = false;
    const status = await service.status(admin);
    assert.equal(status.closed, false);
    await refused(() => service.send(admin, status.waiting + 1), 409, "RECIPIENTS_CHANGED");
    for (const bad of [0, -1, 1.5, "4", null])
      await refused(() => service.send(admin, bad), 400, "INVALID_REQUEST");

    failFor = address("lozinka");
    const rounds = await pressAll();
    assert.ok(rounds.every((round) => round.delivered + round.failed.length <= 10));
    const failed = rounds.flatMap((round) => round.failed);
    assert.deepEqual(
      failed.filter((item) => item.email.endsWith(`@${domain}`)),
      [{ name: "Lozinka Primjer", email: address("lozinka") }],
    );
    assert.deepEqual(
      Object.fromEntries(mine().map((message) => [message.to.split("@")[0], message.variant])),
      { uvezena: "set-password", google: "sign-in", potvrda: "confirm" },
    );
    const byWho = (who) => mine().find((message) => message.to === address(who));
    assert.equal(byWho("uvezena").confirmsAddress, true);
    assert.equal(byWho("uvezena").pending, true);
    assert.equal(byWho("google").url, `${baseURL}/prijava`);
    assert.deepEqual(byWho("potvrda").businesses, []);
    assert.equal(new URL(byWho("potvrda").url).pathname, "/api/auth/verify-email");
    // Nobody the rules leave out: suspended, held back, erased, the unproven address without
    // a password, and the administration itself.
    for (const message of sentMail) assert.notEqual(message.to, owner.user.email);
    assert.deepEqual(await marks(), [
      ["google", true, 0],
      ["lozinka", false, 1],
      ["potvrda", true, 0],
      ["uvezena", true, 0],
    ]);

    // A second press sends nothing twice; the failed one rests a moment first.
    failFor = null;
    const again = await service.send(admin, 1);
    assert.deepEqual(
      { delivered: again.delivered, waiting: again.waiting, ready: again.ready },
      { delivered: 0, waiting: 1, ready: 0 },
    );
    await pool.query(
      `UPDATE opening_mail SET attempt_at = now() - interval '3 minutes' WHERE sent_at IS NULL`,
    );
    const retried = await service.send(admin, 1);
    assert.equal(retried.delivered, 1);
    assert.deepEqual(retried.sentTo, ["Lozinka Primjer"]);
    assert.equal(byWho("lozinka").variant, "sign-in");
    assert.equal(byWho("lozinka").pending, false);
    assert.equal(retried.waiting, 0);
    await refused(() => service.send(admin, 1), 409, "RECIPIENTS_CHANGED");
    // Every address once, every message its own identity.
    assert.equal(new Set(sentMail.map((message) => message.to)).size, sentMail.length);
    assert.equal(new Set(sentMail.map((message) => message.mailId)).size, sentMail.length);

    // Somebody who registers now registers in an open app: not written to.
    await account("kasnije", "Kasnije Primjer", { verified: false, password: true });
    assert.equal((await service.status(admin)).waiting, 0);
    await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'opening-mail:%'");
  });

  await t.test("the links in the message work, and once", async () => {
    const http = createAuthHttpHandler({
      auth,
      baseURL,
      readUser: (id) => readCurrentAuthUser(pool, id),
    });
    const request = (method, route, body) => {
      const headers = new Headers({ origin: baseURL, "user-agent": "Opening mail fixture" });
      if (body !== undefined) headers.set("content-type", "application/json");
      return http(
        new Request(new URL(route, baseURL), {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
    };
    const verified = async (id) =>
      (await pool.query(`SELECT "emailVerified" FROM auth_user WHERE id=$1`, [id])).rows[0]
        .emailVerified;

    // The imported account without a password sets its first one through the recovery link.
    const link = new URL(mine().find((message) => message.to === address("uvezena")).url);
    assert.equal(link.origin, baseURL);
    const token = /^\/api\/auth\/reset-password\/([A-Za-z0-9_-]+)$/.exec(link.pathname)?.[1];
    assert.ok(token);
    assert.equal(link.searchParams.get("callbackURL"), "/nova-lozinka");
    const opened = await request("GET", `${link.pathname}${link.search}`);
    assert.ok([200, 302].includes(opened.status));
    assert.ok(!(opened.headers.get("location") ?? "").includes("INVALID_TOKEN"));
    const password = "Otvaranje-fixture-lozinka-512!";
    const set = await request("POST", "/api/auth/reset-password", { newPassword: password, token });
    assert.equal(set.status, 200);
    assert.equal(
      (
        await pool.query(
          `SELECT count(*)::int AS n FROM auth_account
            WHERE "userId"=$1 AND "providerId"='credential' AND password IS NOT NULL`,
          [people.imported],
        )
      ).rows[0].n,
      1,
    );
    // Setting it confirmed the address, as the message said; approval stays the
    // administration's.
    assert.equal(await verified(people.imported), true);
    const signIn = await request("POST", "/api/auth/sign-in/email", {
      email: address("uvezena"),
      password,
    });
    assert.equal(signIn.status, 403);
    // The link is spent.
    const twice = await request("POST", "/api/auth/reset-password", {
      newPassword: `${password}x`,
      token,
    });
    assert.equal(twice.status, 400);

    // The unproven address confirms itself with the sign-in library's own link.
    assert.equal(await verified(people.unconfirmed), false);
    const confirm = new URL(mine().find((message) => message.to === address("potvrda")).url);
    const confirmed = await request("GET", `${confirm.pathname}${confirm.search}`);
    assert.equal(confirmed.status, 302);
    assert.equal(new URL(confirmed.headers.get("location"), baseURL).pathname, "/prijava");
    assert.equal(await verified(people.unconfirmed), true);
  });

  await t.test(
    "the administration hears of each waiting account once, ten minutes apart",
    async () => {
      const notes = [];
      let failing = false;
      const send = async (message) => {
        if (failing) throw new Error("fixture delivery failure");
        notes.push(message);
      };
      const round = () => deliverApprovalReviews(pool, baseURL, send);
      const named = (message) => message.names.filter((name) => ours.has(name));
      const back = (minutes) =>
        pool.query(
          `UPDATE approval_review_mail
            SET last_sent_at = last_sent_at - make_interval(mins => $1),
                attempt_at = attempt_at - make_interval(mins => $1)`,
          [minutes],
        );

      // Accounts of the earlier cases may wait too, and a message names twenty at most: the
      // first messages are read until nothing new is left, ten minutes apart.
      for (let index = 0; index < 20; index++) {
        const result = await round();
        assert.equal(result.failed, 0);
        if (!result.sent) break;
        await back(11);
      }
      assert.ok(notes.length >= 1);
      for (const note of notes) {
        // To the administration's confirmed address only, by name only.
        assert.equal(note.to, owner.user.email);
        assert.equal(note.kind, "approval-review");
        assert.equal(new URL(note.url).pathname, "/administracija");
        assert.equal(new URL(note.url).searchParams.get("odjeljak"), "odobrenja");
        assert.ok(note.names.length >= 1 && note.names.length <= 20);
        assert.ok(note.total >= note.names.length);
        assert.ok(!JSON.stringify(note.names).includes("@"));
      }
      // The two ready accounts of this case that a person made; never the one the import made,
      // the approved, the suspended, the unconfirmed or the erased.
      assert.deepEqual(notes.flatMap(named).sort(), ["Google Primjer", "Potvrda Primjer"]);
      const drained = notes.length;
      await back(11);
      assert.deepEqual(await round(), { sent: 0, failed: 0 });
      // Once sent, the next waits ten minutes.
      await pool.query("UPDATE approval_review_mail SET last_sent_at = now()");

      // Nothing new, nothing sent; something new within ten minutes waits.
      assert.deepEqual(await round(), { sent: 0, failed: 0 });
      const many = [];
      for (let index = 0; index < 21; index++)
        many.push(await account(`novi-${index}`, `Novi ${String(index).padStart(2, "0")} Primjer`));
      assert.deepEqual(await round(), { sent: 0, failed: 0 });
      assert.equal(notes.length, drained);

      // After ten minutes: the next twenty, oldest first; the last follows ten minutes later.
      await back(11);
      assert.deepEqual(await round(), { sent: 1, failed: 0 });
      assert.deepEqual(
        notes.at(-1).names,
        many.slice(0, 20).map((_, index) => `Novi ${String(index).padStart(2, "0")} Primjer`),
      );
      await back(11);
      assert.deepEqual(await round(), { sent: 1, failed: 0 });
      assert.deepEqual(notes.at(-1).names, ["Novi 20 Primjer"]);
      await back(11);
      assert.deepEqual(await round(), { sent: 0, failed: 0 });

      // A failed message names nobody; it rests at least ten minutes, then names the same
      // account.
      await account("kasni", "Kasni Primjer", { google: true });
      await back(11);
      failing = true;
      assert.deepEqual(await round(), { sent: 0, failed: 1 });
      failing = false;
      assert.deepEqual(await round(), { sent: 0, failed: 0 });
      await back(3);
      assert.deepEqual(await round(), { sent: 0, failed: 0 });
      await back(8);
      assert.deepEqual(await round(), { sent: 1, failed: 0 });
      assert.deepEqual(named(notes.at(-1)), ["Kasni Primjer"]);

      // A claim whose message went out but whose record was lost (the process stopped in
      // between) keeps the next message off for ten minutes, not one.
      await account("prekid", "Prekid Primjer", { google: true });
      await back(11);
      await pool.query(
        `UPDATE approval_review_mail SET attempt_at = now() - interval '2 minutes', failures = 0
          WHERE recipient_id=$1`,
        [owner.user.id],
      );
      const before = notes.length;
      assert.deepEqual(await round(), { sent: 0, failed: 0 });
      assert.equal(notes.length, before);
      await back(9);
      assert.deepEqual(await round(), { sent: 1, failed: 0 });
      assert.deepEqual(named(notes.at(-1)), ["Prekid Primjer"]);

      // What was named is recorded, so a restart repeats nothing.
      const recorded = (
        await pool.query(
          `SELECT count(*)::int AS n FROM approval_review_notice n JOIN auth_user u ON u.id=n.user_id
          WHERE n.recipient_id=$1 AND u.email LIKE $2`,
          [owner.user.id, `%@${domain}`],
        )
      ).rows[0].n;
      assert.equal(recorded, 2 + 21 + 1 + 1);
      await back(11);
      assert.deepEqual(await round(), { sent: 0, failed: 0 });
      const everyName = notes.flatMap(named);
      assert.equal(new Set(everyName).size, everyName.length);
      assert.ok(!everyName.includes("Uvezena Primjer"));
    },
  );

  // The made-up people stay out of the cases that follow: no link of theirs is left, and they
  // wait for nobody's decision.
  const ids = (
    await pool.query("SELECT id FROM auth_user WHERE email LIKE $1", [`%@${domain}`])
  ).rows.map((row) => row.id);
  await pool.query("DELETE FROM auth_verification WHERE value=ANY($1::text[])", [ids]);
  await pool.query(
    `UPDATE auth_user SET approval='suspended' WHERE id=ANY($1::text[]) AND erased_at IS NULL`,
    [ids],
  );
}
