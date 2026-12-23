import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/**
 * The owner's report of a review and the administration's decision (spec
 * docs/OPOMENE-I-RECENZIJE.md 5.8, 11; tables of migration 0072) on the isolated schema of
 * business-reviews.test.mjs. No mail leaves: rows in moderation_mail are only read. Every person
 * and text here is made up.
 */
export async function reviewReportCases(t, { pool, service, auth, actors, category }) {
  const [admin, owner, alice, bob] = actors;
  const { createReviewReports } = await import("../../src/server/reviews/reports.ts");
  const { createModerationService } = await import("../../src/server/moderation/service.ts");
  const reports = createReviewReports(auth, pool);
  const moderation = createModerationService(auth, pool);
  const sharp = (await import("sharp")).default;
  const denied = (promise, status, code) =>
    assert.rejects(promise, (error) => error.status === status && (!code || error.code === code));
  const text = "Kafa je bila hladna, a konobar nije htio donijeti novu ni nakon molbe.";
  const image = () =>
    sharp({ create: { width: 20, height: 12, channels: 3, background: "#7be3b7" } })
      .png()
      .toBuffer();
  const publish = async (title) => {
    const id = randomUUID();
    await pool.query(
      "INSERT INTO directory_business(id,owner_user_id,title,city,category_id,status,published_at) VALUES($1,$2,$3,'Sarajevo',$4,'published',now())",
      [id, owner.user.id, title, category],
    );
    return id;
  };
  const write = async (who, businessId) => {
    const saved = await service.save(who.headers, businessId, {
      rating: 1,
      text,
      visitDate: "2025-09-01",
      expectedVersion: 0,
      idempotencyKey: randomUUID(),
    });
    return saved.id;
  };
  const input = (extra = {}) => ({
    reason: "no_such_guest",
    explanation: "Tog dana smo bili zatvoreni zbog renoviranja.",
    idempotencyKey: randomUUID(),
    ...extra,
  });
  const status = async (id) =>
    (await pool.query("SELECT status FROM business_review_report WHERE id=$1", [id])).rows[0]
      ?.status;
  const visible = async (businessId, reviewId) =>
    (await service.list(businessId)).items.some((item) => item.id === reviewId);
  // Bob takes tasks; the mark may already be there from the trust cases.
  await pool.query(
    "INSERT INTO inspector(user_id, marked_by) VALUES($1,$2) ON CONFLICT (user_id) DO NOTHING",
    [bob.user.id, admin.user.id],
  );

  const cafe = await publish("Kafić Primjer");
  const review = await write(alice, cafe);
  let reportId;

  await t.test("the owner reports a visible review once; the review stays visible", async () => {
    const first = input();
    reportId = (await reports.report(owner.headers, review, first)).id;
    assert.equal(await status(reportId), "open");
    // A retry with the same key answers the same report; another key finds it open.
    assert.deepEqual(await reports.report(owner.headers, review, first), { id: reportId });
    await assert.rejects(
      reports.report(owner.headers, review, input({ reason: "insult" })),
      (error) =>
        error.status === 409 && error.code === "REPORT_EXISTS" && error.details.id === reportId,
    );
    await denied(reports.report(alice.headers, review, input()), 403, "BUSINESS_OWNER_REQUIRED");
    await denied(reports.report(admin.headers, review, input()), 403, "BUSINESS_OWNER_REQUIRED");
    await denied(reports.report(owner.headers, randomUUID(), input()), 404, "REVIEW_NOT_FOUND");
    await denied(
      reports.report(owner.headers, review, input({ explanation: "Kratko." })),
      400,
      "INVALID_REQUEST",
    );
    assert.equal(await visible(cafe, review), true);
    assert.deepEqual(await reports.own(owner.headers, cafe), {
      accountId: owner.user.id,
      items: [{ reviewId: review, status: "open" }],
    });
    await denied(reports.own(alice.headers, cafe), 403, "BUSINESS_OWNER_REQUIRED");
    const stored = (
      await pool.query(
        "SELECT business_id, reporter_user_id, reason FROM business_review_report WHERE id=$1",
        [reportId],
      )
    ).rows[0];
    assert.deepEqual(stored, {
      business_id: cafe,
      reporter_user_id: owner.user.id,
      reason: "no_such_guest",
    });
  });

  await t.test("two reports of one review at the same time leave one open", async () => {
    const bakery = await publish("Pekara Primjer");
    const target = await write(alice, bakery);
    const results = await Promise.allSettled([
      reports.report(owner.headers, target, input()),
      reports.report(owner.headers, target, input({ reason: "competitor" })),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    const refused = results.find((result) => result.status === "rejected");
    assert.equal(refused.reason.code, "REPORT_EXISTS");
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM business_review_report WHERE review_id=$1 AND status IN ('open','inspecting')",
          [target],
        )
      ).rows[0].n,
      1,
    );
  });

  await t.test("one attachment, by the reporter, within an hour of an open report", async () => {
    // Nobody else's picture is read, let alone decoded.
    const unread = async () => assert.fail("the picture was read before the right to it");
    await denied(reports.putImage(new Headers(), reportId, unread), 401);
    await denied(reports.putImage(alice.headers, reportId, unread), 404, "REPORT_NOT_FOUND");
    assert.deepEqual(await reports.putImage(owner.headers, reportId, image), { stored: true });
    await denied(reports.putImage(owner.headers, reportId, image), 409, "IMAGE_EXISTS");
    const stored = (
      await pool.query("SELECT mime FROM business_review_report_image WHERE report_id=$1", [
        reportId,
      ])
    ).rows[0];
    assert.equal(stored.mime, "image/webp");
    assert.equal((await reports.image(admin.headers, reportId)).mime, "image/webp");
    await denied(reports.image(owner.headers, reportId), 403, "OWNER_REQUIRED");
    // An older report takes no attachment any more.
    const late = await publish("Kasni Primjer");
    const lateReview = await write(alice, late);
    const lateReport = (await reports.report(owner.headers, lateReview, input())).id;
    await pool.query(
      "UPDATE business_review_report SET created_at=now() - interval '2 hours' WHERE id=$1",
      [lateReport],
    );
    await denied(
      reports.putImage(owner.headers, lateReport, unread),
      409,
      "ATTACHMENT_WINDOW_CLOSED",
    );
  });

  await t.test("the moderation queue and the administration's list show the report", async () => {
    const queue = await moderation.queue(admin.headers, "open", 0);
    const listed = queue.items.find(
      (item) => item.type === "review-report" && item.id === reportId,
    );
    assert.ok(listed);
    assert.equal(listed.rule, "false_review");
    assert.equal(listed.reason, "no_such_guest");
    assert.ok(queue.openCount >= 1);
    const resolvedQueue = await moderation.queue(admin.headers, "resolved", 0);
    assert.equal(
      resolvedQueue.items.some((item) => item.type === "review-report"),
      false,
    );
    const page = await reports.list(admin.headers, "open", 0);
    const item = page.items.find((entry) => entry.id === reportId);
    assert.equal(item.reviewId, review);
    assert.equal(item.businessTitle, "Kafić Primjer");
    assert.equal(item.authorKind, "member");
    assert.equal(item.images, 1);
    assert.equal(item.hasProof, false);
    assert.equal(item.inspection, null);
    assert.equal(JSON.stringify(page).includes("@"), false);
    await denied(reports.list(owner.headers, "open", 0), 403, "OWNER_REQUIRED");
  });

  let inspectionId;
  await t.test("an inspector sent on the report follows the inspection rules", async () => {
    const task = {
      rule: "false_review",
      brief: "Provjeri da li je kafić radio tog dana.",
      inspectorId: bob.user.id,
      idempotencyKey: randomUUID(),
    };
    await denied(
      reports.inspect(admin.headers, reportId, { ...task, inspectorId: owner.user.id }),
      409,
      "INSPECTOR_UNAVAILABLE",
    );
    await denied(reports.inspect(owner.headers, reportId, task), 403, "OWNER_REQUIRED");
    inspectionId = (await reports.inspect(admin.headers, reportId, task)).id;
    assert.deepEqual(await reports.inspect(admin.headers, reportId, task), { id: inspectionId });
    const row = (
      await pool.query(
        "SELECT business_id, report_id, review_report_id, status, inspector_user_id FROM inspection WHERE id=$1",
        [inspectionId],
      )
    ).rows[0];
    assert.deepEqual(row, {
      business_id: cafe,
      report_id: null,
      review_report_id: reportId,
      status: "assigned",
      inspector_user_id: bob.user.id,
    });
    assert.equal(await status(reportId), "inspecting");
    const mail = (
      await pool.query(
        "SELECT recipient_user_id FROM moderation_mail WHERE kind='inspection-task' AND inspection_id=$1",
        [inspectionId],
      )
    ).rows;
    assert.deepEqual(mail, [{ recipient_user_id: bob.user.id }]);
    await denied(
      reports.inspect(admin.headers, reportId, { ...task, idempotencyKey: randomUUID() }),
      409,
      "REPORT_CHANGED",
    );
    // Called off, the report waits again; sent again, it is inspected again.
    await moderation.cancelInspection(admin.headers, inspectionId);
    assert.equal(await status(reportId), "open");
    inspectionId = (
      await reports.inspect(admin.headers, reportId, { ...task, idempotencyKey: randomUUID() })
    ).id;
    assert.equal(await status(reportId), "inspecting");
    const listed = (await reports.list(admin.headers, "open", 0)).items.find(
      (entry) => entry.id === reportId,
    );
    assert.deepEqual(listed.inspection, {
      id: inspectionId,
      status: "assigned",
      finding: null,
      visitedOn: null,
    });
    // A suspended business gets no inspector.
    const shut = await publish("Zatvoreni Primjer");
    const shutReview = await write(alice, shut);
    const shutReport = (await reports.report(owner.headers, shutReview, input())).id;
    await pool.query(
      "UPDATE directory_business SET suspended_at=now(), suspended_by=$2, status='draft' WHERE id=$1",
      [shut, admin.user.id],
    );
    await denied(
      reports.inspect(admin.headers, shutReport, { ...task, idempotencyKey: randomUUID() }),
      409,
      "BUSINESS_SUSPENDED",
    );
  });

  await t.test("removing hides the review with the reason its author is told", async () => {
    const reason = "Djelatnost je tog dana bila zatvorena.";
    await denied(reports.remove(owner.headers, reportId, { reason }), 403, "OWNER_REQUIRED");
    await denied(reports.remove(admin.headers, reportId, { reason: "x" }), 400, "INVALID_REQUEST");
    assert.deepEqual(await reports.remove(admin.headers, reportId, { reason }), {
      status: "removed",
    });
    assert.deepEqual(await reports.remove(admin.headers, reportId, { reason }), {
      status: "removed",
    });
    await denied(reports.keep(admin.headers, reportId, {}), 409, "REPORT_CHANGED");
    const stored = (
      await pool.query(
        "SELECT status, decision_note, decided_by FROM business_review_report WHERE id=$1",
        [reportId],
      )
    ).rows[0];
    assert.deepEqual(stored, {
      status: "removed",
      decision_note: reason,
      decided_by: admin.user.id,
    });
    const hidden = (
      await pool.query("SELECT hidden, version FROM business_review WHERE id=$1", [review])
    ).rows[0];
    assert.deepEqual(hidden, { hidden: true, version: 2 });
    const events = (
      await pool.query(
        "SELECT action, reason, actor_user_id FROM business_review_event WHERE review_id=$1 AND action='hide'",
        [review],
      )
    ).rows;
    assert.deepEqual(events, [{ action: "hide", reason, actor_user_id: admin.user.id }]);
    const mail = (
      await pool.query(
        "SELECT recipient_user_id FROM moderation_mail WHERE kind='review-removed' AND review_id=$1",
        [review],
      )
    ).rows;
    assert.deepEqual(mail, [{ recipient_user_id: alice.user.id }]);
    assert.equal(await visible(cafe, review), false);
    assert.equal((await service.own(alice.headers, cafe)).review.hiddenReason, reason);
    assert.deepEqual((await reports.own(owner.headers, cafe)).items, [
      { reviewId: review, status: "removed" },
    ]);
    // A hidden review is with the administration: it is not reported again.
    await denied(reports.report(owner.headers, review, input()), 404, "REVIEW_NOT_FOUND");
    const resolved = await reports.list(admin.headers, "resolved", 0);
    assert.equal(resolved.items.find((entry) => entry.id === reportId)?.status, "removed");
  });

  await t.test("keeping leaves the review published, with an optional note", async () => {
    const shop = await publish("Trgovina Primjer");
    const kept = await write(alice, shop);
    const keptReport = (await reports.report(owner.headers, kept, input({ reason: "insult" }))).id;
    await denied(reports.keep(admin.headers, keptReport, { note: "x" }), 400, "INVALID_REQUEST");
    assert.deepEqual(await reports.keep(admin.headers, keptReport, { note: "Gost je bio tu." }), {
      status: "kept",
    });
    assert.deepEqual(await reports.keep(admin.headers, keptReport, {}), { status: "kept" });
    await denied(
      reports.remove(admin.headers, keptReport, { reason: "Kasnije uklanjanje." }),
      409,
      "REPORT_CHANGED",
    );
    const stored = (
      await pool.query("SELECT status, decision_note FROM business_review_report WHERE id=$1", [
        keptReport,
      ])
    ).rows[0];
    assert.deepEqual(stored, { status: "kept", decision_note: "Gost je bio tu." });
    assert.equal(await visible(shop, kept), true);
    assert.equal(
      (
        await pool.query("SELECT count(*)::int AS n FROM moderation_mail WHERE review_id=$1", [
          kept,
        ])
      ).rows[0].n,
      0,
    );
  });

  await t.test("erasure of the reporting owner and of the review's author", async () => {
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
      await erase(owner.user.id);
      const left = (
        await client.query(
          `SELECT (SELECT count(*)::int FROM business_review_report WHERE reporter_user_id=$1) AS reports,
                  (SELECT review_report_id FROM inspection WHERE id=$2) AS link,
                  (SELECT status FROM inspection WHERE id=$2) AS task`,
          [owner.user.id, inspectionId],
        )
      ).rows[0];
      assert.deepEqual(left, { reports: 0, link: null, task: "assigned" });
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      const reviews = (
        await client.query("SELECT id FROM business_review WHERE author_user_id=$1", [
          alice.user.id,
        ])
      ).rows.map((row) => row.id);
      assert.ok(reviews.includes(review));
      await erase(alice.user.id);
      const after = (
        await client.query(
          `SELECT (SELECT count(*)::int FROM business_review WHERE id=ANY($1::uuid[])) AS reviews,
                  (SELECT count(*)::int FROM business_review_report WHERE review_id=ANY($1::uuid[])) AS reports,
                  (SELECT count(*)::int FROM business_review_report_image x
                     JOIN business_review_report r ON r.id=x.report_id
                     WHERE r.review_id=ANY($1::uuid[])) AS images,
                  (SELECT count(*)::int FROM moderation_mail WHERE review_id=ANY($1::uuid[])) AS mail,
                  (SELECT review_report_id FROM inspection WHERE id=$2) AS link`,
          [reviews, inspectionId],
        )
      ).rows[0];
      assert.deepEqual(after, { reviews: 0, reports: 0, images: 0, mail: 0, link: null });
      await client.query("ROLLBACK");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });
}
