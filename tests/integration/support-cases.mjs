import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createAccountService } from "../../src/server/auth/accounts.ts";
import { createMessagingService } from "../../src/server/messaging/service.ts";
import { createSocialPosts } from "../../src/server/social-posts.ts";
import { createSupportRequests } from "../../src/server/support-requests.ts";
import { resolveSupportRequest } from "../../src/server/support-resolution.ts";
import { verifyContentHub } from "./content-hub-cases.mjs";

export async function verifySupportRequests({ auth, pool, owner, member, other }) {
  const inbox = createSupportRequests(auth, pool, true);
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
  // While verification is in the making nobody can ask, whatever the phone still shows.
  const making = createSupportRequests(auth, pool, false);
  assert.equal((await making.verification(member.headers)).open, false);
  await assert.rejects(
    making.requestVerification(member.headers),
    (e) => e.status === 409 && e.code === "VERIFICATION_NOT_OPEN",
  );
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

  // "Pošalji i zatvori" (0134): the answer closes the question, stands on /nalog/pitanja, and
  // leaves one notification and one e-mail, however many times it is sent.
  const refused = (status, code) => (e) => e.status === status && e.code === code;
  const asMember = new Headers(member.headers),
    asOwner = new Headers(owner.headers);
  asMember.set("X-AhiBizz-Account-ID", member.user.id);
  asOwner.set("X-AhiBizz-Account-ID", owner.user.id);
  const reference = `ostalo--${randomUUID()}`;
  await inbox.submit(member.headers, "help", reference, "Kako da dodam drugi broj?");
  const [question] = (await own()).filter((row) => row.reference === reference);
  assert.deepEqual(
    (await inbox.pending(owner.headers, 0, question.id)).requests.map((row) => row.id),
    [question.id],
  );
  assert.deepEqual((await inbox.pending(owner.headers, 0, randomUUID())).requests, []);
  await assert.rejects(inbox.answer(asMember, question.id, "Ovako."), (e) => e.status === 403);
  await assert.rejects(
    inbox.answer(switched, question.id, "Ovako."),
    refused(401, "ACCOUNT_IDENTITY_CHANGED"),
  );
  for (const words of ["", "   ", "a".repeat(2001), 5])
    await assert.rejects(
      inbox.answer(asOwner, question.id, words),
      refused(400, "INVALID_REQUEST"),
    );
  await assert.rejects(inbox.answer(asOwner, "nije-id", "Ovako."), refused(400, "INVALID_REQUEST"));
  await Promise.all(
    [1, 2].map(() => inbox.answer(asOwner, question.id, " Uredi djelatnost,\r\npa Kontakt. ")),
  );
  await assert.rejects(
    inbox.answer(asOwner, question.id, "Nešto drugo."),
    refused(409, "REQUEST_CHANGED"),
  );
  // What is not a question has no answer.
  const [erasure] = await own();
  assert.equal(erasure.subject, "deletion");
  await assert.rejects(
    inbox.answer(asOwner, erasure.id, "Ovako."),
    refused(409, "REQUEST_CHANGED"),
  );
  const [asked1] = (await inbox.own(member.headers)).filter((row) => row.id === question.id);
  assert.equal(asked1.answer, "Uredi djelatnost,\npa Kontakt.");
  assert.equal(asked1.details, "Kako da dodam drugi broj?");
  assert.ok(asked1.closedAt >= asked1.askedAt);
  assert.ok(!(await inbox.own(other.headers)).some((row) => row.id === question.id));
  assert.deepEqual(
    (
      await pool.query(
        "SELECT kind,action,recipient_id AS recipient FROM account_activity WHERE subject_id=$1",
        [question.id],
      )
    ).rows,
    [{ kind: "support", action: "reply", recipient: member.user.id }],
  );
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS count FROM account_notice_mail WHERE kind='support-answered' AND support_request_id=$1",
        [question.id],
      )
    ).rows[0].count,
    1,
  );
  // Closed without words: she sees that it is closed, and hears nothing.
  const quiet = `ostalo--${randomUUID()}`;
  await inbox.submit(member.headers, "help", quiet, "Hvala na svemu.");
  const [thanks] = (await own()).filter((row) => row.reference === quiet);
  await resolveSupportRequest(inbox, owner.headers, owner.user.id, thanks.id);
  const [closed] = (await inbox.own(member.headers)).filter((row) => row.id === thanks.id);
  assert.deepEqual([closed.answer, Boolean(closed.closedAt)], [null, true]);
  assert.equal(
    (
      await pool.query("SELECT count(*)::int AS count FROM account_activity WHERE subject_id=$1", [
        thanks.id,
      ])
    ).rows[0].count,
    0,
  );

  // "Marketing" (0087): a post is read and decided only by the account it was prepared for.
  const posts = createSocialPosts(auth, pool);
  const postId = randomUUID();
  await pool.query(
    `INSERT INTO social_post(id,account_id,business_id,period,slot,body)
     VALUES($1,$2,$3,'2026-12',1,'Pripremljen tekst')`,
    [postId, other.user.id, businessId],
  );
  const listed = async (actor) =>
    (await posts.own(actor.headers)).posts.find((post) => post.id === postId);
  assert.equal(await listed(member), undefined);
  assert.equal((await listed(other)).status, "waiting");
  for (const approve of [true, false])
    await assert.rejects(
      posts.decide(member.headers, postId, approve, "Tuđi tekst"),
      refused(409, "POST_DECIDED"),
    );
  assert.equal((await listed(other)).body, "Pripremljen tekst");
  await posts.decide(other.headers, postId, true, " Moj tekst ");
  const approved = await listed(other);
  assert.deepEqual([approved.status, approved.body], ["approved", "Moj tekst"]);
  await assert.rejects(
    posts.decide(other.headers, postId, false, null),
    refused(409, "POST_DECIDED"),
  );
  await pool.query("DELETE FROM account_activity WHERE subject_id=$1", [postId]);
  await pool.query("DELETE FROM social_post WHERE id=$1", [postId]);
}
