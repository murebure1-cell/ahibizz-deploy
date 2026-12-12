import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

/**
 * A picture in a message and the mark "Pročitano" (migration 0096) against the real database.
 * `member` and `other` share the personal conversation `personal`; `owner` is the administration
 * and no part of it. Only the member sends, and every block and every choice is put back, because
 * the cases after this one count rows and fill the rate windows.
 */
export async function testMessageImages(
  t,
  { pool, auth, messaging, baseURL, owner, member, other, personal, deny, snapshot },
) {
  const { createMessagingHttpHandler } = await import("../../src/server/messaging-http.ts");
  const { readChatConversation, readChatThread, messageReceipts } = await import(
    "../../src/lib/messaging.ts"
  );
  const { eraseAccountRows } = await import("../../src/server/account-erasure.ts");
  const { createAccountExportService } = await import("../../src/server/account-export.ts");
  const { createMessagePolicyService } = await import("../../src/server/message-policy.ts");
  const http = createMessagingHttpHandler({ service: messaging, baseURL });
  const thread = personal.threadId;
  const guest = new Headers({ origin: baseURL });
  // A photo as a phone writes it: on its side, with the camera and the place in its EXIF.
  const photo = await sharp({
    create: { width: 2400, height: 1600, channels: 3, background: { r: 40, g: 110, b: 90 } },
  })
    .withMetadata({
      orientation: 6,
      exif: {
        IFD0: { Make: "synthetic-private-phone" },
        IFD3: {
          GPSLatitudeRef: "N",
          GPSLatitude: "43/1 51/1 0/1",
          GPSLongitudeRef: "E",
          GPSLongitude: "18/1 25/1 0/1",
        },
      },
    })
    .jpeg()
    .toBuffer();
  const pictures = async () =>
    (
      await pool.query(
        `SELECT id,thread_id,uploader_user_id,message_id,mime,width,height,
           octet_length(bytes) AS bytes,octet_length(thumb) AS thumb
         FROM message_image ORDER BY created_at,id`,
      )
    ).rows;
  const view = async (actor) =>
    readChatConversation(await messaging.read(actor.headers, thread, {}));
  const unavailable = (action) => deny(action, 409, "MESSAGE_IMAGE_UNAVAILABLE");
  const missing = (action) => deny(action, 404, "MESSAGE_IMAGE_NOT_FOUND");
  let sent;

  await t.test(
    "a picture is uploaded by a participant, stored without its metadata and waits unseen until its message is sent",
    async () => {
      assert.deepEqual(await pictures(), []);
      const before = await snapshot();
      // A guest, the administration and anyone outside the conversation upload nothing.
      await deny(() => messaging.attachImage(guest, thread, photo), 401, "AUTHENTICATION_REQUIRED");
      await deny(
        () => messaging.attachImage(owner.headers, thread, photo),
        404,
        "THREAD_NOT_FOUND",
      );
      await deny(
        () => messaging.attachImage(member.headers, randomUUID(), photo),
        404,
        "THREAD_NOT_FOUND",
      );
      // Only one still JPEG, PNG or WebP, whatever the bytes are called.
      for (const bytes of [
        Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"),
        Buffer.from("GIF89a"),
      ])
        await deny(
          () => messaging.attachImage(member.headers, thread, bytes),
          400,
          "MEDIA_INVALID",
        );
      await deny(
        () => messaging.attachImage(member.headers, thread, new Uint8Array(4 * 1024 * 1024 + 1)),
        413,
        "MEDIA_TOO_LARGE",
      );
      assert.deepEqual(await pictures(), []);

      const first = await messaging.attachImage(member.headers, thread, photo);
      assert.deepEqual([first.width, first.height], [800, 1200]);
      // A second upload replaces the one that still waits: one picture a person and conversation.
      const image = await messaging.attachImage(member.headers, thread, photo);
      assert.notEqual(image.id, first.id);
      const [row, ...rest] = await pictures();
      assert.deepEqual(rest, []);
      assert.deepEqual(
        [row.id, row.thread_id, row.uploader_user_id, row.message_id, row.mime],
        [image.id, thread, member.user.id, null, "image/webp"],
      );
      assert.ok(row.bytes <= 1048576 && row.thumb <= 262144 && row.thumb < row.bytes);
      const stored = (
        await pool.query("SELECT bytes,thumb FROM message_image WHERE id=$1", [image.id])
      ).rows[0];
      for (const bytes of [stored.bytes, stored.thumb]) {
        const metadata = await sharp(bytes).metadata();
        assert.equal(metadata.format, "webp");
        assert.ok(metadata.height > metadata.width);
        for (const field of ["exif", "icc", "xmp", "iptc", "orientation"])
          assert.equal(metadata[field], undefined, field);
        assert.equal(bytes.includes(Buffer.from("synthetic-private-phone")), false);
      }
      // Until it is sent it is nobody's to read, and nothing in the conversation has changed.
      for (const actor of [member, other, owner])
        await missing(() => messaging.image(actor.headers, thread, image.id, "full"));
      assert.deepEqual(await snapshot(), before);

      // Only its uploader sends it, only in the conversation it was uploaded to, and only once.
      await unavailable(() =>
        messaging.send(
          other.headers,
          thread,
          { body: "Tuđa slika", imageId: image.id },
          randomUUID(),
        ),
      );
      await unavailable(() =>
        messaging.send(member.headers, thread, { body: "", imageId: first.id }, randomUUID()),
      );
      await unavailable(() =>
        messaging.send(member.headers, thread, { body: "", imageId: randomUUID() }, randomUUID()),
      );
      await deny(() => messaging.send(member.headers, thread, { body: "" }, randomUUID()), 400);
      assert.deepEqual(await snapshot(), before);

      const key = randomUUID();
      const receipt = await messaging.send(
        member.headers,
        thread,
        { body: "", imageId: image.id },
        key,
      );
      assert.deepEqual(
        await messaging.send(member.headers, thread, { body: "", imageId: image.id }, key),
        receipt,
      );
      await unavailable(() =>
        messaging.send(member.headers, thread, { body: "Opet", imageId: image.id }, randomUUID()),
      );
      assert.deepEqual(
        (await pictures()).map((picture) => [picture.id, picture.message_id]),
        [[image.id, receipt.messageId]],
      );
      sent = { image, receipt };
    },
  );

  await t.test(
    "the two people of the conversation read the picture; a third person, the administration and a guest get nothing",
    async () => {
      const { image, receipt } = sent;
      for (const actor of [member, other]) {
        const shown = await view(actor);
        const last = shown.items.at(-1);
        assert.deepEqual(
          [last.id, last.body, last.image],
          [receipt.messageId, "", { id: image.id, width: 800, height: 1200 }],
        );
        // The list names it; the text of a picture alone is empty, never a file name or address.
        assert.deepEqual(
          { ...shown.thread.lastMessage, createdAt: null },
          { body: "", createdAt: null, image: true },
        );
        for (const size of ["full", "thumb"]) {
          const read = await messaging.image(actor.headers, thread, image.id, size);
          assert.equal(read.mime, "image/webp");
          const metadata = await sharp(read.bytes).metadata();
          assert.deepEqual(
            [metadata.format, metadata.width, metadata.height],
            size === "full" ? ["webp", 800, 1200] : ["webp", 320, 480],
          );
        }
      }
      // The owner is the administration and shares another conversation with the member: neither
      // gives a way to this picture, by this conversation's address or by his own.
      const own = (await messaging.list(owner.headers, { inbox: "personal" })).items[0];
      assert.ok(own && own.id !== thread);
      await missing(() => messaging.image(owner.headers, thread, image.id, "full"));
      await missing(() => messaging.image(owner.headers, thread, image.id, "thumb"));
      await missing(() => messaging.image(owner.headers, own.id, image.id, "full"));
      await missing(() => messaging.image(member.headers, own.id, image.id, "full"));
      await missing(() => messaging.image(member.headers, thread, randomUUID(), "full"));
      await deny(
        () => messaging.image(guest, thread, image.id, "full"),
        401,
        "AUTHENTICATION_REQUIRED",
      );
      // A session that is not the account the screen was opened for reads nothing either.
      const switched = new Headers(other.headers);
      switched.set("X-AhiBizz-Account-ID", member.user.id);
      await deny(() => messaging.image(switched, thread, image.id, "full"), 401);

      // Over HTTP: private, never stored, never guessed, never listed; refusals carry no picture.
      const get = (headers, path) =>
        http(new Request(new URL(`/api/messaging/threads/${path}`, baseURL), { headers }));
      const answered = await get(other.headers, `${thread}/images/${image.id}/thumb`);
      assert.equal(answered.status, 200);
      assert.equal(answered.headers.get("content-type"), "image/webp");
      assert.equal(answered.headers.get("cache-control"), "private, no-store");
      assert.equal(answered.headers.get("x-content-type-options"), "nosniff");
      assert.equal(answered.headers.get("content-security-policy"), "default-src 'none'; sandbox");
      assert.match(answered.headers.get("x-robots-tag"), /noindex/);
      assert.equal(answered.headers.get("cross-origin-resource-policy"), "same-origin");
      assert.equal(
        (await sharp(Buffer.from(await answered.arrayBuffer())).metadata()).format,
        "webp",
      );
      for (const [headers, status] of [
        [guest, 401],
        [new Headers(), 401],
        [owner.headers, 404],
      ]) {
        for (const size of ["", "/thumb"]) {
          const refusal = await get(headers, `${thread}/images/${image.id}${size}`);
          assert.equal(refusal.status, status);
          assert.equal(refusal.headers.get("cache-control"), "no-store");
          assert.match(refusal.headers.get("content-type"), /^application\/json/);
          assert.equal(Object.keys(await refusal.json()).join(), "code");
        }
      }
      // An upload over HTTP comes from this site only, as the picture it says it is.
      const upload = (actor, init = {}) =>
        http(
          new Request(new URL(`/api/messaging/threads/${thread}/images`, baseURL), {
            method: "POST",
            headers: {
              ...Object.fromEntries(actor.headers),
              "content-type": "image/jpeg",
              ...init.headers,
            },
            body: init.body ?? photo,
          }),
        );
      const count = (await pictures()).length;
      assert.equal(
        (await upload(member, { headers: { origin: "https://untrusted.invalid" } })).status,
        403,
      );
      assert.equal(
        (await upload(member, { headers: { "content-type": "image/gif" } })).status,
        415,
      );
      assert.equal((await upload(member, { body: Buffer.from("not a picture") })).status, 400);
      assert.equal((await upload(owner)).status, 404);
      assert.equal((await pictures()).length, count);
      const uploaded = await upload(member);
      assert.equal(uploaded.status, 200);
      const named = (await uploaded.json()).image;
      assert.deepEqual(Object.keys(named).sort(), ["height", "id", "width"]);
      // It is sent with a text; the list then shows the text and still marks the picture.
      await messaging.send(
        member.headers,
        thread,
        { body: "Uz sliku", imageId: named.id },
        randomUUID(),
      );
      assert.deepEqual(
        { ...(await view(other)).thread.lastMessage, createdAt: null },
        { body: "Uz sliku", createdAt: null, image: true },
      );
    },
  );

  await t.test(
    "Pročitano follows the other side's own read pointer and tells nothing once either side blocks or she closes her messages",
    async () => {
      const mine = await view(member);
      const latest = mine.thread.latestSequence;
      // She has not opened the conversation since: both pictures are sent, not read.
      const read = mine.thread.peerReadSequence;
      assert.ok(Number.isInteger(read) && read < latest - 1);
      const marks = messageReceipts(mine.items, read);
      assert.equal(marks.sent, mine.items.at(-1).id);
      assert.notEqual(marks.read, mine.items.at(-2).id);
      // She reads up to the first picture: the mark moves there and no further.
      await messaging.markRead(other.headers, thread, { throughSequence: latest - 1 });
      let shown = await view(member);
      assert.equal(shown.thread.peerReadSequence, latest - 1);
      assert.deepEqual(messageReceipts(shown.items, shown.thread.peerReadSequence), {
        read: shown.items.at(-2).id,
        sent: shown.items.at(-1).id,
      });
      await messaging.markRead(other.headers, thread, { throughSequence: latest });
      shown = await view(member);
      assert.deepEqual(messageReceipts(shown.items, shown.thread.peerReadSequence), {
        read: shown.items.at(-1).id,
        sent: null,
      });
      // No time of reading and nothing about presence travels with it: the one new field.
      assert.deepEqual(Object.keys(shown.thread).sort(), [
        "blocked",
        "blockedByMe",
        "canSend",
        "id",
        "inbox",
        "kind",
        "lastMessage",
        "latestSequence",
        "peerReadSequence",
        "readSequence",
        "targetId",
        "title",
        "unreadCount",
      ]);
      assert.equal(typeof shown.thread.peerReadSequence, "number");
      // Her own side learns the member's pointer the same way, and the list agrees with the view.
      assert.equal(typeof (await view(other)).thread.peerReadSequence, "number");
      const listed = (await messaging.list(member.headers, { inbox: "personal" })).items.find(
        (item) => item.id === thread,
      );
      assert.equal(readChatThread(listed).peerReadSequence, latest);

      // Blocked by her: the member learns nothing more, uploads nothing and sends nothing, with
      // or without a picture that already waits. What was sent before stays readable to both.
      const waiting = await messaging.attachImage(member.headers, thread, photo);
      const count = (await pictures()).length;
      await messaging.block(other.headers, thread, { blocked: true }, randomUUID());
      for (const actor of [member, other]) {
        const blocked = (await view(actor)).thread;
        assert.deepEqual([blocked.canSend, blocked.blocked], [false, true]);
        assert.equal("peerReadSequence" in blocked, false);
        const row = (await messaging.list(actor.headers, { inbox: "personal" })).items.find(
          (item) => item.id === thread,
        );
        assert.equal("peerReadSequence" in row, false);
        assert.equal(
          (await messaging.image(actor.headers, thread, sent.image.id, "thumb")).mime,
          "image/webp",
        );
      }
      const before = await snapshot();
      await deny(
        () => messaging.attachImage(member.headers, thread, photo),
        409,
        "MESSAGING_BLOCKED",
      );
      await deny(
        () => messaging.attachImage(other.headers, thread, photo),
        409,
        "MESSAGING_BLOCKED",
      );
      await deny(
        () =>
          messaging.send(member.headers, thread, { body: "", imageId: waiting.id }, randomUUID()),
        409,
        "MESSAGING_BLOCKED",
      );
      assert.deepEqual(await snapshot(), before);
      assert.equal((await pictures()).length, count);
      await messaging.block(other.headers, thread, { blocked: false }, randomUUID());

      // "Ko ti može pisati": once she takes no new messages the member may not send a picture
      // either, and her reading is no longer told to him. Her own side stays open.
      const policy = createMessagePolicyService(auth, pool);
      const hers = new Headers(other.headers);
      hers.set("X-AhiBizz-Account-ID", other.user.id);
      await policy.change(hers, { policy: "nobody" });
      try {
        const closed = (await view(member)).thread;
        assert.deepEqual([closed.canSend, closed.contact], [false, "closed"]);
        assert.equal("peerReadSequence" in closed, false);
        await deny(
          () => messaging.attachImage(member.headers, thread, photo),
          409,
          "MESSAGE_NOT_ACCEPTED",
        );
        await deny(
          () =>
            messaging.send(member.headers, thread, { body: "", imageId: waiting.id }, randomUUID()),
          409,
          "MESSAGE_NOT_ACCEPTED",
        );
        assert.equal(typeof (await view(other)).thread.peerReadSequence, "number");
        assert.equal((await pictures()).length, count);
      } finally {
        await policy.change(hers, { policy: "everyone" });
      }
      const open = (await view(member)).thread;
      assert.deepEqual([open.canSend, open.blocked, "contact" in open], [true, false, false]);
      assert.equal(open.peerReadSequence, latest);
      // The picture that waited through all of it is still the member's to send.
      await messaging.send(member.headers, thread, { body: "", imageId: waiting.id }, randomUUID());
    },
  );

  await t.test(
    "the database itself keeps a picture whole, single and with its own message, and a message never empty",
    async () => {
      const client = await pool.connect();
      const before = await snapshot(),
        stored = await pictures();
      const foreign = (
        await pool.query(
          "SELECT id FROM message_message WHERE thread_id=$1 AND sender_user_id=$2 LIMIT 1",
          [thread, other.user.id],
        )
      ).rows[0];
      assert.ok(foreign);
      try {
        await client.query("BEGIN");
        const add = (uploader, message = null, target = thread) => [
          "INSERT INTO message_image(id,thread_id,uploader_user_id,message_id,mime,width,height,bytes,thumb) VALUES($1,$2,$3,$4,'image/webp',1,1,'\\x00','\\x00')",
          [randomUUID(), target, uploader, message],
        ];
        const invalid = [
          // Not a participant; already joined to a message at birth.
          add(owner.user.id),
          add(member.user.id, sent.receipt.messageId),
          // What is stored never changes, and never moves to another message or person.
          ["UPDATE message_image SET bytes='\\x01' WHERE id=$1", [sent.image.id]],
          ["UPDATE message_image SET thumb='\\x01' WHERE id=$1", [sent.image.id]],
          [
            "UPDATE message_image SET uploader_user_id=$2 WHERE id=$1",
            [sent.image.id, other.user.id],
          ],
          ["UPDATE message_image SET message_id=$2 WHERE id=$1", [sent.image.id, foreign.id]],
          ["UPDATE message_image SET message_id=NULL WHERE id=$1", [sent.image.id]],
        ];
        for (const [sql, values] of invalid) {
          await client.query("SAVEPOINT invalid_write");
          await assert.rejects(client.query(sql, values), (error) => error.code === "23514", sql);
          await client.query("ROLLBACK TO SAVEPOINT invalid_write");
        }
        // A new picture cannot join another person's message, nor a second one the same message.
        await client.query("SAVEPOINT invalid_write");
        const [sql, values] = add(member.user.id);
        await client.query(sql, values);
        await assert.rejects(
          client.query("UPDATE message_image SET message_id=$2 WHERE id=$1", [
            values[0],
            foreign.id,
          ]),
          (error) => error.code === "23514",
        );
        await client.query("ROLLBACK TO SAVEPOINT invalid_write");
        await client.query("SAVEPOINT invalid_write");
        await client.query(sql, values);
        await assert.rejects(
          client.query("UPDATE message_image SET message_id=$2 WHERE id=$1", [
            values[0],
            sent.receipt.messageId,
          ]),
          (error) => error.code === "23505",
        );
        await client.query("ROLLBACK TO SAVEPOINT invalid_write");
        // Other formats, and sizes past the box, are not stored whatever the server sends.
        for (const shape of ["'image/png',1,1", "'image/webp',1601,1", "'image/webp',1,1201"]) {
          await client.query("SAVEPOINT invalid_write");
          await assert.rejects(
            client.query(
              `INSERT INTO message_image(id,thread_id,uploader_user_id,mime,width,height,bytes,thumb)
               VALUES($1,$2,$3,${shape},'\\x00','\\x00')`,
              [randomUUID(), thread, member.user.id],
            ),
            (error) => error.code === "23514",
            shape,
          );
          await client.query("ROLLBACK TO SAVEPOINT invalid_write");
        }
        // A message without text and without a picture does not survive its transaction.
        await client.query("SAVEPOINT invalid_write");
        const next = (
          await client.query(
            "UPDATE message_thread SET latest_sequence=latest_sequence+1 WHERE id=$1 RETURNING latest_sequence",
            [thread],
          )
        ).rows[0].latest_sequence;
        await client.query(
          "INSERT INTO message_message(id,thread_id,sender_user_id,sequence,body) VALUES($1,$2,$3,$4,'')",
          [randomUUID(), thread, member.user.id, next],
        );
        await assert.rejects(
          client.query("SET CONSTRAINTS ALL IMMEDIATE"),
          (error) => error.code === "23514" && /message_text_or_image_required/.test(error.message),
        );
        await client.query("ROLLBACK TO SAVEPOINT invalid_write");
        await client.query("ROLLBACK");
      } finally {
        await client.query("ROLLBACK").catch(() => {});
        client.release();
      }
      assert.deepEqual(await snapshot(), before);
      assert.deepEqual(await pictures(), stored);
    },
  );

  await t.test(
    "the export lists a picture by its private address, and erasing the account removes its pictures, sent and unsent",
    async () => {
      const exported = (
        await createAccountExportService(auth, pool).export(member.headers, ["messages"])
      ).messages.filter((row) => row.conversation === thread && row.photo);
      assert.deepEqual(
        exported.map((row) => [row.sentByMe, row.photo.path]),
        (await pictures()).map((picture) => [
          true,
          `/api/messaging/threads/${thread}/images/${picture.id}`,
        ]),
      );
      assert.deepEqual(
        [exported[0].body, exported[0].photo],
        ["", { path: exported[0].photo.path, width: 800, height: 1200 }],
      );
      assert.equal(JSON.stringify(exported).includes("bytes"), false);
      // She sees the same pictures in her own export, as the other side of the conversation.
      const hers = (
        await createAccountExportService(auth, pool).export(other.headers, ["messages"])
      ).messages.filter((row) => row.conversation === thread && row.photo);
      assert.deepEqual(
        hers.map((row) => [row.sentByMe, row.photo.path]),
        exported.map((row) => [false, row.photo.path]),
      );

      // One more upload that is never sent, then the erasure, inside a transaction that is
      // rolled back: the cases after this one still need the member.
      await messaging.attachImage(member.headers, thread, photo);
      const before = await snapshot(),
        stored = await pictures();
      assert.equal(stored.filter((picture) => picture.message_id === null).length, 1);
      assert.ok(stored.length >= 4);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await eraseAccountRows(
          client,
          { id: member.user.id, email: member.user.email },
          randomUUID(),
          owner.user.id,
          null,
        );
        assert.equal(
          (await client.query("SELECT count(*)::integer AS n FROM message_image")).rows[0].n,
          0,
        );
        const redacted = (
          await client.query(
            "SELECT DISTINCT body FROM message_message WHERE thread_id=$1 AND sender_user_id=$2",
            [thread, member.user.id],
          )
        ).rows;
        assert.deepEqual(redacted, [{ body: "[Poruka obrisana]" }]);
        // Her messages and the conversation itself stay, as before pictures existed.
        assert.ok(
          (
            await client.query(
              "SELECT count(*)::integer AS n FROM message_message WHERE thread_id=$1 AND sender_user_id=$2 AND body<>'[Poruka obrisana]'",
              [thread, other.user.id],
            )
          ).rows[0].n > 0,
        );
        await client.query("ROLLBACK");
      } finally {
        await client.query("ROLLBACK").catch(() => {});
        client.release();
      }
      assert.deepEqual(await snapshot(), before);
      assert.deepEqual(await pictures(), stored);
      // The redaction alone, as the database function does it, takes a sent picture with it.
      const direct = await pool.connect();
      try {
        await direct.query("BEGIN");
        await direct.query(
          `UPDATE auth_user SET name='Obrisan nalog',email=$2,"emailVerified"=false,image=NULL,
             profile_verified=false,approval='suspended',erased_at=clock_timestamp() WHERE id=$1`,
          [member.user.id, `erased-${randomUUID()}@ahibizz.invalid`],
        );
        await direct.query("UPDATE message_message SET body='[Poruka obrisana]' WHERE id=$1", [
          sent.receipt.messageId,
        ]);
        assert.equal(
          (await direct.query("SELECT 1 FROM message_image WHERE id=$1", [sent.image.id])).rowCount,
          0,
        );
        assert.equal(
          (await direct.query("SELECT count(*)::integer AS n FROM message_image")).rows[0].n,
          stored.length - 1,
        );
        await direct.query("ROLLBACK");
      } finally {
        await direct.query("ROLLBACK").catch(() => {});
        direct.release();
      }
      assert.deepEqual(await pictures(), stored);
    },
  );
}
