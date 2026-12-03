import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createMessagingService } from "../../src/server/messaging/service.ts";
import {
  deliverNextNoticeMail,
  queueNotice,
  queueReviewNotice,
  recordSignInDevice,
} from "../../src/server/notice-mail.ts";
import { createSupportRequests } from "../../src/server/support-requests.ts";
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
  const drain = async () => {
    const sent = [];
    const results = [];
    for (let round = 0; round < 500; round++) {
      const result = await deliverNextNoticeMail(pool, baseURL, async (message) => {
        sent.push(message);
      });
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
      const returned = await directory.moderate(bound(owner), draft.id, {
        status: "draft",
        expectedVersion: sent.version,
        reason: "Dodaj tačnu adresu djelatnosti.",
      });
      const again = await directory.publish(holder.headers, draft.id, {
        expectedVersion: returned.version,
      });
      submitted = (await rows("business-submitted", holder.user.id)).filter(
        (row) => row.business_id === draft.id,
      );
      assert.equal(submitted.length, 2);
      business = await directory.moderate(bound(owner), draft.id, {
        status: "published",
        expectedVersion: again.version,
      });
      assert.equal(business.status, "published");
      const mails = (await drain()).filter((message) => message.to === holder.user.email);
      assert.deepEqual(
        mails.map((message) => message.kind),
        ["business-submitted", "business-returned", "business-submitted", "business-published"],
      );
      const back = mails.find((message) => message.kind === "business-returned");
      assert.equal(back.reason, "Dodaj tačnu adresu djelatnosti.");
      const out = mails.find((message) => message.kind === "business-published");
      assert.equal(out.url, `${baseURL}/djelatnosti/${draft.id}`);
      // The administration's own decision about its own business makes no mail.
      assert.equal((await rows("business-published", owner.user.id)).length, 0);
    });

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
      },
    );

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
      assert.equal(await recordSignInDevice(pool, fresh, edge), "first");
      assert.equal(await recordSignInDevice(pool, fresh, edge), "known");
      assert.equal(await recordSignInDevice(pool, fresh, "AhiBizz/1.0.0 (Android)"), "new");
      assert.equal(await recordSignInDevice(pool, fresh, "AhiBizz/1.0.0 (Android)"), "known");
      const [mail] = (await drain()).filter((message) => message.kind === "new-sign-in");
      assert.equal(mail.to, `${fresh}@notice-fixture.invalid`);
      assert.equal(mail.device, "Android · AhiBizz");
      // Closing the row forgets the device name.
      assert.equal((await rows("new-sign-in", fresh))[0].device_label, null);
      await queueNotice(pool, "password-changed", fresh, { deviceLabel: "Windows · Edge" });
      const [changed] = (await drain()).filter((message) => message.kind === "password-changed");
      assert.equal(changed.device, "Windows · Edge");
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
        assert.equal((await rows("new-message", holder.user.id)).length, 1);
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
      },
    );

    await t.test("a new review is told to the owner once, as the profile allows", async () => {
      const review = randomUUID();
      await pool.query(
        `INSERT INTO business_review(id,business_id,author_user_id,rating,body,version,visit_date)
         VALUES($1,$2,$3,4,$4,1,current_date)`,
        [
          review,
          business.id,
          writer.user.id,
          "Ljubazno osoblje, uredan prostor i brza usluga. Doći ćemo ponovo.",
        ],
      );
      await queueReviewNotice(pool, review);
      await queueReviewNotice(pool, review);
      assert.equal(
        (await rows("new-review", holder.user.id)).filter((row) => row.review_id === review).length,
        1,
      );
      const [mail] = (await drain()).filter((message) => message.kind === "new-review");
      assert.equal(mail.to, holder.user.email);
      assert.equal(mail.rating, 4);
      assert.ok(mail.text.startsWith("Ljubazno osoblje"));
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
  } finally {
    await pool.query("UPDATE auth_user SET founder=false WHERE id=$1", [holder.user.id]);
    if (founder) await pool.query("UPDATE auth_user SET founder=true WHERE id=$1", [founder]);
  }
}
