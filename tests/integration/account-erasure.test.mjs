import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { hashPassword } from "better-auth/crypto";
import { Pool } from "pg";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { createAccountErasure } from "../../src/server/account-erasure.ts";
import { createAccountService, createAuthService } from "../../src/server/auth/index.ts";
import { createMessagingService } from "../../src/server/messaging/service.ts";
import { deliverNextNoticeMail } from "../../src/server/notice-mail.ts";
import { createSupportRequests } from "../../src/server/support-requests.ts";
import { integrationConfiguration } from "./postgres.test.mjs";

const baseURL = "https://erasure-ci.ahibizz.invalid";
const password = "Erasure-only-fixture-810!";
const authHeaders = new Headers({ origin: baseURL, "user-agent": "Account erasure fixture" });
const deny = (status, code) => (failure) =>
  failure.status === status && (code === undefined || failure.code === code);

test("role-bound erasure deletes private data and preserves closed financial records", {
  timeout: 60000,
}, async (t) => {
  const config = integrationConfiguration(process.env);
  const schema = `ci_erasure_${randomBytes(10).toString("hex")}`;
  assert.match(schema, /^ci_erasure_[a-f0-9]{20}$/);
  const db = new Pool({ ...config, max: 1 });
  let pool;
  try {
    assert.deepEqual(
      (await db.query("SELECT current_database() AS db,current_user AS role")).rows,
      [{ db: "ahibizz_ci", role: "ahibizz_ci" }],
    );
    await db.query(`CREATE SCHEMA "${schema}"`);
    pool = new Pool({ ...config, options: `-c search_path=${schema}` });
    assert.equal((await pool.query("SELECT current_schema() AS name")).rows[0].name, schema);
    const migrations = await loadMigrations();
    assert.ok(migrations.some((migration) => migration.version === "0051_account_erasure.sql"));
    await runMigrations({ pool, migrations });
    const auth = createAuthService({
      pool,
      baseURL,
      production: true,
      secret: `isolated-erasure-${randomBytes(32).toString("hex")}`,
      sendEmail: () => {
        throw Error("Unexpected external email in account erasure fixture");
      },
    });
    const accounts = createAccountService({ auth, pool });
    const support = createSupportRequests(auth, pool);
    const erase = createAccountErasure(auth, pool);
    const messages = createMessagingService({ accounts, auth, pool });
    const hashed = await hashPassword(password);
    async function fixture(name, role) {
      const id = randomUUID(),
        email = `${id}@erasure-ci.invalid`;
      await pool.query(
        `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
         VALUES($1,$2,$3,true,$4,'approved')`,
        [id, name, email, role],
      );
      await pool.query(
        `INSERT INTO auth_account(id,"accountId","providerId","userId",password)
         VALUES($1,$2,'credential',$2,$3)`,
        [randomUUID(), id, hashed],
      );
      const signed = await auth.api.signInEmail({
        headers: authHeaders,
        body: { email, password },
        asResponse: true,
      });
      assert.equal(signed.status, 200);
      const headers = new Headers(authHeaders);
      headers.set(
        "cookie",
        signed.headers
          .getSetCookie()
          .map((line) => line.split(";")[0])
          .join("; "),
      );
      headers.set("X-AhiBizz-Account-ID", id);
      const session = await auth.api.getSession({ headers });
      assert.equal(session.user.id, id);
      return { id, email, headers, session: session.session };
    }
    const operator = await fixture("Operator fixture", "owner");
    const subject = await fixture("Osoba za brisanje", "member");
    const peer = await fixture("Drugi korisnik", "member");
    async function deletionRequest(user) {
      await support.submit(user.headers, "deletion", "", "");
      const queue = await support.pending(operator.headers, 0);
      return queue.requests.find((item) => item.subject === "deletion" && item.email === user.email)
        .id;
    }
    const request = await deletionRequest(subject);
    const ownerRequest = await deletionRequest(operator);
    const category = randomUUID(),
      listing = randomUUID(),
      otherListing = randomUUID();

    await t.test("confirm the exact request and reject wrong accounts", async () => {
      await assert.rejects(erase(peer.headers, request, subject.email), deny(403));
      await assert.rejects(
        erase(operator.headers, request, peer.email),
        deny(400, "INVALID_ERASURE_CONFIRMATION"),
      );
      await assert.rejects(
        erase(operator.headers, ownerRequest, operator.email),
        deny(403, "ERASURE_PROTECTED_ACCOUNT"),
      );
      await assert.rejects(
        erase(operator.headers, randomUUID(), subject.email),
        deny(409, "ERASURE_REQUEST_CHANGED"),
      );
      const stale = new Headers(operator.headers);
      stale.set("X-AhiBizz-Account-ID", peer.id);
      await assert.rejects(
        erase(stale, request, subject.email),
        deny(401, "ACCOUNT_IDENTITY_CHANGED"),
      );
      assert.equal((await accounts.read(subject.headers)).id, subject.id);
    });

    await pool.query(
      "INSERT INTO directory_category(id,name,slug) VALUES($1,'Brisanje QA','eris-qa')",
      [category],
    );
    await pool.query(
      `INSERT INTO directory_business(id,owner_user_id,title,category_id,contact_email,status,published_at)
       VALUES($1,$2,'Podaci firme',$3,$4,'published',now()),
             ($5,$6,'Druga firma',$3,NULL,'published',now())`,
      [listing, subject.id, category, subject.email, otherListing, peer.id],
    );
    const service = randomUUID(),
      booking = randomUUID();
    await pool.query(
      "INSERT INTO booking_service(id,business_id,name,duration_minutes,price_minor) VALUES($1,$2,'Usluga',30,0)",
      [service, otherListing],
    );
    await pool.query(
      `INSERT INTO booking_entry(id,business_id,business_owner_user_id,business_title,customer_user_id,
        created_by_user_id,kind,status,service_id,service_name,duration_minutes,timezone,starts_at,
        ends_at,client_name,client_email,client_phone)
       VALUES($1,$2,$3,'Druga firma',$4,$4,'customer','confirmed',$5,'Usluga',30,'Europe/Sarajevo',
              now()+interval '1 day',now()+interval '1 day 30 minutes','Privatni korisnik',$6,'321-543')`,
      [booking, otherListing, peer.id, subject.id, service, subject.email],
    );
    // Sisters' benefits (0066): a staff list on both businesses, the chosen woman kept on the
    // appointment, and the owner's own "Vlasnica je sestra" statement on the business that is removed.
    const staff = randomUUID(),
      ownStaff = randomUUID();
    await pool.query(
      `INSERT INTO booking_staff(id,business_id,name,title,woman) VALUES
         ($1,$2,'Lana QA','Frizerka',true),($3,$4,'Emina QA',NULL,true)`,
      [staff, otherListing, ownStaff, listing],
    );
    await pool.query("UPDATE directory_business SET sister_led=true WHERE id=$1", [listing]);
    await t.test(
      "the appointment keeps who was chosen, and only a woman for women only",
      async () => {
        const set = (values) =>
          pool.query(`UPDATE booking_entry SET ${values} WHERE id=$1`, [booking]);
        // The wish needs a chosen person who was marked as a woman at that moment.
        await assert.rejects(set("women_only=true"), { code: "23514" });
        await assert.rejects(
          set(`staff_id='${staff}',staff_name='Lana QA',staff_woman=false,women_only=true`),
          { code: "23514" },
        );
        // The copy is whole or absent.
        await assert.rejects(set(`staff_id='${staff}'`), { code: "23514" });
        await assert.rejects(set("staff_name='Lana QA',staff_woman=true"), { code: "23514" });
        await set(`staff_id='${staff}',staff_name='Lana QA',staff_woman=true,women_only=true`);
        // What she wrote with the request (0117) goes with her account.
        await set("note='Molim bez parfema.'");
        // A later change of the staff list does not rewrite the appointment.
        await pool.query("UPDATE booking_staff SET name='Druga osoba QA',woman=false WHERE id=$1", [
          staff,
        ]);
        assert.deepEqual(
          (
            await pool.query(
              "SELECT staff_name,staff_woman,women_only FROM booking_entry WHERE id=$1",
              [booking],
            )
          ).rows,
          [{ staff_name: "Lana QA", staff_woman: true, women_only: true }],
        );
      },
    );
    await t.test("do not erase before handling future commitments", async () => {
      await assert.rejects(
        erase(operator.headers, request, subject.email),
        deny(409, "ERASURE_BOOKING_PENDING"),
      );
      await pool.query("UPDATE booking_entry SET status='cancelled',version=2 WHERE id=$1", [
        booking,
      ]);
      await assert.rejects(
        erase(operator.headers, request, subject.email),
        deny(409, "ERASURE_BUSINESS_PENDING"),
      );
      await pool.query(
        `UPDATE directory_business SET status='archived',archived_at=now(),deleted_at=now(),deleted_by=$2
         WHERE id=$1`,
        [listing, subject.id],
      );
    });

    await pool.query(
      `INSERT INTO personal_profile(user_id,bio,version,is_public) VALUES
         ($1,'Privatni opis',1,true),($2,'Profil druge osobe',1,true)`,
      [subject.id, peer.id],
    );
    await pool.query(
      `INSERT INTO personal_profile_image(user_id,kind,bytes,mime,width,height,version)
       VALUES($1,'photo',decode('aabb','hex'),'image/webp',512,512,1)`,
      [subject.id],
    );
    await pool.query(
      "INSERT INTO directory_saved_search(account_id,filters,label) VALUES($1,'?q=test','Privatna pretraga')",
      [subject.id],
    );
    await pool.query(
      "INSERT INTO auth_verification(id,identifier,value,\"expiresAt\") VALUES($1,'reset-password:fixture',$2,now()+interval '1 hour')",
      [randomUUID(), subject.id],
    );
    await pool.query(
      `INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version)
       VALUES($1,$2,$3,5,'Privatni komentar o posjeti, dovoljno dug za pravilo.',current_date,1)`,
      [randomUUID(), otherListing, subject.id],
    );
    // Reels (0122): her saved Reel and her comment go with her; the other person's stay.
    const reelOfPeer = randomUUID();
    await pool.query(
      `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,duration_ms,
         has_poster,reviewed_at,published_at)
       VALUES($1,$2,$3,'Clip','published',32,3000,false,now(),now())`,
      [reelOfPeer, otherListing, peer.id],
    );
    await pool.query("INSERT INTO business_reel_saved(user_id,reel_id) VALUES($1,$3),($2,$3)", [
      subject.id,
      peer.id,
      reelOfPeer,
    ]);
    await pool.query(
      `INSERT INTO business_reel_comment(id,reel_id,author_user_id,request_key,body)
       VALUES($1,$5,$3,$1,'Privatni komentar'),($2,$5,$4,$2,'Tuđi komentar')`,
      [randomUUID(), randomUUID(), subject.id, peer.id, reelOfPeer],
    );
    const reelMarks = async () =>
      (
        await pool.query(
          `SELECT (SELECT count(*)::int FROM business_reel_saved WHERE user_id=$1) AS saved,
             (SELECT count(*)::int FROM business_reel_comment WHERE author_user_id=$1) AS comments,
             (SELECT count(*)::int FROM business_reel_saved WHERE reel_id=$2) AS "allSaved",
             (SELECT count(*)::int FROM business_reel_comment WHERE reel_id=$2) AS "allComments"`,
          [subject.id, reelOfPeer],
        )
      ).rows[0];
    assert.deepEqual(await reelMarks(), { saved: 1, comments: 1, allSaved: 2, allComments: 2 });
    const { threadId } = await messages.open(
      subject.headers,
      { kind: "person", targetId: peer.id },
      randomUUID(),
    );
    await messages.send(subject.headers, threadId, { body: "Sadržaj za brisanje" }, randomUUID());
    await messages.send(peer.headers, threadId, { body: "Poruka druge osobe" }, randomUUID());
    // Who may write to whom: the subject as the one who allows and as the one who asks, and one
    // pair that has nothing to do with the subject.
    await pool.query(
      `INSERT INTO auth_account_preferences(user_id,sisters_benefits) VALUES($1,true)
       ON CONFLICT (user_id) DO UPDATE SET sisters_benefits=true`,
      [subject.id],
    );
    await pool.query(
      `INSERT INTO message_permission(owner_id,sender_id,status) VALUES
         ($1,$2,'allowed'),($2,$1,'requested'),($2,$3,'allowed')
       ON CONFLICT (owner_id,sender_id) DO UPDATE SET status=excluded.status`,
      [subject.id, peer.id, operator.id],
    );
    await t.test(
      "message permissions hold two states and answer by the recipient's choice",
      async () => {
        await assert.rejects(
          pool.query(
            "INSERT INTO message_permission(owner_id,sender_id,status) VALUES($1,$2,'declined')",
            [operator.id, peer.id],
          ),
          { code: "23514" },
        );
        await assert.rejects(
          pool.query(
            "INSERT INTO message_permission(owner_id,sender_id,status) VALUES($1,$1,'allowed')",
            [operator.id],
          ),
          { code: "23514" },
        );
        await assert.rejects(
          pool.query(
            `INSERT INTO auth_account_preferences(user_id,message_policy) VALUES($1,'friends')
           ON CONFLICT (user_id) DO UPDATE SET message_policy=excluded.message_policy`,
            [operator.id],
          ),
          { code: "23514" },
        );
        const allowed = async (sender, recipient) =>
          (await pool.query("SELECT message_contact_allowed($1,$2) AS ok", [sender, recipient]))
            .rows[0].ok;
        const policy = (user, value) =>
          pool.query(
            `INSERT INTO auth_account_preferences(user_id,message_policy) VALUES($1,$2)
           ON CONFLICT (user_id) DO UPDATE SET message_policy=excluded.message_policy`,
            [user, value],
          );
        // No saved choice and "everyone" let anybody write, with or without a row.
        assert.equal(await allowed(subject.id, operator.id), true);
        await policy(peer.id, "everyone");
        assert.equal(await allowed(subject.id, peer.id), true);
        // Under both restrictions only an allowed row counts; a request is not a permission.
        for (const value of ["allowed", "nobody"]) {
          await policy(peer.id, value);
          assert.equal(await allowed(operator.id, peer.id), true);
          assert.equal(await allowed(subject.id, peer.id), false);
        }
        // "Ukloni" deletes the row and that is the whole truth.
        await pool.query("DELETE FROM message_permission WHERE owner_id=$1 AND sender_id=$2", [
          peer.id,
          operator.id,
        ]);
        assert.equal(await allowed(operator.id, peer.id), false);
        await pool.query(
          "INSERT INTO message_permission(owner_id,sender_id,status) VALUES($1,$2,'allowed')",
          [peer.id, operator.id],
        );
        await policy(peer.id, "everyone");
        // The switch alone restricts nothing.
        assert.equal(await allowed(peer.id, subject.id), true);
      },
    );
    await t.test(
      "remove personal data, close the request and preserve unrelated data atomically",
      async () => {
        await erase(operator.headers, request, subject.email.toUpperCase());
        await erase(operator.headers, request, subject.email);
        assert.equal(await auth.api.getSession({ headers: subject.headers }), null);
        await assert.rejects(accounts.read(subject.headers), deny(401));
        assert.deepEqual(await reelMarks(), { saved: 0, comments: 0, allSaved: 1, allComments: 1 });
        assert.deepEqual(
          (
            await pool.query(
              `SELECT name,email,approval,"emailVerified",erased_at IS NOT NULL AS erased
          FROM auth_user WHERE id=$1`,
              [subject.id],
            )
          ).rows.map(({ email, ...user }) => user),
          [{ name: "Obrisan nalog", approval: "suspended", emailVerified: false, erased: true }],
        );
        assert.equal(
          (await pool.query("SELECT 1 FROM auth_user WHERE email=$1", [subject.email])).rowCount,
          0,
        );
        assert.deepEqual(
          (
            await pool.query(
              `SELECT (SELECT count(*)::int FROM auth_account WHERE "userId"=$1) AS credentials,
                  (SELECT count(*)::int FROM auth_verification WHERE value=$1) AS reset,
                  (SELECT count(*)::int FROM personal_profile WHERE user_id=$1) AS profile,
                  (SELECT count(*)::int FROM personal_profile_image WHERE user_id=$1) AS photo,
                  (SELECT count(*)::int FROM directory_saved_search WHERE account_id=$1) AS searches,
                  (SELECT count(*)::int FROM business_review WHERE author_user_id=$1) AS review,
                  (SELECT count(*)::int FROM support_request WHERE actor_id=$1) AS requests,
                  (SELECT count(*)::int FROM account_erasure_receipt
                    WHERE account_id=$1 AND processed_by=$2 AND request_id=$3) AS receipts`,
              [subject.id, operator.id, request],
            )
          ).rows[0],
          {
            credentials: 0,
            reset: 0,
            profile: 0,
            photo: 0,
            searches: 0,
            review: 0,
            requests: 0,
            receipts: 1,
          },
        );
        assert.deepEqual(
          (
            await pool.query(
              "SELECT body FROM message_message WHERE thread_id=$1 ORDER BY sequence",
              [threadId],
            )
          ).rows,
          [{ body: "[Poruka obrisana]" }, { body: "Poruka druge osobe" }],
        );
        assert.deepEqual(
          (
            await pool.query(
              "SELECT client_name,client_email,client_phone,note,status FROM booking_entry WHERE id=$1",
              [booking],
            )
          ).rows,
          [
            {
              client_name: null,
              client_email: null,
              client_phone: null,
              note: null,
              status: "cancelled",
            },
          ],
        );
        assert.deepEqual(
          (
            await pool.query("SELECT title,contact_email FROM directory_business WHERE id=$1", [
              listing,
            ])
          ).rows,
          [{ title: "Uklonjena djelatnost", contact_email: null }],
        );
        // No permission or request is left on either side; other people's pairs stay.
        assert.deepEqual(
          (
            await pool.query(
              "SELECT owner_id,sender_id,status FROM message_permission ORDER BY owner_id,sender_id",
            )
          ).rows,
          [{ owner_id: peer.id, sender_id: operator.id, status: "allowed" }],
        );
        assert.equal(
          (
            await pool.query(
              "SELECT count(*)::int AS n FROM auth_account_preferences WHERE user_id=$1",
              [subject.id],
            )
          ).rows[0].n,
          0,
        );
        // The wish that tells her gender is taken off her appointment; who performed it stays
        // with the business. Staff of her removed business go, staff of another business stay.
        assert.deepEqual(
          (
            await pool.query(
              "SELECT staff_id,staff_name,staff_woman,women_only FROM booking_entry WHERE id=$1",
              [booking],
            )
          ).rows,
          [{ staff_id: staff, staff_name: "Lana QA", staff_woman: true, women_only: false }],
        );
        assert.deepEqual((await pool.query("SELECT id FROM booking_staff")).rows, [{ id: staff }]);
        // This listing was removed by a bare UPDATE, which leaves the mark; the service clears it
        // on removal. Erasure passes the guard of the removed row without touching the mark.
        assert.equal(
          (await pool.query("SELECT sister_led FROM directory_business WHERE id=$1", [listing]))
            .rows[0].sister_led,
          true,
        );
        // Her notices and known devices go with her (0077); the one notice left is "Profil je
        // obrisan", addressed to the e-mail she had and to no account, once for this request.
        assert.deepEqual(
          (
            await pool.query(
              `SELECT (SELECT count(*)::int FROM account_notice_mail WHERE recipient_user_id=$1) AS notices,
                  (SELECT count(*)::int FROM account_known_device WHERE user_id=$1) AS devices`,
              [subject.id],
            )
          ).rows[0],
          { notices: 0, devices: 0 },
        );
        assert.deepEqual(
          (
            await pool.query(
              `SELECT kind,recipient_user_id,recipient_email FROM account_notice_mail
               WHERE erasure_request_id=$1`,
              [request],
            )
          ).rows,
          [
            {
              kind: "profile-deleted",
              recipient_user_id: null,
              recipient_email: subject.email.toLowerCase(),
            },
          ],
        );
        const sent = [];
        for (let round = 0; round < 50; round++) {
          // The app is open here; while it is closed this row would wait (notice-mail-cases).
          const result = await deliverNextNoticeMail(
            pool,
            baseURL,
            async (message) => {
              sent.push(message);
            },
            false,
          );
          if (result === "idle") break;
        }
        const deleted = sent.filter((message) => message.kind === "profile-deleted");
        assert.deepEqual(
          deleted.map((message) => message.to),
          [subject.email.toLowerCase()],
        );
        // Once sent, the address is no longer kept with the row.
        assert.equal(
          (
            await pool.query(
              "SELECT recipient_email FROM account_notice_mail WHERE erasure_request_id=$1",
              [request],
            )
          ).rows[0].recipient_email,
          null,
        );
        assert.equal((await accounts.read(peer.headers)).email, peer.email);
        await assert.rejects(
          pool.query("UPDATE auth_user SET approval='approved' WHERE id=$1", [subject.id]),
          { code: "23514" },
        );
      },
    );
  } finally {
    if (pool) {
      await pool.end();
      await db.query(`DROP SCHEMA "${schema}" CASCADE`);
    }
    await db.end();
  }
});
