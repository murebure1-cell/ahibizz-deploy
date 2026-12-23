import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";

/**
 * Migration 0072 (reviews that can be checked; spec docs/OPOMENE-I-RECENZIJE.md 4, 5.7, 11) on
 * the isolated schema of business-reviews.test.mjs. No mail leaves: the queue is drained into a
 * fake sender. Every person and address here is made up.
 */
export async function reviewTrustCases(t, { pool, service, baseURL, actors, category }) {
  const [admin, owner, alice, bob] = actors;
  const { createGuestReviews, deleteUnconfirmedGuestReviews } = await import(
    "../../src/server/reviews/guest.ts"
  );
  const { deliverNextModerationMail } = await import("../../src/server/moderation/mail.ts");
  const sharp = (await import("sharp")).default;
  const guests = createGuestReviews(pool, { secret: `trust-${randomBytes(32).toString("hex")}` });
  const denied = (promise, status, code) =>
    assert.rejects(promise, (error) => error.status === status && (!code || error.code === code));
  const sqlRefused = (promise, name) =>
    assert.rejects(promise, (error) => error.message === name || error.constraint === name);
  const text = "Šišanje odlično, ali sam čekala 30 minuta iako sam imala termin.";
  const business = randomUUID();
  await pool.query(
    "INSERT INTO directory_business(id,owner_user_id,title,category_id,status,published_at) VALUES($1,$2,'Salon Primjer',$3,'published',now())",
    [business, owner.user.id, category],
  );
  const total = async () => {
    const { count, sum } = (await service.list(business)).summary;
    return { count, sum };
  };
  const image = () =>
    sharp({ create: { width: 24, height: 16, channels: 3, background: "#7be3b7" } })
      .png()
      .toBuffer();
  /** A picture that must not be read: its upload token does not stand. */
  const unread = async () => assert.fail("the picture was read before the token was checked");
  /** Drains the queue into memory and returns what would have been sent. */
  const drain = async (closed = false) => {
    const sent = [];
    const collect = async (message) => {
      sent.push(message);
    };
    for (let count = 0; count < 50; count++) {
      const result = await deliverNextModerationMail(pool, baseURL, collect, closed);
      if (result === "idle") break;
    }
    return sent;
  };
  const guestInput = (email, extra = {}) => ({
    name: "Amra Primjer",
    email,
    rating: 4,
    text,
    visitDate: "2025-06-15",
    ...extra,
  });
  let oldReview;

  await t.test(
    "an old short review without a visit day can still be hidden and withdrawn",
    async () => {
      oldReview = randomUUID();
      // Written before 0072: the trigger is set aside for the fixture row only.
      await pool.query("ALTER TABLE business_review DISABLE TRIGGER business_review_state_guard");
      try {
        await pool.query(
          "INSERT INTO business_review(id,business_id,author_user_id,rating,body,version) VALUES($1,$2,$3,3,'Kratko.',1)",
          [oldReview, business, bob.user.id],
        );
      } finally {
        await pool.query("ALTER TABLE business_review ENABLE TRIGGER business_review_state_guard");
      }
      const hidden = await service.moderate(admin.headers, oldReview, {
        hidden: true,
        reason: "Provjera recenzije.",
        expectedVersion: 1,
        idempotencyKey: randomUUID(),
      });
      assert.equal(hidden.version, 2);
      const own = (await service.own(bob.headers, business)).review;
      assert.equal(own.hiddenReason, "Provjera recenzije.");
      assert.equal(own.visitDate, null);
      const withdrawn = await service.withdraw(bob.headers, business, {
        expectedVersion: 2,
        idempotencyKey: randomUUID(),
      });
      assert.equal(withdrawn.version, 3);
      // The removal is told to the author's account.
      const mail = (
        await pool.query(
          "SELECT recipient_user_id, recipient_email FROM moderation_mail WHERE kind='review-removed' AND review_id=$1",
          [oldReview],
        )
      ).rows;
      assert.deepEqual(mail, [{ recipient_user_id: bob.user.id, recipient_email: null }]);
    },
  );

  // Any length goes since migration 0083; the visit day and some text are still asked.
  await t.test("a new review needs a visit day and some text", async () => {
    await sqlRefused(
      pool.query(
        "INSERT INTO business_review(id,business_id,author_user_id,rating,body,version) VALUES($1,$2,$3,5,$4,1)",
        [randomUUID(), business, admin.user.id, text],
      ),
      "review_visit_date_required",
    );
    await denied(
      service.save(bob.headers, business, {
        rating: 5,
        text: "   ",
        visitDate: "2025-06-15",
        expectedVersion: 3,
        idempotencyKey: randomUUID(),
      }),
      400,
      "INVALID_REVIEW_INPUT",
    );
  });

  let guestId;
  let uploadToken;
  await t.test("a guest's review is invisible until the guest opens the link", async () => {
    const before = await total();
    const sent = await guests.submit(business, guestInput("Amra@Guest.invalid"), "203.0.113.7");
    assert.equal(sent.sent, true);
    assert.match(sent.uploadToken, /^[A-Za-z0-9_-]{43}$/);
    uploadToken = sent.uploadToken;
    const row = (
      await pool.query(
        "SELECT id, guest_email, to_char(visit_date,'YYYY-MM-DD') AS day FROM business_review WHERE business_id=$1 AND author_user_id IS NULL",
        [business],
      )
    ).rows;
    assert.equal(row.length, 1);
    assert.equal(row[0].guest_email, "amra@guest.invalid");
    assert.equal(row[0].day, "2025-06-15");
    guestId = row[0].id;
    assert.deepEqual(await total(), before);
    assert.ok(!(await service.list(business)).items.some((item) => item.id === guestId));
    // No raw token is stored, only its hash.
    const link = (
      await pool.query(
        "SELECT upload_hash, token_hash FROM business_review_guest_link WHERE review_id=$1",
        [guestId],
      )
    ).rows[0];
    assert.match(link.upload_hash, /^[a-f0-9]{64}$/);
    assert.notEqual(link.upload_hash, uploadToken);
    assert.equal(link.token_hash, null);
    // The form sends the proof right after the review; the upload token works once.
    await guests.proof(uploadToken, image);
    await denied(guests.proof(uploadToken, unread), 403, "UPLOAD_EXPIRED");
    assert.equal(
      (
        await pool.query("SELECT upload_hash FROM business_review_guest_link WHERE review_id=$1", [
          guestId,
        ])
      ).rows[0].upload_hash,
      null,
    );

    assert.ok(!(await drain(true)).some((message) => message.to === row[0].guest_email));
    const messages = await drain();
    const confirmation = messages.find((message) => message.kind === "review-confirmation");
    assert.ok(confirmation);
    assert.equal(confirmation.to, "amra@guest.invalid");
    assert.equal(confirmation.business, "Salon Primjer");
    const url = new URL(confirmation.url);
    assert.equal(url.origin, baseURL);
    assert.equal(url.pathname, "/recenzija/potvrda");
    const token = /^#k=([A-Za-z0-9_-]{43})$/.exec(url.hash)?.[1];
    assert.ok(token);
    await denied(guests.confirm({ token: "x".repeat(43) }), 410, "LINK_EXPIRED");
    const confirmed = await guests.confirm({ token });
    assert.deepEqual(confirmed, { confirmed: true, businessId: business });
    await denied(guests.confirm({ token }), 410, "LINK_EXPIRED");
    const listed = await service.list(business);
    const item = listed.items.find((entry) => entry.id === guestId);
    assert.deepEqual(item.author, {
      id: null,
      name: "Amra Primjer",
      photoVersion: null,
      guest: true,
    });
    assert.equal(item.visitDate, "2025-06-15");
    assert.equal(item.withProof, false);
    assert.deepEqual(
      { count: listed.summary.count, sum: listed.summary.sum },
      { count: before.count + 1, sum: before.sum + 4 },
    );
    assert.equal(JSON.stringify(listed).includes("guest.invalid"), false);
    const { businessReviewsProjection } = await import("../../src/server/reviews/projection.ts");
    const projected = (
      await pool.query(
        `SELECT ${businessReviewsProjection("b")} FROM directory_business b WHERE b.id=$1`,
        [business],
      )
    ).rows[0].reviews;
    assert.deepEqual(projected, { count: listed.summary.count, sum: listed.summary.sum });
  });

  await t.test(
    "one guest review per business and address; the owner's address stores nothing",
    async () => {
      // Every answer has the shape of a new review's; a decoy token is refused as expired.
      const looksNew = async (answer) => {
        assert.deepEqual(Object.keys(answer).sort(), ["sent", "uploadToken"]);
        assert.equal(answer.sent, true);
        assert.match(answer.uploadToken, /^[A-Za-z0-9_-]{43}$/);
        await denied(guests.proof(answer.uploadToken, unread), 403, "UPLOAD_EXPIRED");
      };
      await looksNew(
        await guests.submit(business, guestInput("amra@guest.invalid", { name: "Drugo Ime" })),
      );
      const ownerEmail = (
        await pool.query("SELECT email FROM auth_user WHERE id=$1", [owner.user.id])
      ).rows[0].email;
      await looksNew(await guests.submit(business, guestInput(ownerEmail)));
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM business_review WHERE business_id=$1 AND author_user_id IS NULL",
            [business],
          )
        ).rows[0].n,
        1,
      );
      await sqlRefused(
        pool.query(
          "INSERT INTO business_review(id,business_id,guest_name,guest_email,rating,body,visit_date,version) VALUES($1,$2,'Vlasnik Gost',lower($3),5,$4,current_date,1)",
          [randomUUID(), business, ownerEmail, text],
        ),
        "review_self_review",
      );
      await sqlRefused(
        pool.query(
          "INSERT INTO business_review(id,business_id,guest_name,guest_email,rating,body,visit_date,version) VALUES($1,$2,'Amra Primjer','amra@guest.invalid',5,$3,current_date,1)",
          [randomUUID(), business, text],
        ),
        "business_review_guest_once",
      );
      // A member who already reviewed a business cannot add a guest review under his address.
      const second = randomUUID();
      await pool.query(
        "INSERT INTO directory_business(id,owner_user_id,title,category_id,status,published_at) VALUES($1,$2,'Salon Drugi',$3,'published',now())",
        [second, owner.user.id, category],
      );
      await pool.query(
        "INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version) VALUES($1,$2,$3,5,$4,current_date,1)",
        [randomUUID(), second, admin.user.id, text],
      );
      const memberEmail = (
        await pool.query("SELECT email FROM auth_user WHERE id=$1", [admin.user.id])
      ).rows[0].email;
      await looksNew(await guests.submit(second, guestInput(memberEmail.toUpperCase())));
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM business_review WHERE business_id=$1 AND author_user_id IS NULL",
            [second],
          )
        ).rows[0].n,
        0,
      );
    },
  );

  await t.test(
    "a person counts once as a guest and as a member, whichever came first",
    async () => {
      const email = (await pool.query("SELECT email FROM auth_user WHERE id=$1", [alice.user.id]))
        .rows[0].email;
      const salon = async () => {
        const id = randomUUID();
        await pool.query(
          "INSERT INTO directory_business(id,owner_user_id,title,category_id,status,published_at) VALUES($1,$2,'Salon Jednom',$3,'published',now())",
          [id, owner.user.id, category],
        );
        return id;
      };
      /** Sends a guest's one-star review and returns the token of its link. */
      const link = async (id, address = email) => {
        await guests.submit(id, guestInput(address.toUpperCase(), { rating: 1 }));
        const mail = (await drain()).find(
          (message) => message.kind === "review-confirmation" && message.to === address,
        );
        return new URL(mail.url).hash.slice("#k=".length);
      };
      const save = (id, expectedVersion = 0) =>
        service.save(alice.headers, id, {
          rating: 5,
          text,
          visitDate: "2025-06-15",
          expectedVersion,
          idempotencyKey: randomUUID(),
        });
      const counted = async (id) => {
        const { count, sum } = (await service.list(id)).summary;
        return { count, sum };
      };

      // Guest first: her own guest review stops counting, another guest's stays.
      const first = await salon();
      await guests.confirm({ token: await link(first) });
      await guests.confirm({ token: await link(first, "druga@guest.invalid") });
      assert.deepEqual(await counted(first), { count: 2, sum: 2 });
      await save(first);
      assert.deepEqual(await counted(first), { count: 2, sum: 6 });
      await save(first, 1);
      assert.deepEqual(
        (
          await pool.query(
            `SELECT r.guest_email AS email,r.withdrawn,r.version,e.action,e.actor_user_id AS actor
           FROM business_review r LEFT JOIN business_review_event e ON e.review_id=r.id
           WHERE r.business_id=$1 AND r.author_user_id IS NULL ORDER BY r.guest_email`,
            [first],
          )
        ).rows,
        [
          { email, withdrawn: true, version: 3, action: "withdraw", actor: alice.user.id },
          { email: "druga@guest.invalid", withdrawn: false, version: 2, action: null, actor: null },
        ],
      );

      // Member first: the link publishes nothing, until her member review is withdrawn.
      const second = await salon();
      const late = await link(second);
      await save(second);
      await denied(guests.confirm({ token: late }), 409, "REVIEW_EXISTS");
      assert.deepEqual(await counted(second), { count: 1, sum: 5 });
      await service.withdraw(alice.headers, second, {
        expectedVersion: 1,
        idempotencyKey: randomUUID(),
      });
      assert.equal((await guests.confirm({ token: late })).confirmed, true);
      assert.deepEqual(await counted(second), { count: 1, sum: 1 });
      await save(second, 2);
      assert.deepEqual(await counted(second), { count: 1, sum: 5 });

      // At the same moment: the member's review stands and the guest's does not count.
      const third = await salon();
      const token = await link(third);
      const [, saved] = await Promise.allSettled([guests.confirm({ token }), save(third)]);
      assert.equal(saved.status, "fulfilled");
      assert.deepEqual(await counted(third), { count: 1, sum: 5 });
    },
  );

  await t.test("a proof is the administration's alone and its decision is final", async () => {
    const stored = (
      await pool.query("SELECT mime, decision FROM business_review_proof WHERE review_id=$1", [
        guestId,
      ])
    ).rows[0];
    assert.deepEqual(stored, { mime: "image/webp", decision: null });
    await denied(service.proofImage(owner.headers, guestId), 403, "OWNER_REQUIRED");
    assert.equal((await service.proofImage(admin.headers, guestId)).mime, "image/webp");
    const page = await service.moderationList(admin.headers);
    const row = page.items.find((item) => item.id === guestId);
    assert.deepEqual(row.guest, { confirmed: true });
    assert.deepEqual(row.proof, { decision: null });
    await service.decideProof(admin.headers, guestId, true);
    assert.deepEqual(await service.decideProof(admin.headers, guestId, true), {
      decision: "accepted",
    });
    await denied(service.decideProof(admin.headers, guestId, false), 409, "PROOF_DECIDED");
    await sqlRefused(
      pool.query("UPDATE business_review_proof SET bytes='\\x01' WHERE review_id=$1", [guestId]),
      "review_proof_decided",
    );
    assert.equal(
      (await service.list(business)).items.find((item) => item.id === guestId).withProof,
      true,
    );
    // A member's proof is for his own review only; nobody else's upload is even decoded.
    await denied(
      service.memberProof(owner.headers, guestId, Buffer.from("not a picture")),
      404,
      "REVIEW_NOT_FOUND",
    );
  });

  let reportId;
  let inspectionId;
  await t.test("one active report per review, and an inspection loses only the link", async () => {
    reportId = randomUUID();
    await pool.query(
      "INSERT INTO business_review_report(id,request_id,review_id,business_id,reporter_user_id,reason,explanation) VALUES($1,$2,$3,$4,$5,'no_such_guest','Tog dana smo bili zatvoreni.')",
      [reportId, randomUUID(), guestId, business, owner.user.id],
    );
    await sqlRefused(
      pool.query(
        "INSERT INTO business_review_report(id,request_id,review_id,business_id,reporter_user_id,reason,explanation) VALUES($1,$2,$3,$4,$5,'insult','Druga prijava iste recenzije.')",
        [randomUUID(), randomUUID(), guestId, business, owner.user.id],
      ),
      "business_review_report_active",
    );
    await pool.query("INSERT INTO inspector(user_id, marked_by) VALUES($1,$2)", [
      bob.user.id,
      admin.user.id,
    ]);
    inspectionId = randomUUID();
    await pool.query(
      "INSERT INTO inspection(id,request_id,business_id,review_report_id,inspector_user_id,rule,brief,assigned_by) VALUES($1,$2,$3,$4,$5,'false_review','Provjeri da li je radnja tog dana radila.',$6)",
      [inspectionId, randomUUID(), business, reportId, bob.user.id, admin.user.id],
    );
    await sqlRefused(
      pool.query("UPDATE inspection SET review_report_id=$2 WHERE id=$1", [
        inspectionId,
        randomUUID(),
      ]),
      "inspection_invalid_change",
    );
  });

  await t.test("hiding a confirmed guest review tells the guest's address", async () => {
    const current = (await pool.query("SELECT version FROM business_review WHERE id=$1", [guestId]))
      .rows[0].version;
    await service.moderate(admin.headers, guestId, {
      hidden: true,
      reason: "Na taj dan djelatnost je bila zatvorena.",
      expectedVersion: current,
      idempotencyKey: randomUUID(),
    });
    const removed = (await drain()).find((message) => message.kind === "review-removed");
    assert.ok(removed);
    assert.equal(removed.to, "amra@guest.invalid");
    assert.equal(removed.reason, "Na taj dan djelatnost je bila zatvorena.");
  });

  await t.test(
    "the administration deletes a guest review on request, with everything about it",
    async () => {
      await denied(service.deleteGuest(admin.headers, oldReview), 409, "REVIEW_NOT_GUEST");
      await denied(service.deleteGuest(owner.headers, guestId), 403, "OWNER_REQUIRED");
      assert.deepEqual(await service.deleteGuest(admin.headers, guestId), { deleted: true });
      const left = (
        await pool.query(
          `SELECT (SELECT count(*)::int FROM business_review WHERE id=$1) AS review,
                (SELECT count(*)::int FROM business_review_proof WHERE review_id=$1) AS proof,
                (SELECT count(*)::int FROM business_review_report WHERE review_id=$1) AS report,
                (SELECT count(*)::int FROM business_review_event WHERE review_id=$1) AS events,
                (SELECT count(*)::int FROM moderation_mail WHERE review_id=$1) AS mail`,
          [guestId],
        )
      ).rows[0];
      assert.deepEqual(left, { review: 0, proof: 0, report: 0, events: 0, mail: 0 });
      const inspection = (
        await pool.query("SELECT review_report_id, status FROM inspection WHERE id=$1", [
          inspectionId,
        ])
      ).rows[0];
      assert.deepEqual(inspection, { review_report_id: null, status: "assigned" });
    },
  );

  await t.test("unconfirmed guest reviews are deleted after seven days", async () => {
    const stale = randomUUID();
    const fresh = await guests.submit(business, guestInput("svjez@guest.invalid"));
    assert.equal(fresh.sent, true);
    await pool.query(
      "INSERT INTO business_review(id,business_id,guest_name,guest_email,rating,body,visit_date,version,created_at) VALUES($1,$2,'Stari Gost','star@guest.invalid',2,$3,current_date - 10,1,now() - interval '8 days')",
      [stale, business, text],
    );
    assert.ok((await deleteUnconfirmedGuestReviews(pool)) >= 1);
    const rows = (
      await pool.query(
        "SELECT guest_email FROM business_review WHERE business_id=$1 AND author_user_id IS NULL ORDER BY guest_email",
        [business],
      )
    ).rows.map((row) => row.guest_email);
    assert.deepEqual(rows, ["svjez@guest.invalid"]);
  });

  await t.test(
    "erasure removes an author's proof, reports and mail, and a reporter's reports",
    async () => {
      const client = await pool.connect();
      const erase = (id) =>
        client
          .query(
            `UPDATE auth_user SET role='member', approval='suspended', "emailVerified"=false,
             profile_verified=false, image=NULL, name='Obrisan nalog',
             email='erased-'||gen_random_uuid()||'@ahibizz.invalid', erased_at=now() WHERE id=$1`,
            [id],
          )
          .then(() => client.query("SELECT erase_account_content($1, 'x@erased.invalid')", [id]));
      try {
        await client.query("BEGIN");
        const review = (
          await client.query(
            "SELECT id FROM business_review WHERE business_id=$1 AND author_user_id=$2",
            [business, bob.user.id],
          )
        ).rows[0].id;
        await client.query(
          "INSERT INTO business_review_proof(review_id,bytes,mime,width,height) VALUES($1,'\\x01','image/webp',1,1)",
          [review],
        );
        await client.query(
          "INSERT INTO business_review_report(id,request_id,review_id,business_id,reporter_user_id,reason,explanation) VALUES($1,$2,$3,$4,$5,'insult','Uvredljiv tekst u recenziji.')",
          [randomUUID(), randomUUID(), review, business, owner.user.id],
        );
        // The inspector mark is removed by erasure as well; the task stays a record.
        await client.query(
          "UPDATE inspection SET status='cancelled', decided_by=$2, decided_at=now() WHERE id=$1",
          [inspectionId, admin.user.id],
        );
        await erase(bob.user.id);
        const after = (
          await client.query(
            `SELECT (SELECT count(*)::int FROM business_review WHERE author_user_id=$1) AS reviews,
                  (SELECT count(*)::int FROM business_review_proof WHERE review_id=$2) AS proof,
                  (SELECT count(*)::int FROM business_review_report WHERE review_id=$2) AS reports,
                  (SELECT count(*)::int FROM moderation_mail WHERE review_id=$2) AS mail`,
            [bob.user.id, review],
          )
        ).rows[0];
        assert.deepEqual(after, { reviews: 0, proof: 0, reports: 0, mail: 0 });
        await client.query("ROLLBACK");
        await client.query("BEGIN");
        await client.query(
          "INSERT INTO business_review_report(id,request_id,review_id,business_id,reporter_user_id,reason,explanation) VALUES($1,$2,$3,$4,$5,'competitor','Recenzija dolazi od konkurencije.')",
          [randomUUID(), randomUUID(), oldReview, business, owner.user.id],
        );
        await erase(owner.user.id);
        assert.equal(
          (
            await client.query(
              "SELECT count(*)::int AS n FROM business_review_report WHERE reporter_user_id=$1",
              [owner.user.id],
            )
          ).rows[0].n,
          0,
        );
        await client.query("ROLLBACK");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  );
}
