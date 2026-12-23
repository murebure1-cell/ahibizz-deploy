import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createAccountBlocksService } from "../../src/server/account-blocks.ts";
import { readLog } from "../../src/server/admin/log.ts";
import { emailContent } from "../../src/server/auth/mail.ts";
import { readHeldEvents } from "../../src/server/billing/admin.ts";
import { createMessagingService } from "../../src/server/messaging/service.ts";
import {
  deliverNextNoticeMail,
  queueNotice,
  queueReviewNotice,
  recordSignInDevice,
} from "../../src/server/notice-mail.ts";
import { createSupportRequests } from "../../src/server/support-requests.ts";
import {
  readFaults,
  recordFault,
  tellProblems,
  watchPool,
  writeFaults,
} from "../../src/server/system-log.ts";
import { createVerificationService } from "../../src/server/verification.ts";

/**
 * The members' notices of migration 0077 against a real database: each event queues exactly one
 * row, a repeat queues none, the e-mail switches are respected and a busy conversation makes one
 * mail per unread streak. Mail goes to an in-memory sink only. Runs before the administration is
 * separated, while `owner` still holds the administrator's role.
 */
export async function testNoticeMail(
  t,
  { auth, accounts, pool, owner, member, other, directory, create, baseURL },
) {
  const bound = (actor) => {
    const headers = new Headers(actor.headers);
    headers.set("X-AhiBizz-Account-ID", actor.user.id);
    return headers;
  };
  // The app is open in these cases unless one says otherwise.
  const drain = async (closed = false) => {
    const sent = [];
    const results = [];
    const collect = async (message) => {
      sent.push(message);
    };
    for (let round = 0; round < 500; round++) {
      const result = await deliverNextNoticeMail(pool, baseURL, collect, closed);
      if (result === "idle") break;
      results.push(result);
    }
    assert.ok(!results.includes("failed"));
    return sent;
  };
  const rows = async (kind, recipient) =>
    (
      await pool.query(
        `SELECT * FROM account_notice_mail WHERE kind=$1 AND recipient_user_id=$2
         ORDER BY created_at, id`,
        [kind, recipient],
      )
    ).rows;
  const due = () =>
    pool.query(
      "UPDATE account_notice_mail SET next_attempt_at=now() WHERE accepted_at IS NULL AND skipped_at IS NULL",
    );
  // Whatever earlier cases queued is sent first, so this case counts only its own.
  await due();
  await drain();

  // The business owner needs room for one more business: the founder mark lifts the limit.
  const founder = (await pool.query("SELECT id FROM auth_user WHERE founder")).rows[0]?.id ?? null;
  const holder = member;
  const writer = other;
  if (founder !== holder.user.id) {
    if (founder) await pool.query("UPDATE auth_user SET founder=false WHERE id=$1", [founder]);
    await pool.query("UPDATE auth_user SET founder=true WHERE id=$1", [holder.user.id]);
  }
  try {
    let business;
    await t.test("a business sent, returned and published tells its owner each time", async () => {
      const draft = await create(holder, `Obavijest ${randomUUID().slice(0, 8)}`);
      const sent = await directory.publish(holder.headers, draft.id, {
        expectedVersion: draft.version,
      });
      assert.equal(sent.status, "pending");
      // Asking again changes nothing and queues nothing.
      await directory.publish(holder.headers, draft.id, { expectedVersion: sent.version });
      let submitted = (await rows("business-submitted", holder.user.id)).filter(
        (row) => row.business_id === draft.id,
      );
      assert.deepEqual(
        submitted.map((row) => row.business_version),
        [sent.version],
      );
      const delivered = await drain();
      const returned = await directory.moderate(bound(owner), draft.id, {
        status: "draft",
        expectedVersion: sent.version,
        reason: "Dodaj tačnu adresu djelatnosti.",
      });
      const { rows: log } = await readLog(pool, { show: "odluke", q: "", page: 1 });
      assert.deepEqual(
        [log[0].what, log[0].subject],
        ["Djelatnost vraćena na dopunu", `${draft.title}: Dodaj tačnu adresu djelatnosti.`],
      );
      delivered.push(...(await drain()));
      const again = await directory.publish(holder.headers, draft.id, {
        expectedVersion: returned.version,
      });
      submitted = (await rows("business-submitted", holder.user.id)).filter(
        (row) => row.business_id === draft.id,
      );
      assert.equal(submitted.length, 2);
      delivered.push(...(await drain()));
      business = await directory.moderate(bound(owner), draft.id, {
        status: "published",
        expectedVersion: again.version,
      });
      assert.equal(business.status, "published");
      delivered.push(...(await drain()));
      // The holder is a founder here, so she is also told as the administration (0110).
      const mails = delivered.filter(
        (message) => message.to === holder.user.email && message.kind !== "admin-waiting",
      );
      assert.deepEqual(
        mails.map((message) => message.kind),
        ["business-submitted", "business-returned", "business-submitted", "business-published"],
      );
      // The administration got a bell row and a mail each time the business waited (0110).
      const waitingMails = delivered.filter(
        (message) => message.to === owner.user.email && message.kind === "admin-waiting",
      );
      assert.equal(waitingMails.length, 2);
      assert.equal(waitingMails[0].what, "business");
      assert.equal(waitingMails[0].url, `${baseURL}/administracija?odjeljak=pregled`);
      const bell = await pool.query(
        "SELECT kind,action FROM account_activity WHERE recipient_id=$1 AND subject_id=$2 ORDER BY created_at",
        [owner.user.id, draft.id],
      );
      assert.deepEqual(
        bell.rows.map((row) => `${row.kind}:${row.action}`),
        ["admin:business", "admin:business"],
      );
      // The owner's bell says the business was returned and then published.
      const told = await pool.query(
        "SELECT action FROM account_activity WHERE recipient_id=$1 AND kind='business' AND subject_id=$2 ORDER BY created_at",
        [holder.user.id, draft.id],
      );
      assert.deepEqual(
        told.rows.map((row) => row.action),
        ["returned", "published"],
      );
      const back = mails.find((message) => message.kind === "business-returned");
      assert.equal(back.reason, "Dodaj tačnu adresu djelatnosti.");
      const out = mails.find((message) => message.kind === "business-published");
      assert.equal(out.url, `${baseURL}/djelatnosti/${draft.id}`);
      // The administration's own decision about its own business makes no mail.
      assert.equal((await rows("business-published", owner.user.id)).length, 0);
    });

    await t.test(
      "hidden, restored or deleted by the administration: her mail says so",
      async () => {
        let item = await create(holder, `Uklanjanje ${randomUUID().slice(0, 8)}`);
        await drain();
        const told = [];
        for (const action of ["archive", "recover", "remove"]) {
          const next = await directory[action](bound(owner), item.id, {
            expectedVersion: item.version,
          });
          const mails = (await drain()).filter(
            (message) => message.kind === "business-by-administration",
          );
          told.push(...mails.map(({ to, what, business: title }) => [to, what, title]));
          if (action !== "remove") item = next;
        }
        const { title } = item;
        assert.deepEqual(told, [
          [holder.user.email, "archive", title],
          [holder.user.email, "recover", title],
          [holder.user.email, "remove", title],
        ]);
        const { rows: log } = await readLog(pool, { show: "odluke", q: "", page: 1 });
        assert.deepEqual(
          [log[0].what, log[0].subject, log[0].href],
          ["Djelatnost izbrisana", title, null],
        );
      },
    );

    await t.test(
      "a Reel waiting and then decided tells the administration and its sender",
      async () => {
        const reel = randomUUID();
        await pool.query(
          `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,has_poster)
         VALUES($1,$2,$3,'Zimski meni','uploading',32,false)`,
          [reel, business.id, holder.user.id],
        );
        await pool.query("UPDATE business_reel SET status='pending',duration_ms=3000 WHERE id=$1", [
          reel,
        ]);
        const waiting = (await drain()).filter(
          (message) => message.kind === "admin-waiting" && message.what === "reel",
        );
        assert.ok(waiting.some((message) => message.to === owner.user.email));
        assert.equal(waiting[0].subject, "Zimski meni");
        assert.equal(waiting[0].url, `${baseURL}/administracija/reels`);
        await pool.query(
          "UPDATE business_reel SET status='published',reviewed_at=clock_timestamp(),published_at=clock_timestamp() WHERE id=$1",
          [reel],
        );
        const bell = await pool.query(
          "SELECT kind,action FROM account_activity WHERE recipient_id=$1 AND subject_id=$2 AND kind='reel'",
          [holder.user.id, reel],
        );
        assert.deepEqual(bell.rows, [{ kind: "reel", action: "published" }]);
        const decided = (await drain()).filter((message) => message.kind === "reel-decided");
        assert.deepEqual(
          decided.map((message) => [message.to, message.published, message.title]),
          [[holder.user.email, true, "Zimski meni"]],
        );
      },
    );

    await t.test("a held payment and a fault of the server reach the administration", async () => {
      const event = (
        await pool.query(
          `INSERT INTO billing_webhook_inbox(mode,event_id,event_type,event_at,body,body_sha256)
           VALUES('test',$1,'payment.succeeded',now(),'{}',$2) RETURNING id`,
          [`evt_${randomUUID().slice(0, 8)}`, "0".repeat(64)],
        )
      ).rows[0].id;
      const hold = () =>
        pool.query(
          "UPDATE billing_webhook_inbox SET status='held',outcome='amount_mismatch' WHERE id=$1",
          [event],
        );
      const told = async (what) =>
        (await drain()).filter(
          (message) =>
            message.kind === "admin-waiting" &&
            message.what === what &&
            message.to === owner.user.email,
        );
      await hold();
      const [payment, ...more] = await told("payment");
      assert.equal(more.length, 0);
      assert.equal(payment.subject, "iznos se ne slaže");
      assert.equal(payment.business, null);
      assert.equal(payment.url, `${baseURL}/administracija?odjeljak=uplate`);
      // It waits until somebody deals with it, and only then goes away.
      const held = async () =>
        (await readHeldEvents(pool, "test")).find((item) => item.inboxId === event);
      assert.equal((await held())?.outcome, "amount_mismatch");
      await pool.query(
        "UPDATE billing_webhook_inbox SET resolved_at=now(),resolved_by=$2,resolution_note='Vraćeno.' WHERE id=$1",
        [event, owner.user.id],
      );
      assert.equal(await held(), undefined);
      // The same fault is told once a day, also after a restart, which forgets what it told.
      const problem = { key: "mail", title: "Slanje emailova", detail: "Ne radi" };
      const day = Date.parse("2026-12-23T10:00:00Z");
      await tellProblems(pool, [problem], day);
      await tellProblems(pool, [problem], day);
      assert.equal((await told("problem")).length, 1);
      await tellProblems(pool, [problem], day + 86_400_000);
      assert.equal((await told("problem")).length, 1);
      // Faults add up in one row each.
      const place = `Proba ${randomUUID().slice(0, 8)}`;
      recordFault("server", place, "Error 55P03");
      recordFault("server", place, "Error 55P03");
      await writeFaults(pool);
      recordFault("server", place, "Error 55P03");
      // Longer than a row may hold, and cut in the middle of a character of two halves.
      recordFault("app", place, `${"a".repeat(239)}${"🙂".repeat(9)}`, "1.1.0");
      await writeFaults(pool);
      assert.deepEqual(
        (await readFaults(pool))
          .filter((fault) => fault.place === place)
          .map((fault) => [fault.source, fault.seen, [...fault.cause].length])
          .sort(),
        [
          ["app", 1, 240],
          ["server", 3, 11],
        ],
      );
      await pool.query("DELETE FROM system_error WHERE place=$1", [place]);
      // A statement the database cannot run leaves its reason, whoever catches the error; a rule
      // that refuses somebody's action does not.
      const watched = watchPool(new pool.constructor(pool.options));
      const mark = `proba_${randomUUID().slice(0, 8)}`;
      await assert.rejects(watched.query(`SELECT 1\n  FROM ${mark} WHERE id=$1`, ["pero"]));
      await assert.rejects(
        watched.query(`INSERT INTO auth_user(id,name,email) /* ${mark} */ VALUES($1,'x','x')`, [
          owner.user.id,
        ]),
      );
      await watched.end();
      await writeFaults(pool);
      assert.deepEqual(
        (await readFaults(pool))
          .filter((fault) => fault.place.includes(mark))
          .map((fault) => [fault.place, fault.cause]),
        [[`SELECT 1 FROM ${mark} WHERE id=$1`, `error 42P01 relation "${mark}" does not exist`]],
      );
      await pool.query("DELETE FROM system_error WHERE place LIKE '%proba_%'");
    });

    await t.test("publication closes earlier submission and return notices", async () => {
      const draft = await create(holder, `Brzi pregled ${randomUUID().slice(0, 8)}`);
      const first = await directory.publish(holder.headers, draft.id, {
        expectedVersion: draft.version,
      });
      const returned = await directory.moderate(bound(owner), draft.id, {
        status: "draft",
        expectedVersion: first.version,
        reason: "Dopuni adresu.",
      });
      const second = await directory.publish(holder.headers, draft.id, {
        expectedVersion: returned.version,
      });
      await directory.moderate(bound(owner), draft.id, {
        status: "published",
        expectedVersion: second.version,
      });
      const mails = (await drain()).filter((message) => message.to === holder.user.email);
      assert.deepEqual(
        mails.map((message) => message.kind),
        ["business-published"],
      );
      const stale = [
        ...(await rows("business-returned", holder.user.id)),
        ...(await rows("business-submitted", holder.user.id)),
      ].filter((row) => row.business_id === draft.id);
      assert.equal(stale.length, 3);
      assert.ok(stale.every((row) => row.skipped_at && !row.accepted_at));
    });

    await t.test(
      "only the current submission is sent, including after an unrelated edit",
      async () => {
        const draft = await create(holder, `Dopuna ${randomUUID().slice(0, 8)}`);
        const first = await directory.publish(holder.headers, draft.id, {
          expectedVersion: draft.version,
        });
        const returned = await directory.moderate(bound(owner), draft.id, {
          status: "draft",
          expectedVersion: first.version,
          reason: "Dopuni adresu.",
        });
        const second = await directory.publish(holder.headers, draft.id, {
          expectedVersion: returned.version,
        });
        const edit = await directory.update(holder.headers, draft.id, {
          expectedVersion: second.version,
          description: "Dopunjen opis djelatnosti dok se pregled čeka.",
        });
        assert.ok(edit.version > second.version);
        const mails = (await drain()).filter((message) => message.kind === "business-submitted");
        const submissions = (await rows("business-submitted", holder.user.id)).filter(
          (row) => row.business_id === draft.id,
        );
        assert.equal(submissions.length, 2);
        assert.ok(submissions.find((row) => row.business_version === first.version).skipped_at);
        const current = submissions.find((row) => row.business_version === second.version);
        assert.ok(current.accepted_at);
        assert.deepEqual(
          mails.map((mail) => mail.mailId),
          [current.id],
        );
      },
    );

    await t.test(
      "a support request is acknowledged once, with the person's own question",
      async () => {
        const support = createSupportRequests(auth, pool);
        const reference = `ostalo--${randomUUID()}`;
        await support.submit(bound(writer), "help", reference, "Kako da dodam drugu djelatnost?");
        await support.submit(bound(writer), "help", reference, "Kako da dodam drugu djelatnost?");
        assert.equal((await rows("support-received", writer.user.id)).length, 1);
        const [mail] = (await drain()).filter((message) => message.kind === "support-received");
        assert.equal(mail.to, writer.user.email);
        assert.equal(mail.question, "Kako da dodam drugu djelatnost?");
        // The administration's answer goes out in its own e-mail (0134).
        const [request] = (await support.pending(owner.headers, 0)).requests.filter(
          (row) => row.reference === reference,
        );
        await support.answer(bound(owner), request.id, "Iz Mojih djelatnosti.");
        const [answered] = (await drain()).filter((message) => message.kind === "support-answered");
        assert.equal(answered.to, writer.user.email);
        assert.equal(answered.question, "Kako da dodam drugu djelatnost?");
        assert.equal(answered.answer, "Iz Mojih djelatnosti.");
      },
    );

    await t.test("a later unread message gets its own ten-minute delay and timestamp", async () => {
      const messaging = createMessagingService({ accounts, auth, pool });
      const { threadId } = await messaging.open(
        bound(writer),
        { kind: "business", targetId: business.id },
        randomUUID(),
      );
      const say = (body) => messaging.send(bound(writer), threadId, { body }, randomUUID());
      const read = (sequence) =>
        messaging.markRead(bound(holder), threadId, { throughSequence: sequence });
      const mailFor = async (sequence) =>
        (await rows("new-message", holder.user.id)).find(
          (row) => row.thread_id === threadId && row.message_sequence === sequence,
        );
      const last = await pool.query("SELECT latest_sequence FROM message_thread WHERE id=$1", [
        threadId,
      ]);
      await read(last.rows[0].latest_sequence);
      for (const partialRead of [false, true]) {
        const a = await say("Prva poruka");
        await due();
        if (!partialRead) await read(a.sequence);
        const b = await say("Kasnija poruka");
        if (partialRead) await read(a.sequence);
        const obsolete = await mailFor(a.sequence);
        assert.ok(obsolete.skipped_at);
        assert.equal(obsolete.accepted_at, null);
        const waiting = await mailFor(b.sequence);
        const { rows: messages } = await pool.query(
          "SELECT created_at FROM message_message WHERE id=$1",
          [b.messageId],
        );
        const received = messages[0].created_at;
        assert.ok(waiting.next_attempt_at.getTime() >= received.getTime() + 10 * 60_000);
        if (partialRead)
          assert.equal(waiting.next_attempt_at.getTime(), received.getTime() + 10 * 60_000);
        assert.equal((await drain()).filter((mail) => mail.kind === "new-message").length, 0);
        await due();
        const notified = (await drain()).filter((mail) => mail.kind === "new-message");
        assert.deepEqual(
          notified.map((mail) => [mail.mailId, mail.at]),
          [[waiting.id, received.toISOString()]],
        );
        const c = await say("Isti niz nepročitanih poruka");
        await due();
        assert.equal((await drain()).filter((mail) => mail.kind === "new-message").length, 0);
        await read(c.sequence);
      }
    });

    await t.test("message notices follow a block, its removal and a new block", async () => {
      const messaging = createMessagingService({ accounts, auth, pool });
      const blocks = createAccountBlocksService(auth, pool);
      const recipient = bound(holder);
      const { threadId } = await messaging.open(
        bound(writer),
        { kind: "business", targetId: business.id },
        randomUUID(),
      );
      const set = async (blocked) => {
        const state = await blocks.state(recipient, writer.user.id);
        await blocks.set(recipient, writer.user.id, blocked, state.version);
      };
      try {
        for (const blockedAtDelivery of [true, false, true]) {
          await set(false);
          const message = await messaging.send(
            bound(writer),
            threadId,
            { body: "Nova poruka" },
            randomUUID(),
          );
          await set(blockedAtDelivery);
          await due();
          const sent = (await drain()).filter((mail) => mail.kind === "new-message");
          assert.deepEqual(
            sent.map((mail) => mail.to),
            blockedAtDelivery ? [] : [holder.user.email],
          );
          await messaging.markRead(recipient, threadId, { throughSequence: message.sequence });
        }
      } finally {
        await set(false);
      }
    });

    await t.test("a registration turned down is told only at a confirmed address", async () => {
      const make = async (verified) => {
        const id = randomUUID();
        await pool.query(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
           VALUES($1,'Odbijena Primjer',$2,$3,'member','pending')`,
          [id, `${id}@notice-fixture.invalid`, verified],
        );
        await accounts.decide(bound(owner), id, { approval: "suspended", expected: "pending" });
        return id;
      };
      const confirmed = await make(true);
      const unconfirmed = await make(false);
      assert.equal((await rows("account-rejected", confirmed)).length, 1);
      assert.equal((await rows("account-rejected", unconfirmed)).length, 0);
      const mails = (await drain()).filter((message) => message.kind === "account-rejected");
      assert.deepEqual(
        mails.map((message) => message.to),
        [`${confirmed}@notice-fixture.invalid`],
      );
    });

    await t.test("a verification decision is told to the person", async () => {
      const verification = createVerificationService({ auth, pool });
      const state = await verification.read(bound(owner), "person", holder.user.id);
      await verification.decide(bound(owner), "person", holder.user.id, {
        verified: !state.verified,
        expectedVersion: state.version,
        reason: "Provjereno u razgovoru.",
      });
      const [mail] = (await drain()).filter((message) => message.kind === "verification-result");
      assert.equal(mail.to, holder.user.email);
      assert.equal(mail.verified, !state.verified);
    });

    await t.test("a sign-in is told only from a device the account has not used", async () => {
      const edge =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0";
      const fresh = randomUUID();
      await pool.query(
        `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
         VALUES($1,'Uredjaj Primjer',$2,true,'member','approved')`,
        [fresh, `${fresh}@notice-fixture.invalid`],
      );
      const android = "AhiBizz/1.0.0 (Android)";
      const results = await Promise.all([
        recordSignInDevice(pool, fresh, edge),
        recordSignInDevice(pool, fresh, android),
      ]);
      assert.deepEqual([...results].sort(), ["first", "new"]);
      assert.equal(await recordSignInDevice(pool, fresh, edge), "known");
      assert.equal(await recordSignInDevice(pool, fresh, android), "known");
      const mails = (await drain()).filter((message) => message.kind === "new-sign-in");
      assert.equal(mails.length, 1);
      const [mail] = mails;
      assert.equal(mail.to, `${fresh}@notice-fixture.invalid`);
      assert.equal(mail.device, results[0] === "new" ? "Windows · Edge" : "Android · AhiBizz");
      // Closing the row forgets the device name.
      assert.equal((await rows("new-sign-in", fresh))[0].device_label, null);
      await queueNotice(pool, "password-changed", fresh, { deviceLabel: "Windows · Edge" });
      const [changed] = (await drain()).filter((message) => message.kind === "password-changed");
      assert.equal(changed.device, "Windows · Edge");
      // Only the isolated schema rejects this notice. The known device must roll back with it.
      await pool.query(`ALTER TABLE account_notice_mail ADD CONSTRAINT fixture_reject_device
        CHECK (device_label IS DISTINCT FROM 'iPad · Safari') NOT VALID`);
      try {
        await assert.rejects(recordSignInDevice(pool, fresh, "iPad Safari/605"));
      } finally {
        await pool.query("ALTER TABLE account_notice_mail DROP CONSTRAINT fixture_reject_device");
      }
      assert.equal(await recordSignInDevice(pool, fresh, "iPad Safari/605"), "new");
      const recovered = (await drain()).filter((message) => message.kind === "new-sign-in");
      assert.deepEqual(
        recovered.map((message) => message.device),
        ["iPad · Safari"],
      );
    });

    await t.test(
      "a busy conversation makes one mail per unread streak, never its text",
      async () => {
        const messaging = createMessagingService({ accounts, auth, pool });
        const thread = await messaging.open(
          bound(writer),
          { kind: "business", targetId: business.id },
          randomUUID(),
        );
        const say = (body) =>
          messaging.send(bound(writer), thread.threadId, { body }, randomUUID());
        await say("Tajna poruka broj jedan");
        await say("Tajna poruka broj dva");
        await say("Tajna poruka broj tri");
        const waiting = (await rows("new-message", holder.user.id)).filter(
          (row) => row.thread_id === thread.threadId && !row.accepted_at && !row.skipped_at,
        );
        assert.equal(waiting.length, 1);
        // It waits for the person to read it in the app first.
        assert.equal((await drain()).filter((m) => m.kind === "new-message").length, 0);
        await due();
        let mails = (await drain()).filter((message) => message.kind === "new-message");
        assert.equal(mails.length, 1);
        assert.equal(mails[0].to, holder.user.email);
        assert.ok(!JSON.stringify(mails[0]).includes("Tajna poruka"));
        // Nothing read since: another message makes no second mail.
        const fourth = await say("Tajna poruka broj četiri");
        await due();
        assert.equal((await drain()).filter((m) => m.kind === "new-message").length, 0);
        // She reads it all; the next message starts a new streak and is told once.
        await messaging.markRead(bound(holder), thread.threadId, {
          throughSequence: fourth.sequence,
        });
        await say("Tajna poruka broj pet");
        await due();
        mails = (await drain()).filter((message) => message.kind === "new-message");
        assert.equal(mails.length, 1);
        // Read in the app before the mail is due: no mail.
        const sixth = await say("Tajna poruka broj šest");
        await messaging.markRead(bound(holder), thread.threadId, {
          throughSequence: sixth.sequence,
        });
        await due();
        assert.equal((await drain()).filter((m) => m.kind === "new-message").length, 0);
        // With the e-mail switch off nothing goes.
        await pool.query(
          `INSERT INTO auth_account_preferences(user_id,email_messages) VALUES($1,false)
         ON CONFLICT (user_id) DO UPDATE SET email_messages=false`,
          [holder.user.id],
        );
        await say("Tajna poruka broj sedam");
        await due();
        assert.equal((await drain()).filter((m) => m.kind === "new-message").length, 0);
        await pool.query(
          "UPDATE auth_account_preferences SET email_messages=true WHERE user_id=$1",
          [holder.user.id],
        );
        const eighth = await say("Poruka nakon uključivanja obavijesti");
        const queued = (await rows("new-message", holder.user.id)).find(
          (row) => row.thread_id === thread.threadId && row.message_sequence === eighth.sequence,
        );
        await pool.query(
          "UPDATE account_notice_mail SET failures=38,next_attempt_at=now() WHERE id=$1",
          [queued.id],
        );
        const refuse = async () => {
          throw new Error("Fixture mail sink unavailable.");
        };
        assert.equal(await deliverNextNoticeMail(pool, baseURL, refuse, false), "failed");
        const retry = (await rows("new-message", holder.user.id)).find(
          (row) => row.id === queued.id,
        );
        assert.equal(retry.failures, 39);
        assert.equal(retry.skipped_at, null);
        await due();
        assert.equal(await deliverNextNoticeMail(pool, baseURL, refuse, false), "failed");
        const closed = (await rows("new-message", holder.user.id)).find(
          (row) => row.id === queued.id,
        );
        assert.equal(closed.failures, 40);
        assert.ok(closed.skipped_at);
        assert.equal(closed.accepted_at, null);
        await messaging.markRead(bound(holder), thread.threadId, {
          throughSequence: eighth.sequence,
        });
        await say("Nova poruka nakon neuspjelih pokušaja");
        await due();
        assert.equal((await drain()).filter((m) => m.kind === "new-message").length, 1);
      },
    );

    await t.test("a new review is told to the owner once, as the profile allows", async () => {
      const review = randomUUID();
      const reviewer = randomUUID();
      const address = `${reviewer}@notice-fixture.invalid`;
      await pool.query(
        `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
         VALUES($1,$2,$3,true,'member','approved')`,
        [reviewer, `${address} Prezime`, address],
      );
      await pool.query(
        `INSERT INTO business_review(id,business_id,author_user_id,rating,body,version,visit_date)
         VALUES($1,$2,$3,4,$4,1,current_date)`,
        [
          review,
          business.id,
          reviewer,
          "Ljubazno osoblje, uredan prostor i brza usluga. Doći ćemo ponovo.",
        ],
      );
      await queueReviewNotice(pool, review);
      await queueReviewNotice(pool, review);
      assert.equal(
        (await rows("new-review", holder.user.id)).filter((row) => row.review_id === review).length,
        1,
      );
      // The bell and the phone are told with the e-mail, once too.
      const bell = await pool.query(
        "SELECT recipient_id,action,owner_side FROM account_activity WHERE kind='review' AND subject_id=$1",
        [review],
      );
      assert.deepEqual(bell.rows, [
        { recipient_id: holder.user.id, action: "review", owner_side: true },
      ]);
      const [mail] = (await drain()).filter((message) => message.kind === "new-review");
      assert.equal(mail.to, holder.user.email);
      assert.equal(mail.rating, 4);
      assert.ok(mail.text.startsWith("Ljubazno osoblje"));
      assert.equal(mail.author, "Korisnik AhiBizza");
      const rendered = emailContent(mail);
      for (const part of [rendered.subject, rendered.text, rendered.html])
        assert.ok(!part.includes(address));
      // With the switch off the next review makes no mail.
      await pool.query(
        `INSERT INTO auth_account_preferences(user_id,email_reviews) VALUES($1,false)
         ON CONFLICT (user_id) DO UPDATE SET email_reviews=false`,
        [holder.user.id],
      );
      const second = randomUUID();
      await pool.query(
        `INSERT INTO business_review(id,business_id,author_user_id,rating,body,version,visit_date)
         VALUES($1,$2,$3,5,$4,1,current_date)`,
        [
          second,
          business.id,
          owner.user.id,
          "Odlična usluga i ljubazni ljudi, sve preporuke svima.",
        ],
      );
      await queueReviewNotice(pool, second);
      assert.equal((await drain()).filter((m) => m.kind === "new-review").length, 0);
      await pool.query("UPDATE auth_account_preferences SET email_reviews=true WHERE user_id=$1", [
        holder.user.id,
      ]);
    });

    await t.test(
      "while the app is closed members' notices wait, except the two security notices",
      async () => {
        const support = createSupportRequests(auth, pool);
        const person = randomUUID();
        const address = `${person}@notice-fixture.invalid`;
        await pool.query(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
           VALUES($1,'Zatvoreno Primjer',$2,true,'member','approved')`,
          [person, address],
        );
        const account = async (id) =>
          (await pool.query("SELECT email, role, founder FROM auth_user WHERE id=$1", [id]))
            .rows[0];
        const administration = await account(owner.user.id);
        assert.equal(administration.role, "owner");
        assert.deepEqual(
          [(await account(writer.user.id)).role, (await account(writer.user.id)).founder],
          ["member", false],
        );
        // An ordinary notice for a member and the same one for the administration.
        await support.submit(bound(writer), "help", `ostalo--${randomUUID()}`, "Kada se otvara?");
        await support.submit(bound(owner), "help", `ostalo--${randomUUID()}`, "Proba podrške.");
        const held = async () =>
          (
            await pool.query(
              `SELECT count(*)::int AS n FROM account_notice_mail WHERE recipient_user_id=$1
                 AND kind='support-received' AND accepted_at IS NULL AND skipped_at IS NULL
                 AND claim_id IS NULL AND failures=0`,
              [writer.user.id],
            )
          ).rows[0].n;
        const received = (messages) =>
          messages
            .filter((message) => message.kind === "support-received")
            .map((message) => message.to);
        assert.equal(await held(), 1);
        assert.deepEqual(received(await drain(true)), [administration.email]);
        // Held, not closed: the row keeps its place, unclaimed and with no failure.
        assert.equal(await held(), 1);
        // The founder's personal account is the administration too.
        const review = randomUUID();
        await pool.query(
          `INSERT INTO business_review(id,business_id,author_user_id,rating,body,version,visit_date)
           VALUES($1,$2,$3,5,$4,1,current_date)`,
          [review, business.id, person, "Uredno, brzo i ljubazno. Preporuka svima koji traže."],
        );
        await queueReviewNotice(pool, review);
        const closedMails = await drain(true);
        assert.deepEqual(
          closedMails
            .filter((message) => message.kind !== "admin-waiting")
            .map((message) => [message.kind, message.to]),
          [["new-review", holder.user.email]],
        );
        // The new review is told to the administration too, also while closed (0110).
        assert.deepEqual(
          closedMails
            .filter((message) => message.kind === "admin-waiting")
            .map((message) => [message.what, message.to])
            .sort(),
          [
            ["review", administration.email],
            ["review", holder.user.email],
          ].sort(),
        );
        assert.equal(await held(), 1);
        // A changed password and a new device are told to a member at once, closed or not.
        await queueNotice(pool, "password-changed", person, { deviceLabel: "Windows · Edge" });
        await queueNotice(pool, "new-sign-in", person, { deviceLabel: "Android · AhiBizz" });
        const security = (await drain(true))
          .map((message) => [message.kind, message.to, message.device])
          .sort(([a], [b]) => a.localeCompare(b));
        assert.deepEqual(security, [
          ["new-sign-in", address, "Android · AhiBizz"],
          ["password-changed", address, "Windows · Edge"],
        ]);
        assert.equal(await held(), 1);
        // Once the app is open the same queue sends what waited, once.
        assert.deepEqual(received(await drain()), [writer.user.email]);
        assert.equal(await held(), 0);
        assert.deepEqual(await drain(), []);
      },
    );
  } finally {
    await pool.query("UPDATE auth_user SET founder=false WHERE id=$1", [holder.user.id]);
    if (founder) await pool.query("UPDATE auth_user SET founder=true WHERE id=$1", [founder]);
  }
}
