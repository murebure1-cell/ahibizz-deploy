import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createAccountService } from "../../src/server/auth/accounts.ts";
import { createMessagingService } from "../../src/server/messaging/service.ts";
import { createSupportRequests } from "../../src/server/support-requests.ts";
import { resolveSupportRequest } from "../../src/server/support-resolution.ts";
import { verifyContentHub } from "./content-hub-cases.mjs";

export async function verifySupportRequests({ auth, pool, owner, member, other }) {
  const inbox = createSupportRequests(auth, pool);
  await verifyContentHub({ auth, pool, owner, member });
  await assert.rejects(inbox.pending(member.headers, 0), (e) => e.status === 403);
  const switched = new Headers(member.headers);
  switched.set("X-AhiBizz-Account-ID", owner.user.id);
  await assert.rejects(inbox.submit(switched, "deletion", "", ""), (e) => e.status === 401);
  await Promise.all([1, 2].map(() => inbox.submit(member.headers, "deletion", "", "")));
  // The directory suite runs other cases first; only this member's requests are counted here.
  const own = async () =>
    (await inbox.pending(owner.headers, 0)).requests.filter(
      (row) => row.email === member.user.email,
    );
  const rows = (await own()).filter((row) => row.subject === "deletion");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].email, member.user.email);
  await assert.rejects(inbox.resolve(owner.headers, rows[0].id), (e) => e.status === 409);
  await assert.rejects(inbox.submit(member.headers, "review", "a", "  "), (e) => e.status === 400);

  const comment = "Prijava iz izolirane probe";
  const unavailable = (error) => error.status === 404 && error.code === "REPORT_TARGET_UNAVAILABLE";
  await assert.rejects(
    inbox.submit(member.headers, "review", "fixture-review", comment),
    unavailable,
  );
  await assert.rejects(
    inbox.submit(member.headers, "business", randomUUID(), comment),
    unavailable,
  );
  await pool.query(
    `INSERT INTO personal_profile(user_id,version,is_public) VALUES($1,1,false)
     ON CONFLICT (user_id) DO UPDATE SET is_public=false,version=personal_profile.version+1`,
    [other.user.id],
  );
  await assert.rejects(inbox.submit(member.headers, "person", other.user.id, comment), unavailable);
  await pool.query(
    "UPDATE personal_profile SET is_public=true,version=version+1 WHERE user_id=$1",
    [other.user.id],
  );
  await inbox.submit(member.headers, "person", other.user.id, comment);

  const categoryId = randomUUID(),
    businessId = randomUUID(),
    reviewId = randomUUID();
  await pool.query("INSERT INTO directory_category(id,name,slug) VALUES($1,'Report fixture',$2)", [
    categoryId,
    `report-fixture-${categoryId}`,
  ]);
  await pool.query(
    "INSERT INTO directory_business(id,owner_user_id,title,category_id) VALUES($1,$2,'Report fixture',$3)",
    [businessId, owner.user.id, categoryId],
  );
  await assert.rejects(inbox.submit(member.headers, "business", businessId, comment), unavailable);
  await pool.query(
    "UPDATE directory_business SET status='published',published_at=now() WHERE id=$1",
    [businessId],
  );
  await inbox.submit(member.headers, "business", businessId, comment);
  await pool.query(
    "INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version) VALUES($1,$2,$3,4,'Isolated review with enough words to pass the rule.',current_date,1)",
    [reviewId, businessId, other.user.id],
  );
  await Promise.all(
    [reviewId, reviewId.toUpperCase()].map((reference) =>
      inbox.submit(member.headers, "review", reference, comment),
    ),
  );
  await pool.query("UPDATE business_review SET hidden=true,version=version+1 WHERE id=$1", [
    reviewId,
  ]);
  await assert.rejects(inbox.submit(other.headers, "review", reviewId, comment), unavailable);
  await inbox.submit(member.headers, "review", reviewId.toUpperCase(), comment);

  // A comment under a Reel (0122): reported by its id while the reporter can see the Reel.
  const reelId = randomUUID(),
    commentId = randomUUID();
  await pool.query(
    `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,duration_ms,
       has_poster,reviewed_at,published_at)
     VALUES($1,$2,$3,'Report clip','published',32,3000,false,now(),now())`,
    [reelId, businessId, owner.user.id],
  );
  await assert.rejects(
    inbox.submit(member.headers, "reel_comment", commentId, comment),
    unavailable,
  );
  await assert.rejects(
    inbox.submit(member.headers, "reel_comment", "komentar", comment),
    (e) => e.status === 400,
  );
  await pool.query(
    "INSERT INTO business_reel_comment(id,reel_id,author_user_id,request_key,body) VALUES($1,$2,$3,$4,'Komentar za prijavu')",
    [commentId, reelId, other.user.id, randomUUID()],
  );
  await Promise.all(
    [commentId, commentId.toUpperCase()].map((reference) =>
      inbox.submit(member.headers, "reel_comment", reference, comment),
    ),
  );
  assert.deepEqual((await own()).find((row) => row.subject === "reel_comment").reelComment, {
    title: "Report fixture · Report clip",
    text: "Komentar za prijavu",
    reelId,
    commentId,
  });

  const accounts = createAccountService({ auth, pool });
  const messaging = createMessagingService({ accounts, auth, pool });
  const { threadId } = await messaging.open(
    member.headers,
    { kind: "business", targetId: businessId },
    randomUUID(),
  );
  await messaging.block(member.headers, threadId, { blocked: true }, randomUUID());
  await assert.rejects(inbox.submit(other.headers, "conversation", threadId, comment), unavailable);
  await inbox.submit(member.headers, "conversation", threadId, comment);
  await pool.query("UPDATE directory_business SET owner_user_id=$2,version=version+1 WHERE id=$1", [
    businessId,
    other.user.id,
  ]);
  await assert.rejects(inbox.submit(owner.headers, "conversation", threadId, comment), unavailable);
  await inbox.submit(member.headers, "conversation", threadId, comment);

  // "Zatraži verifikaciju" (0120) joins the same queue under its own subject, once, and is
  // never a subject a report or a question can name.
  await assert.rejects(
    inbox.submit(member.headers, "verification", member.user.id, comment),
    (e) => e.status === 400,
  );
  // An earlier case of this suite may have verified her: the mark is put back afterwards.
  const marked = (
    await pool.query(
      "UPDATE auth_user u SET profile_verified=false FROM auth_user was WHERE u.id=$1 AND was.id=u.id RETURNING was.profile_verified",
      [member.user.id],
    )
  ).rows[0].profile_verified;
  assert.equal((await inbox.verification(member.headers)).state, "none");
  const asked = await Promise.all([1, 2].map(() => inbox.requestVerification(member.headers)));
  assert.deepEqual(asked.map((row) => row.created).sort(), [false, true]);
  assert.ok(asked.every((row) => row.verification.state === "waiting"));
  const waiting = (await own()).filter((row) => row.subject === "verification");
  assert.deepEqual(
    waiting.map((row) => [row.reference, row.details, row.email]),
    [[member.user.id, "", member.user.email]],
  );
  await resolveSupportRequest(inbox, owner.headers, owner.user.id, waiting[0].id);
  // Closed without a decision: she is not verified and may ask again.
  assert.deepEqual(
    [
      (await inbox.verification(member.headers)).state,
      (await inbox.verification(member.headers)).verified,
    ],
    ["none", false],
  );
  await pool.query("UPDATE auth_user SET profile_verified=$2 WHERE id=$1", [
    member.user.id,
    marked,
  ]);

  const reports = (await own()).filter((row) => row.subject !== "deletion");
  assert.deepEqual(reports.map((row) => [row.subject, row.reference]).sort(), [
    ["business", businessId],
    ["conversation", threadId],
    ["person", other.user.id],
    ["reel_comment", commentId],
    ["review", reviewId],
  ]);
  // The Reel ended (here: its business changed hands), so the comment went with it and the
  // queue shows the report without a preview.
  await pool.query("UPDATE business_reel SET status='withdrawn' WHERE id=$1", [reelId]);
  assert.equal((await own()).find((row) => row.subject === "reel_comment").reelComment, null);
  await assert.rejects(inbox.resolve(member.headers, reports[0].id), (e) => e.status === 403);
  // A queue left open under another administrator cannot close using the new session.
  await assert.rejects(
    resolveSupportRequest(inbox, owner.headers, other.user.id, reports[0].id),
    (e) => e.status === 401 && e.code === "ACCOUNT_IDENTITY_CHANGED",
  );
  for (const report of reports) {
    await resolveSupportRequest(inbox, owner.headers, owner.user.id, report.id);
    const first = (
      await pool.query("SELECT resolved_at,resolved_by FROM support_request WHERE id=$1", [
        report.id,
      ])
    ).rows[0];
    await resolveSupportRequest(inbox, owner.headers, owner.user.id, report.id);
    assert.deepEqual(
      (
        await pool.query("SELECT resolved_at,resolved_by FROM support_request WHERE id=$1", [
          report.id,
        ])
      ).rows[0],
      first,
    );
    assert.equal(first.resolved_by, owner.user.id);
  }
  assert.deepEqual(
    (await own()).map((row) => row.subject),
    ["deletion"],
  );
  assert.equal(
    (await pool.query("SELECT count(*)::int AS count FROM auth_user WHERE id=$1", [member.user.id]))
      .rows[0].count,
    1,
  );
}
