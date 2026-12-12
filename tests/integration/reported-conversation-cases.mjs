import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/**
 * A reported conversation read by the administration (migration 0098, the owner's decision of
 * 2026-12-12) against the real database. `member` and `other` share the personal conversation
 * `personal`, which by now holds messages and a photograph; `owner` is the administration and no
 * part of it. Nothing here sends a message, and the report is deleted at the end.
 */
export async function testReportedConversation(
  t,
  { pool, auth, messaging, baseURL, owner, member, other, personal, snapshot },
) {
  const { createSupportRequests } = await import("../../src/server/support-requests.ts");
  const { createReportedConversations } = await import("../../src/server/reported-conversation.ts");
  const { createReportedConversationImageHandler } = await import(
    "../../src/server/reported-conversation-http.ts"
  );
  const inbox = createSupportRequests(auth, pool);
  const reports = createReportedConversations(auth, pool);
  const http = createReportedConversationImageHandler(() => reports);
  const thread = personal.threadId;
  const guest = new Headers({ origin: baseURL });
  const refused = (action, status, code) =>
    assert.rejects(action, (error) => error.status === status && (!code || error.code === code));
  const missing = (action) => refused(action, 404, "REPORTED_CONVERSATION_NOT_FOUND");
  const views = async () =>
    (
      await pool.query(
        "SELECT request_id,thread_id,operator_user_id FROM reported_conversation_view ORDER BY viewed_at,id",
      )
    ).rows;
  const picture = (request, image, headers, thumb = false) =>
    http(
      new Request(
        new URL(
          `/api/admin/reported-conversations/${request}/images/${image}${thumb ? "/thumb" : ""}`,
          baseURL,
        ),
        { headers },
      ),
    );
  let requestId, photo;

  await t.test(
    "without a report from one of its two people the administration reads nothing of a conversation",
    async () => {
      const before = await snapshot();
      // A guess: an id that is no report, and the conversation's own id in the report's place.
      await missing(() => reports.read(owner.headers, randomUUID()));
      await missing(() => reports.read(owner.headers, thread));
      await missing(() => reports.read(owner.headers, "nije-oznaka"));
      await missing(() => reports.image(owner.headers, thread, randomUUID(), "full"));
      // A report of that conversation from an account that is not one of its two people.
      const foreign = randomUUID();
      await pool.query(
        "INSERT INTO support_request(id,actor_id,subject,reference,details) VALUES($1,$2,'conversation',$3,'Tuđa prijava')",
        [foreign, owner.user.id, thread],
      );
      await missing(() => reports.read(owner.headers, foreign));
      await assert.rejects(
        pool.query(
          "INSERT INTO reported_conversation_view(id,request_id,thread_id,operator_user_id) VALUES($1,$2,$3,$4)",
          [randomUUID(), foreign, thread, owner.user.id],
        ),
        /reported_conversation_view_without_report/,
      );
      await pool.query("DELETE FROM support_request WHERE id=$1", [foreign]);
      assert.deepEqual(await views(), []);
      assert.deepEqual(await snapshot(), before);
    },
  );

  await t.test(
    "a participant's report opens the conversation to the administration only, for reading, and each opening is recorded",
    async () => {
      const before = await snapshot();
      await inbox.submit(member.headers, "conversation", thread, "Prijava razgovora iz probe");
      const queued = (await inbox.pending(owner.headers, 0)).requests.filter(
        (row) => row.subject === "conversation" && row.reference === thread,
      );
      assert.equal(queued.length, 1);
      requestId = queued[0].id;

      // Neither of the two people, nor a guest, reads through the administration's door.
      for (const actor of [member, other])
        await refused(() => reports.read(actor.headers, requestId), 403, "OWNER_REQUIRED");
      await refused(() => reports.read(guest, requestId), 401, "AUTHENTICATION_REQUIRED");
      assert.deepEqual(await views(), []);

      const seen = await reports.read(owner.headers, requestId.toUpperCase());
      assert.equal(seen.requestId, requestId);
      assert.equal(seen.kind, "person");
      assert.equal(seen.business, null);
      assert.equal(seen.details, "Prijava razgovora iz probe");
      assert.deepEqual(seen.reporter, { name: member.user.name, email: member.user.email });
      assert.deepEqual(seen.other, { name: other.user.name });
      const stored = (
        await pool.query(
          `SELECT m.id,m.sequence,m.body,m.sender_user_id,picture.id AS image
           FROM message_message m LEFT JOIN message_image picture ON picture.message_id=m.id
           WHERE m.thread_id=$1 ORDER BY m.sequence`,
          [thread],
        )
      ).rows;
      assert.ok(stored.length > 0 && stored.length <= 100);
      assert.equal(seen.older, null);
      assert.deepEqual(
        seen.items.map((item) => [item.id, item.sequence, item.body, item.from, item.image?.id]),
        stored.map((row) => [
          row.id,
          row.sequence,
          row.body,
          row.sender_user_id === member.user.id ? "reporter" : "other",
          row.image ?? undefined,
        ]),
      );
      for (const item of seen.items) assert.ok(!Number.isNaN(Date.parse(item.createdAt)));
      photo = seen.items.find((item) => item.image)?.image;
      assert.ok(photo, "the conversation holds a photograph from the cases before");

      // Older messages by the sequence, as the screen asks for them.
      const last = stored.at(-1).sequence;
      const earlier = await reports.read(owner.headers, requestId, last);
      assert.deepEqual(
        earlier.items.map((item) => item.sequence),
        stored.slice(0, -1).map((row) => row.sequence),
      );
      await refused(() => reports.read(owner.headers, requestId, 0), 400, "INVALID_REQUEST");

      // "Pročitano", the unread counts and everything else of the conversation are untouched.
      assert.deepEqual(await snapshot(), before);
      // Both openings are written down: who, which conversation, from which report.
      assert.deepEqual(await views(), [
        { request_id: requestId, thread_id: thread, operator_user_id: owner.user.id },
        { request_id: requestId, thread_id: thread, operator_user_id: owner.user.id },
      ]);
      // The record is neither changed nor deleted.
      for (const statement of [
        "UPDATE reported_conversation_view SET viewed_at=now()",
        "DELETE FROM reported_conversation_view",
      ])
        await assert.rejects(pool.query(statement), /reported_conversation_view_is_immutable/);
    },
  );

  await t.test(
    "a photograph of the reported conversation is answered to the administration alone, privately",
    async () => {
      const before = await snapshot();
      for (const thumb of [false, true]) {
        const response = await picture(requestId, photo.id, owner.headers, thumb);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("content-type"), "image/webp");
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        assert.equal(
          response.headers.get("content-security-policy"),
          "default-src 'none'; sandbox",
        );
        assert.match(response.headers.get("x-robots-tag"), /noindex/);
        assert.equal(response.headers.get("x-content-type-options"), "nosniff");
        const expected = (
          await pool.query(
            `SELECT ${thumb ? "thumb" : "bytes"} AS bytes FROM message_image WHERE id=$1`,
            [photo.id],
          )
        ).rows[0].bytes;
        assert.ok(Buffer.from(await response.arrayBuffer()).equals(expected));
      }
      for (const actor of [member, other])
        assert.equal((await picture(requestId, photo.id, actor.headers)).status, 403);
      assert.equal((await picture(requestId, photo.id, guest)).status, 401);
      // No other photograph and no other report leads anywhere.
      assert.equal((await picture(requestId, randomUUID(), owner.headers)).status, 404);
      assert.equal((await picture(randomUUID(), photo.id, owner.headers)).status, 404);
      assert.equal((await picture(thread, photo.id, owner.headers)).status, 404);
      for (const [path, method] of [
        [`/api/admin/reported-conversations/${requestId}/images/${photo.id}?x=1`, "GET"],
        [`/api/admin/reported-conversations/${requestId}`, "GET"],
        [`/api/admin/reported-conversations/${requestId}/images/${photo.id}`, "POST"],
      ]) {
        const response = await http(
          new Request(new URL(path, baseURL), { method, headers: owner.headers }),
        );
        assert.ok([404, 405].includes(response.status), path);
      }
      // The participants' own address still does not know the administration.
      await refused(
        () => messaging.image(owner.headers, thread, photo.id, "full"),
        404,
        "MESSAGE_IMAGE_NOT_FOUND",
      );
      await refused(() => messaging.read(owner.headers, thread, {}), 404, "THREAD_NOT_FOUND");
      assert.deepEqual(await snapshot(), before);
    },
  );

  await t.test(
    "a handled report still opens the conversation; once the report is deleted nothing does",
    async () => {
      const before = await snapshot();
      await inbox.resolve(owner.headers, requestId);
      // Handled, it stays in the administration's list, marked, and still opens (migration 0099).
      const listed = (await inbox.pending(owner.headers, 0)).requests.find(
        (row) => row.id === requestId,
      );
      assert.equal(listed?.resolved, true);
      const seen = await reports.read(owner.headers, requestId);
      assert.equal(seen.resolved, true);
      assert.ok(seen.items.length > 0);
      assert.equal((await picture(requestId, photo.id, owner.headers)).status, 200);
      const recorded = await views();
      assert.equal(recorded.length, 3);

      // Only the administration deletes a report, and only a report of a conversation.
      for (const actor of [member, other])
        await refused(() => reports.remove(actor.headers, requestId), 403, "OWNER_REQUIRED");
      await refused(() => reports.remove(guest, requestId), 401, "AUTHENTICATION_REQUIRED");
      await refused(() => reports.remove(owner.headers, "nije-oznaka"), 400, "INVALID_REQUEST");
      const help = randomUUID();
      await pool.query(
        "INSERT INTO support_request(id,actor_id,subject,reference,details) VALUES($1,$2,'person',$3,'Druga prijava')",
        [help, member.user.id, other.user.id],
      );
      await refused(() => reports.remove(owner.headers, help), 409, "REQUEST_CHANGED");
      await pool.query("DELETE FROM support_request WHERE id=$1", [help]);
      assert.equal(
        (await pool.query("SELECT 1 FROM support_request WHERE id=$1", [requestId])).rowCount,
        1,
      );

      await reports.remove(owner.headers, requestId);
      // A repeated press is no error.
      await reports.remove(owner.headers, requestId);
      assert.equal(
        (await pool.query("SELECT 1 FROM support_request WHERE id=$1", [requestId])).rowCount,
        0,
      );
      await missing(() => reports.read(owner.headers, requestId));
      assert.equal((await picture(requestId, photo.id, owner.headers)).status, 404);
      await assert.rejects(
        pool.query(
          "INSERT INTO reported_conversation_view(id,request_id,thread_id,operator_user_id) VALUES($1,$2,$3,$4)",
          [randomUUID(), requestId, thread, owner.user.id],
        ),
        /reported_conversation_view_without_report/,
      );
      // The record of openings stays as it was, and so does the conversation.
      assert.deepEqual(await views(), recorded);
      assert.deepEqual(await snapshot(), before);
    },
  );
}
