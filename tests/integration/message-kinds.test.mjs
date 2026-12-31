import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";

// Poruke i obavijesti, second round (migration 0119) against a real, isolated PostgreSQL schema:
// whose picture heads a conversation, a picture as a message, the card "Termin potvrđen", the
// answer to a review, the reminder of an appointment and the filters of the notification list.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated message kinds and the new notifications", { timeout: 180000 }, async (t) => {
    const configuration = integrationConfiguration(process.env),
      suffix = randomBytes(10).toString("hex"),
      schema = `ci_message_kinds_${suffix}`;
    const { Pool } = await import("pg"),
      administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool,
      created = false;
    const outside = async () =>
      (
        await administration.query(
          "SELECT schemaname,tablename FROM pg_catalog.pg_tables WHERE schemaname !~ '^pg_' AND schemaname <> 'information_schema' AND schemaname <> $1 ORDER BY schemaname,tablename",
          [schema],
        )
      ).rows;
    try {
      assert.deepEqual(
        (await administration.query("SELECT current_database() AS db,current_user AS role")).rows,
        [{ db: "ahibizz_ci", role: "ahibizz_ci" }],
      );
      const baseline = await outside();
      await administration.query(`CREATE SCHEMA "${schema}"`);
      created = true;
      pool = new Pool({ ...configuration, max: 6, options: `-c search_path=${schema}` });
      pool.on("error", () => {});
      const migrations = await loadMigrations();
      assert.ok(migrations.some((row) => row.version === "0119_message_kinds.sql"));
      await runMigrations({ pool, migrations });
      assert.deepEqual(await runMigrations({ pool, migrations }), { applied: [] });

      const { createAccountService } = await import("../../src/server/auth/index.ts");
      const { createMessagingService, MessagingAccessError } = await import(
        "../../src/server/messaging/index.ts"
      );
      const { writeBookingMessage, dailyPictureLimit } = await import(
        "../../src/server/messaging/service.ts"
      );
      const { readChatConversation, readChatThreadPage } = await import(
        "../../src/lib/messaging.ts"
      );
      const { saveReviewReply } = await import("../../src/server/review-replies.ts");
      const { remindOfAppointments, reminderVersion } = await import(
        "../../src/server/booking/reminder-worker.ts"
      );
      const { activityPage } = await import("../../src/server/account-activity.ts");
      const { activityLabel, activityText } = await import("../../src/lib/activity.ts");
      const { translator } = await import("../../src/lib/i18n/translate-catalog.ts");
      const { createAccountExportService } = await import("../../src/server/account-export.ts");

      const sessions = new Map();
      const auth = {
        api: { getSession: async ({ headers }) => sessions.get(headers.get("x-fixture")) ?? null },
      };
      const actor = async (name) => {
        const id = `kinds_${name}_${suffix}`,
          session = { id: `s_${id}`, userId: id, token: `t_${id}` };
        await pool.query(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
           VALUES($1,$2,$3,true,'member','approved')`,
          [id, `${name} Fixture`, `${name}@kinds-fixture.invalid`],
        );
        await pool.query(
          `INSERT INTO auth_session(id,"expiresAt",token,"userId") VALUES($1,now()+interval '1 hour',$2,$3)`,
          [session.id, session.token, id],
        );
        sessions.set(id, { session, user: { id } });
        // A phone that would get the push of whatever the bell is told.
        await pool.query(
          "INSERT INTO native_push_device(token,user_id,session_id) VALUES($1,$2,$3)",
          [randomBytes(24).toString("hex"), id, session.id],
        );
        return { id, headers: new Headers({ "x-fixture": id, "X-AhiBizz-Account-ID": id }) };
      };
      const [owner, member, other, quiet] = [
        await actor("Owner"),
        await actor("Member"),
        await actor("Other"),
        await actor("Quiet"),
      ];
      const category = randomUUID(),
        studio = randomUUID(),
        usluga = randomUUID();
      await pool.query(
        "INSERT INTO directory_category(id,name,slug) VALUES($1,'Kinds fixture','kinds-fixture')",
        [category],
      );
      await pool.query(
        `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,published_at)
         VALUES($1,$2,'Studio Sestre',$3,'Tuzla','published',now())`,
        [studio, owner.id, category],
      );
      await pool.query(
        "INSERT INTO booking_service(id,business_id,name,duration_minutes,price_minor) VALUES($1,$2,'Njega lica',45,0)",
        [usluga, studio],
      );
      const accounts = createAccountService({ auth, pool });
      const messaging = createMessagingService({ accounts, auth, pool });
      const deny = (run, status, code) =>
        assert.rejects(
          run,
          (error) =>
            error instanceof MessagingAccessError && error.status === status && error.code === code,
        );
      const count = async (sql, values = []) => (await pool.query(sql, values)).rows[0].n;
      const png = (width = 40, height = 30) =>
        sharp({ create: { width, height, channels: 3, background: "#3CCB8F" } })
          .png()
          .toBuffer();
      const webp512 = await sharp({
        create: { width: 512, height: 512, channels: 3, background: "#0A6E4B" },
      })
        .webp()
        .toBuffer();
      const entry = async (customer, startsAt, status = "confirmed") => {
        const id = randomUUID();
        await pool.query(
          `INSERT INTO booking_entry(id,business_id,business_owner_user_id,business_title,customer_user_id,
             created_by_user_id,kind,status,service_id,service_name,duration_minutes,timezone,starts_at,ends_at,client_name)
           VALUES($1,$2,$3,'Studio Sestre',$4,$4,'customer',$5,$7,'Njega lica',45,'Europe/Sarajevo',
             $6::timestamptz,$6::timestamptz+interval '45 minutes','Kupac')`,
          [id, studio, owner.id, customer.id, status, startsAt, usluga],
        );
        return id;
      };
      const pushes = (who, kind, action) =>
        count(
          `SELECT count(*)::integer AS n FROM push_delivery q JOIN account_activity a ON a.id=q.activity_id
           WHERE a.recipient_id=$1 AND a.kind=$2 AND a.action=$3`,
          [who.id, kind, action],
        );
      let thread;

      await t.test(
        "a conversation is headed by the business's logo for its customer and by the member for the owner",
        async () => {
          thread = (
            await messaging.open(
              member.headers,
              { kind: "business", targetId: studio },
              randomUUID(),
            )
          ).threadId;
          const mine = async () =>
            readChatThreadPage(await messaging.list(member.headers, { inbox: "personal" })).items[0]
              .image;
          const hers = async () =>
            readChatThreadPage(await messaging.list(owner.headers, { inbox: "business" })).items[0]
              .image;
          assert.deepEqual(await mine(), {
            kind: "business",
            businessId: studio,
            logoVersion: null,
          });
          await pool.query(
            `INSERT INTO directory_business_image(business_id,kind,slot,bytes,mime,width,height,version)
             SELECT b.id,'logo',0,$2,'image/webp',512,512,b.version FROM directory_business b WHERE b.id=$1`,
            [studio, webp512],
          );
          assert.deepEqual(await mine(), { kind: "business", businessId: studio, logoVersion: 1 });
          // The owner sees the member: her photo only while her profile is public.
          assert.deepEqual(await hers(), {
            kind: "person",
            personId: member.id,
            photoVersion: null,
          });
          await pool.query(
            "INSERT INTO personal_profile(user_id,version,is_public,birth_date) VALUES($1,1,true,DATE '1990-01-01')",
            [member.id],
          );
          await pool.query(
            `INSERT INTO personal_profile_image(user_id,kind,bytes,mime,width,height,version)
             VALUES($1,'photo',$2,'image/webp',512,512,7)`,
            [member.id, webp512],
          );
          assert.deepEqual(await hers(), { kind: "person", personId: member.id, photoVersion: 7 });
          await pool.query("UPDATE personal_profile SET is_public=false WHERE user_id=$1", [
            member.id,
          ]);
          assert.deepEqual(await hers(), {
            kind: "person",
            personId: member.id,
            photoVersion: null,
          });
        },
      );

      let picture;
      await t.test(
        "a picture is a message of its own, safe to repeat, read only by the two sides",
        async () => {
          const key = randomUUID(),
            sent = await messaging.sendImage(member.headers, thread, await png(), key);
          assert.equal(sent.created, true);
          picture = sent.message;
          assert.deepEqual(
            { ...picture, id: null, createdAt: null },
            {
              id: null,
              sequence: 1,
              body: "",
              createdAt: null,
              from: "me",
              kind: "image",
              image: { width: 40, height: 30 },
            },
          );
          // The same key returns the same message, whatever bytes come with it.
          const again = await messaging.sendImage(member.headers, thread, await png(20, 20), key);
          assert.deepEqual(again, { message: picture, created: false });
          assert.equal(await count("SELECT count(*)::integer AS n FROM message_message"), 1);
          await deny(
            () => messaging.send(member.headers, thread, { body: "Isti ključ" }, key),
            409,
            "IDEMPOTENCY_CONFLICT",
          );
          await deny(
            () =>
              messaging.sendImage(member.headers, thread, Buffer.from("nije slika"), randomUUID()),
            400,
            "MEDIA_INVALID",
          );
          const read = readChatConversation(await messaging.read(owner.headers, thread, {}));
          assert.deepEqual(read.items, [{ ...picture, from: "peer" }]);
          assert.deepEqual(read.thread.lastMessage, {
            body: "",
            createdAt: picture.createdAt,
            kind: "image",
          });
          for (const who of [member, owner]) {
            const bytes = await messaging.image(who.headers, thread, picture.id);
            assert.equal(bytes.subarray(0, 4).toString("latin1"), "RIFF");
            assert.equal(bytes.subarray(8, 12).toString("latin1"), "WEBP");
          }
          await deny(
            () => messaging.image(other.headers, thread, picture.id),
            404,
            "THREAD_NOT_FOUND",
          );
          await deny(
            () => messaging.image(member.headers, thread, randomUUID()),
            404,
            "MESSAGE_NOT_FOUND",
          );
          // The owner is told as of any message, and the bell says "Slika".
          const bell = (await activityPage(pool, owner.id, 1)).items;
          assert.deepEqual(
            bell.map((row) => [row.kind, row.preview]),
            [["message", ""]],
          );
          assert.equal(activityText(bell[0], translator("bs")), "Studio Sestre: Slika.");
        },
      );

      await t.test(
        "whatever stops a text message stops a picture, with the same code",
        async () => {
          const both = async (who, id, status, code) => {
            const before = await count("SELECT count(*)::integer AS n FROM message_message");
            await deny(
              () => messaging.send(who.headers, id, { body: "Tekst" }, randomUUID()),
              status,
              code,
            );
            await deny(
              async () => messaging.sendImage(who.headers, id, await png(), randomUUID()),
              status,
              code,
            );
            assert.equal(await count("SELECT count(*)::integer AS n FROM message_message"), before);
          };
          // The owner closes this conversation.
          await messaging.block(owner.headers, thread, { blocked: true }, randomUUID());
          await both(member, thread, 409, "MESSAGING_BLOCKED");
          await messaging.block(owner.headers, thread, { blocked: false }, randomUUID());
          // The other side is suspended: the conversation is closed.
          await pool.query("UPDATE auth_user SET approval='suspended' WHERE id=$1", [owner.id]);
          await both(member, thread, 409, "CONVERSATION_UNAVAILABLE");
          await pool.query("UPDATE auth_user SET approval='approved' WHERE id=$1", [owner.id]);
          // A person who takes no messages: her choice, told the same way.
          await pool.query(
            "INSERT INTO personal_profile(user_id,version,is_public,birth_date) VALUES($1,1,true,DATE '1990-01-01')",
            [other.id],
          );
          const personal = (
            await messaging.open(
              member.headers,
              { kind: "person", targetId: other.id },
              randomUUID(),
            )
          ).threadId;
          await pool.query(
            `INSERT INTO auth_account_preferences(user_id,message_policy) VALUES($1,'nobody')
             ON CONFLICT (user_id) DO UPDATE SET message_policy='nobody'`,
            [other.id],
          );
          await both(member, personal, 409, "MESSAGE_NOT_ACCEPTED");
          // Someone outside the conversation is refused before the picture is decoded: a broken
          // one gets the same answer as a real one.
          for (const picture of [await png(), Buffer.alloc(8)])
            await deny(
              () => messaging.sendImage(other.headers, thread, picture, randomUUID()),
              404,
              "THREAD_NOT_FOUND",
            );
          // Twenty pictures a day; text still goes.
          for (let n = 1; n < dailyPictureLimit; n++)
            await messaging.sendImage(member.headers, thread, await png(), randomUUID());
          await deny(
            async () => messaging.sendImage(member.headers, thread, await png(), randomUUID()),
            429,
            "MESSAGING_RATE_LIMIT",
          );
          await messaging.send(member.headers, thread, { body: "Selam" }, randomUUID());
          assert.equal(
            await count("SELECT count(*)::integer AS n FROM message_picture"),
            dailyPictureLimit,
          );
        },
      );

      await t.test(
        "a voice message is heard by the two sides, reads as a line elsewhere and goes when deleted",
        async () => {
          const speaker = await actor("Speaker");
          const talk = (
              await messaging.open(
                speaker.headers,
                { kind: "business", targetId: studio },
                randomUUID(),
              )
            ).threadId,
            sound = Buffer.concat([Buffer.from("\0\0\0\x18ftypM4A ", "latin1"), randomBytes(200)]),
            told = { durationMs: 7200, levels: "0f8a" },
            key = randomUUID();
          const sent = await messaging.sendVoice(speaker.headers, talk, sound, told, key);
          assert.equal(sent.created, true);
          assert.deepEqual(
            { ...sent.message, id: null, createdAt: null },
            {
              id: null,
              sequence: 1,
              body: "Glasovna poruka",
              createdAt: null,
              from: "me",
              kind: "audio",
              voice: told,
            },
          );
          assert.deepEqual(await messaging.sendVoice(speaker.headers, talk, sound, told, key), {
            message: sent.message,
            created: false,
          });
          const read = readChatConversation(await messaging.read(owner.headers, talk, {}));
          assert.deepEqual(read.items, [{ ...sent.message, from: "peer" }]);
          assert.equal(read.thread.lastMessage.kind, "audio");
          for (const who of [speaker, owner])
            assert.deepEqual(await messaging.voice(who.headers, talk, sent.message.id), {
              bytes: sound,
              mime: "audio/mp4",
            });
          await deny(
            () => messaging.voice(other.headers, talk, sent.message.id),
            404,
            "THREAD_NOT_FOUND",
          );
          await deny(
            () => messaging.sendVoice(other.headers, talk, sound, told, randomUUID()),
            404,
            "THREAD_NOT_FOUND",
          );
          await deny(
            () =>
              messaging.sendVoice(speaker.headers, talk, Buffer.from("<html>"), told, randomUUID()),
            400,
            "MEDIA_INVALID",
          );
          await deny(
            () =>
              messaging.sendVoice(
                speaker.headers,
                talk,
                sound,
                { ...told, durationMs: 180001 },
                randomUUID(),
              ),
            400,
            "INVALID_MESSAGING_INPUT",
          );
          const bell = (await activityPage(pool, owner.id, 1)).items.find(
            (row) => row.preview === "Glasovna poruka",
          );
          assert.equal(activityText(bell, translator("de")), "Studio Sestre: Sprachnachricht.");
          // A hundred a day; a blocked conversation takes none.
          await messaging.block(owner.headers, talk, { blocked: true }, randomUUID());
          await deny(
            () => messaging.sendVoice(speaker.headers, talk, sound, told, randomUUID()),
            409,
            "MESSAGING_BLOCKED",
          );
          await messaging.block(owner.headers, talk, { blocked: false }, randomUUID());
          // Reported before it was deleted: the sound stays with the report and nowhere else.
          const report = randomUUID();
          await pool.query(
            `INSERT INTO support_request(id,actor_id,subject,reference,details)
             VALUES($1,$2,'conversation',$3,'Prijava razgovora za provjeru.')`,
            [report, owner.id, talk],
          );
          await messaging.remove(speaker.headers, talk, sent.message.id);
          await deny(
            () => messaging.voice(owner.headers, talk, sent.message.id),
            404,
            "MESSAGE_NOT_FOUND",
          );
          assert.equal(await count("SELECT count(*)::integer AS n FROM message_voice"), 0);
          assert.deepEqual(
            (
              await pool.query("SELECT voice FROM message_deleted_copy WHERE report_id=$1", [
                report,
              ])
            ).rows,
            [{ voice: sound }],
          );
          const left = readChatConversation(await messaging.read(owner.headers, talk, {}));
          assert.equal(left.items[0].kind, "text");
          assert.equal(left.thread.lastMessage.kind, "text");
          await pool.query("DELETE FROM support_request WHERE id=$1", [report]);
          // As before this test, for the counts of the next ones.
          await pool.query("DELETE FROM account_activity WHERE subject_id=$1", [talk]);
        },
      );

      let confirmed;
      await t.test(
        "a confirmed appointment stands as a card in the conversation, once, and follows its state",
        async () => {
          // `other` never wrote to the business: the conversation is made for the card.
          confirmed = await entry(other, "2031-03-11T09:00:00.000Z");
          const told = await count(
            "SELECT count(*)::integer AS n FROM account_activity WHERE recipient_id=$1",
            [other.id],
          );
          const messageId = await writeBookingMessage(pool, confirmed);
          assert.match(messageId, /^[0-9a-f-]{36}$/);
          assert.equal(await writeBookingMessage(pool, confirmed), null);
          const list = readChatThreadPage(
            await messaging.list(other.headers, { inbox: "personal" }),
          );
          const made = list.items.find((item) => item.kind === "business");
          assert.equal(made.unreadCount, 1);
          assert.deepEqual(made.lastMessage.kind, "booking");
          const card = async () =>
            readChatConversation(await messaging.read(other.headers, made.id, {})).items;
          assert.deepEqual(await card(), [
            {
              id: messageId,
              sequence: 1,
              body: "Termin potvrđen",
              createdAt: (await card())[0].createdAt,
              from: "peer",
              kind: "booking",
              booking: {
                entryId: confirmed,
                startsAt: "2031-03-11T09:00:00.000Z",
                endsAt: "2031-03-11T09:45:00.000Z",
                timezone: "Europe/Sarajevo",
                serviceName: "Njega lica",
                status: "confirmed",
              },
            },
          ]);
          // The card is no second notification and no push of its own.
          assert.equal(
            await count(
              "SELECT count(*)::integer AS n FROM account_activity WHERE recipient_id=$1",
              [other.id],
            ),
            told,
          );
          assert.equal(
            await count("SELECT count(*)::integer AS n FROM push_delivery WHERE message_id=$1", [
              messageId,
            ]),
            0,
          );
          // In a conversation that exists it is the next message.
          const second = await entry(member, "2031-03-12T09:00:00.000Z");
          await writeBookingMessage(pool, second);
          const mine = readChatConversation(await messaging.read(member.headers, thread, {}));
          assert.equal(mine.items.at(-1).booking.entryId, second);
          assert.equal(mine.items.at(-1).sequence, mine.thread.latestSequence);
          // Not for a request that still waits, and not while either side blocks the other.
          assert.equal(
            await writeBookingMessage(
              pool,
              await entry(quiet, "2031-03-13T09:00:00.000Z", "requested"),
            ),
            null,
          );
          const blocked = await entry(quiet, "2031-03-14T09:00:00.000Z");
          await pool.query("INSERT INTO people_block(actor_id,target_id) VALUES($1,$2)", [
            quiet.id,
            owner.id,
          ]);
          assert.equal(await writeBookingMessage(pool, blocked), null);
          await pool.query("DELETE FROM people_block WHERE actor_id=$1", [quiet.id]);
          await messaging.block(owner.headers, thread, { blocked: true }, randomUUID());
          assert.equal(
            await writeBookingMessage(pool, await entry(member, "2031-03-15T09:00:00.000Z")),
            null,
          );
          await messaging.block(owner.headers, thread, { blocked: false }, randomUUID());
          assert.equal(
            await count("SELECT count(*)::integer AS n FROM message_thread WHERE left_user_id=$1", [
              quiet.id,
            ]),
            0,
          );
          // A cancelled appointment shows as cancelled on the same card.
          await pool.query(
            "UPDATE booking_entry SET status='cancelled',version=version+1 WHERE id=$1",
            [confirmed],
          );
          assert.equal((await card())[0].booking.status, "cancelled");
        },
      );

      await t.test(
        "the card waits for a message being sent in the same conversation and is then written",
        async () => {
          const appointment = await entry(member, "2031-03-16T09:00:00.000Z");
          const sending = await pool.connect();
          let card;
          try {
            // The locks of a sent message, in its order: both people, then the business.
            await sending.query("BEGIN");
            await sending.query(
              "SELECT id FROM auth_user WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE",
              [[member.id, owner.id]],
            );
            card = writeBookingMessage(pool, appointment);
            card.catch(() => {});
            const { pid } = (await sending.query("SELECT pg_backend_pid() AS pid")).rows[0];
            for (let tries = 0; ; tries++) {
              const waiting = await count(
                "SELECT count(*)::integer AS n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))",
                [pid],
              );
              if (waiting) break;
              assert.ok(tries < 200, "The card never reached the held rows.");
              await new Promise((resolve) => setTimeout(resolve, 5));
            }
            await sending.query("SET LOCAL lock_timeout='300ms'");
            await sending.query("SELECT id FROM directory_business WHERE id=$1 FOR UPDATE", [
              studio,
            ]);
            await sending.query("COMMIT");
          } finally {
            await sending.query("ROLLBACK");
            sending.release();
          }
          const mine = readChatConversation(await messaging.read(member.headers, thread, {}));
          assert.equal(mine.items.at(-1).id, await card);
          assert.equal(mine.items.at(-1).booking.entryId, appointment);
        },
      );

      await t.test(
        "the owner's first answer to a review tells its author once, under her choice for messages",
        async () => {
          const review = async (who) => {
            const id = randomUUID();
            await pool.query(
              `INSERT INTO business_review(id,business_id,author_user_id,rating,body,visit_date,version)
               VALUES($1,$2,$3,5,'Dobro QA: uredno, brzo i ljubazno, preporuka.',current_date,1)`,
              [id, studio, who.id],
            );
            return id;
          };
          const told = (who) =>
            count(
              "SELECT count(*)::integer AS n FROM account_activity WHERE recipient_id=$1 AND kind='review'",
              [who.id],
            );
          const first = await review(other);
          // An answer whose notice cannot be written is not written either, so the next try is
          // still the first answer and the member is told.
          await pool.query(
            "ALTER TABLE account_activity ADD CONSTRAINT no_reply_fixture CHECK (action<>'reply') NOT VALID",
          );
          await assert.rejects(saveReviewReply(pool, owner.id, first, "Hvala na recenziji!"), {
            constraint: "no_reply_fixture",
          });
          await pool.query("ALTER TABLE account_activity DROP CONSTRAINT no_reply_fixture");
          assert.equal(await saveReviewReply(pool, owner.id, first, "Hvala na recenziji!"), true);
          assert.equal(await told(other), 1);
          assert.equal(await pushes(other, "review", "reply"), 1);
          // A changed answer, and one written again after it was removed, tell nothing more.
          assert.equal(await saveReviewReply(pool, owner.id, first, "Hvala ti!"), true);
          assert.equal(await saveReviewReply(pool, owner.id, first, ""), true);
          assert.equal(await saveReviewReply(pool, owner.id, first, "Hvala još jednom."), true);
          assert.equal(await told(other), 1);
          // Somebody else cannot answer, and nothing is told.
          assert.equal(await saveReviewReply(pool, member.id, first, "Nije moje"), false);
          const row = (await activityPage(pool, other.id, 1)).items.find(
            (item) => item.kind === "review",
          );
          assert.deepEqual(
            [
              row.action,
              row.subjectId,
              row.businessId,
              row.businessTitle,
              row.subjectName,
              row.unread,
            ],
            ["reply", first, studio, "Studio Sestre", null, true],
          );
          assert.equal(activityLabel(row), "Odgovor na recenziju");
          assert.equal(
            activityText(row, translator("bs")),
            "Studio Sestre ti je odgovorio na recenziju.",
          );
          // A hidden review, and a removed answer, take the row out of the bell.
          await pool.query("UPDATE business_review SET hidden=true,version=version+1 WHERE id=$1", [
            first,
          ]);
          assert.equal(
            (await activityPage(pool, other.id, 1)).items.some((item) => item.kind === "review"),
            false,
          );
          // "Poruke" switched off: the bell is told, the phone is not.
          await pool.query(
            `INSERT INTO auth_account_preferences(user_id,push_messages) VALUES($1,false)
             ON CONFLICT (user_id) DO UPDATE SET push_messages=false`,
            [quiet.id],
          );
          const silent = await review(quiet);
          assert.equal(await saveReviewReply(pool, owner.id, silent, "Hvala!"), true);
          assert.equal(await told(quiet), 1);
          assert.equal(await pushes(quiet, "review", "reply"), 0);
        },
      );

      await t.test(
        "the reminder is written once, the evening before, and follows the choice for bookings",
        async () => {
          // 17:30 in Sarajevo on 10 March 2031; the appointment of `other` was cancelled above.
          const evening = new Date("2031-03-10T16:30:00.000Z");
          const noon = "2031-03-11T12:00:00.000Z",
            three = "2031-03-11T15:00:00.000Z";
          const minute = (iso) => Date.parse(iso) / 60_000;
          const tomorrow = await entry(member, noon);
          await entry(member, "2031-03-11T14:00:00.000Z", "requested");
          await pool.query(
            `INSERT INTO auth_account_preferences(user_id,push_bookings) VALUES($1,false)
             ON CONFLICT (user_id) DO UPDATE SET push_bookings=false`,
            [quiet.id],
          );
          const silent = await entry(quiet, three);
          const reminders = () =>
            pool
              .query(
                "SELECT recipient_id AS who,subject_id AS entry,version FROM account_activity WHERE action='reminder' ORDER BY recipient_id",
              )
              .then((result) => result.rows);
          // Too early in the day, and the evening two days before, write nothing.
          assert.equal(await remindOfAppointments(pool, new Date("2031-03-10T15:59:00.000Z")), 0);
          assert.equal(await remindOfAppointments(pool, new Date("2031-03-09T16:30:00.000Z")), 0);
          assert.equal(await remindOfAppointments(pool, evening), 2);
          assert.equal(await remindOfAppointments(pool, evening), 0);
          assert.equal(await remindOfAppointments(pool, new Date("2031-03-10T18:00:00.000Z")), 0);
          assert.deepEqual(
            await reminders(),
            [
              { who: member.id, entry: tomorrow, version: reminderVersion + minute(noon) },
              { who: quiet.id, entry: silent, version: reminderVersion + minute(three) },
            ].sort((a, b) => a.who.localeCompare(b.who)),
          );
          assert.equal(await pushes(member, "service", "reminder"), 1);
          assert.equal(await pushes(quiet, "service", "reminder"), 0);
          const row = (await activityPage(pool, member.id, 1)).items.find(
            (item) => item.action === "reminder",
          );
          assert.equal(activityLabel(row), "Podsjetnik");
          assert.equal(
            activityText(row, translator("bs")),
            "Sutra u 13:00 imaš termin: Studio Sestre.",
          );
          // Moved to another day (the owner's "reschedule"): the reminder of the old time is
          // not shown as one of the new, and the new evening writes its own.
          const shown = async () =>
            (await activityPage(pool, member.id, 1)).items
              .filter((item) => item.action === "reminder")
              .map((item) => activityText(item, translator("bs")));
          await pool.query(
            `UPDATE booking_entry SET starts_at='2031-03-17T10:00:00.000Z',
               ends_at='2031-03-17T10:45:00.000Z',version=version+1 WHERE id=$1`,
            [tomorrow],
          );
          assert.deepEqual(await shown(), []);
          assert.equal(await remindOfAppointments(pool, evening), 0);
          assert.equal(await remindOfAppointments(pool, new Date("2031-03-16T16:30:00.000Z")), 1);
          assert.deepEqual(await shown(), ["Sutra u 11:00 imaš termin: Studio Sestre."]);
          // A proposal of another time is told with the time offered, not the one asked for.
          const waits = await entry(member, "2031-03-20T13:30:00.000Z", "requested");
          await pool.query(
            `UPDATE booking_entry SET proposed_starts_at='2031-03-20T15:00:00.000Z',
               proposed_ends_at='2031-03-20T15:45:00.000Z' WHERE id=$1`,
            [waits],
          );
          await pool.query(
            `INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id)
             VALUES($1,'service',$2,900,'propose',$3)`,
            [member.id, waits, studio],
          );
          const offered = activityText(
            (await activityPage(pool, member.id, 1)).items.find(
              (item) => item.action === "propose",
            ),
            translator("bs"),
          );
          assert.match(offered, /16:00/);
          assert.doesNotMatch(offered, /14:30/);
          await pool.query("DELETE FROM account_activity WHERE subject_id=$1", [waits]);
          await pool.query("DELETE FROM booking_entry WHERE id=$1", [waits]);
          // A cancelled appointment is no longer reminded of.
          await pool.query(
            "UPDATE booking_entry SET status='cancelled',version=version+1 WHERE id=$1",
            [tomorrow],
          );
          assert.equal(
            (await activityPage(pool, member.id, 1)).items.some(
              (item) => item.action === "reminder",
            ),
            false,
          );
        },
      );

      await t.test(
        "the list is filtered by group while the unread count stays the whole count",
        async () => {
          // The owner has the member's messages; give her a request for an appointment too.
          const asked = await entry(member, "2031-04-01T09:00:00.000Z", "requested");
          await pool.query(
            `INSERT INTO booking_entry_event(id,entry_id,actor_user_id,action,previous_status,next_status,
               previous_version,next_version) VALUES($1,$2,$3,'create',NULL,'requested',0,1)`,
            [randomUUID(), asked, member.id],
          );
          const all = await activityPage(pool, owner.id, 1);
          assert.deepEqual(all.items.map((row) => row.kind).sort(), ["message", "service"]);
          assert.equal(all.unread, 2);
          for (const [group, kinds] of [
            ["bookings", ["service"]],
            ["messages", ["message"]],
            ["offers", []],
          ]) {
            const page = await activityPage(pool, owner.id, 1, group);
            assert.deepEqual(
              page.items.map((row) => row.kind),
              kinds,
              group,
            );
            assert.equal(page.unread, 2, group);
            assert.equal(page.hasMore, false);
          }
          const message = all.items.find((row) => row.kind === "message");
          assert.equal(message.preview, "Selam");
          assert.equal(activityText(message, translator("bs")), "Studio Sestre: Selam.");
        },
      );

      await t.test(
        "the export counts the pictures, and erasing the sender takes them with her messages",
        async () => {
          const exported = (
            await createAccountExportService(auth, pool).export(member.headers, ["messages"])
          ).messages;
          assert.equal(
            exported.filter((row) => row.kind === "image" && row.pictures === 1).length,
            dailyPictureLimit,
          );
          assert.ok(exported.every((row) => !("bytes" in row)));
          await pool.query(
            `UPDATE auth_user SET erased_at=now(),approval='suspended',"emailVerified"=false,
             name='Obrisan nalog',email=$2 WHERE id=$1`,
            [member.id, `erased-${randomUUID()}@ahibizz.invalid`],
          );
          await pool.query(
            "UPDATE message_message SET body='[Poruka obrisana]' WHERE sender_user_id=$1",
            [member.id],
          );
          assert.equal(await count("SELECT count(*)::integer AS n FROM message_picture"), 0);
          const read = readChatConversation(await messaging.read(owner.headers, thread, {}));
          assert.deepEqual(
            read.items.slice(0, 2).map((item) => [item.kind, item.body, "image" in item]),
            [
              ["text", "[Poruka obrisana]", false],
              ["text", "[Poruka obrisana]", false],
            ],
          );
          await deny(
            () => messaging.image(owner.headers, thread, picture.id),
            404,
            "MESSAGE_NOT_FOUND",
          );
        },
      );

      await t.test(
        "one phone gets the notifications of both accounts signed in on it",
        async () => {
          const { applyNativePush } = await import("../../src/server/push/native.ts");
          const phone = randomBytes(24).toString("hex");
          const change = { action: "register", token: phone };
          const holders = async () =>
            (
              await pool.query(
                "SELECT user_id FROM native_push_device WHERE token=$1 ORDER BY user_id",
                [phone],
              )
            ).rows.map((row) => row.user_id);
          const both = [`s_${owner.id}`, `s_${quiet.id}`];
          await applyNativePush(pool, owner.id, both[0], change, both);
          assert.deepEqual(await holders(), [owner.id, quiet.id].sort());
          // Another person signs in on that phone and neither account is on it any more.
          await applyNativePush(pool, other.id, `s_${other.id}`, change, [`s_${other.id}`]);
          assert.deepEqual(await holders(), [other.id]);
          await applyNativePush(pool, owner.id, both[0], change, both);
          await applyNativePush(
            pool,
            quiet.id,
            both[1],
            { action: "unregister", token: phone },
            both,
          );
          assert.deepEqual(await holders(), []);
        },
      );

      await t.test(
        "a conversation is deleted for one side only, an own message for both",
        async () => {
          const talk = (
            await messaging.open(
              quiet.headers,
              { kind: "business", targetId: studio },
              randomUUID(),
            )
          ).threadId;
          const say = async (who, body) =>
            (await messaging.send(who.headers, talk, { body }, randomUUID())).messageId;
          const listed = async (who, inbox) =>
            readChatThreadPage(await messaging.list(who.headers, { inbox })).items.find(
              (row) => row.id === talk,
            );
          const bodies = async (who) =>
            readChatConversation(await messaging.read(who.headers, talk, {})).items.map(
              (row) => row.body,
            );
          const bell = async (who) =>
            (await activityPage(pool, who.id, 1)).items.filter((row) => row.subjectId === talk)
              .length;
          const first = await say(quiet, "Prva");
          await say(owner, "Druga");
          const shot = (await messaging.sendImage(quiet.headers, talk, await png(), randomUUID()))
            .message;

          // Her own message only, by its real sender, in this conversation; a repeat is harmless.
          await deny(() => messaging.remove(owner.headers, talk, first), 404, "MESSAGE_NOT_FOUND");
          await deny(() => messaging.remove(other.headers, talk, first), 404, "THREAD_NOT_FOUND");
          await messaging.remove(quiet.headers, talk, first);
          await messaging.remove(quiet.headers, talk, first);
          await messaging.remove(quiet.headers, talk, shot.id);
          for (const who of [quiet, owner]) {
            assert.deepEqual(await bodies(who), [
              "[Poruka obrisana]",
              "Druga",
              "[Poruka obrisana]",
            ]);
            await deny(() => messaging.image(who.headers, talk, shot.id), 404, "MESSAGE_NOT_FOUND");
          }
          assert.equal(await count("SELECT count(*)::integer AS n FROM message_deleted_copy"), 0);
          assert.equal(
            await count(
              "SELECT count(*)::integer AS n FROM push_delivery WHERE message_id=ANY($1::uuid[])",
              [[first, shot.id]],
            ),
            0,
          );
          // The text still changes in no other way, and an appointment's card not at all.
          await assert.rejects(
            pool.query("UPDATE message_message SET body='Drugo' WHERE id=$1", [first]),
            /message_history_is_immutable/,
          );
          await assert.rejects(
            pool.query(
              `UPDATE message_message SET body='[Poruka obrisana]' WHERE id=(SELECT m.id FROM message_message m
               JOIN auth_user u ON u.id=m.sender_user_id AND u.erased_at IS NULL WHERE m.kind='booking' LIMIT 1)`,
            ),
            /message_history_is_immutable/,
          );

          // Once reported, what is deleted stays with the report, and goes with it.
          const report = randomUUID();
          await pool.query(
            "INSERT INTO support_request(id,actor_id,subject,reference,details) VALUES($1,$2,'conversation',$3,'Uvreda')",
            [report, owner.id, talk],
          );
          const insult = await say(quiet, "Uvreda");
          await messaging.remove(quiet.headers, talk, insult);
          assert.deepEqual(
            (await pool.query("SELECT report_id,body FROM message_deleted_copy")).rows,
            [{ report_id: report, body: "Uvreda" }],
          );
          await pool.query("DELETE FROM support_request WHERE id=$1", [report]);
          assert.equal(await count("SELECT count(*)::integer AS n FROM message_deleted_copy"), 0);

          // The owner deletes the conversation: hers is empty, the customer's is whole.
          await deny(() => messaging.clear(other.headers, talk), 404, "THREAD_NOT_FOUND");
          assert.equal(await bell(owner), 1);
          await messaging.clear(owner.headers, talk);
          assert.equal(await listed(owner, "business"), undefined);
          assert.equal(await bell(owner), 0);
          assert.deepEqual(await bodies(owner), []);
          assert.equal((await bodies(quiet)).length, 4);
          assert.ok(await listed(quiet, "personal"));
          // A new message brings it back with nothing of before.
          await say(quiet, "Opet ja");
          const back = await listed(owner, "business");
          assert.equal(back.unreadCount, 1);
          assert.equal(back.lastMessage.body, "Opet ja");
          assert.deepEqual(await bodies(owner), ["Opet ja"]);
        },
      );

      assert.deepEqual(await outside(), baseline);

      await t.test(
        "the owner of a published business is greeted once, by one message",
        async () => {
          const { welcomeOwner, welcomeText } = await import("../../src/server/welcome-message.ts");
          const administration = await actor("Administration"),
            greeted = await actor("Greeted"),
            shop = { id: randomUUID(), title: "Radnja Primjer" };
          await pool.query(
            `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,published_at)
           VALUES($1,$2,$3,$4,'Tuzla','published',now())`,
            [shop.id, greeted.id, shop.title, category],
          );
          await welcomeOwner(administration.headers, shop, messaging);
          await welcomeOwner(administration.headers, shop, messaging);
          const { items } = readChatThreadPage(
            await messaging.list(greeted.headers, { inbox: "business" }),
          );
          assert.equal(items.length, 1);
          assert.equal(items[0].unreadCount, 1);
          const read = readChatConversation(await messaging.read(greeted.headers, items[0].id, {}));
          assert.deepEqual(
            read.items.map((message) => message.body),
            [welcomeText(shop.title)],
          );
          // A business of the administration itself: no message to oneself.
          await deny(
            () => welcomeOwner(greeted.headers, shop, messaging),
            400,
            "SELF_MESSAGE_NOT_ALLOWED",
          );
        },
      );
    } finally {
      try {
        if (pool) await pool.end();
        if (created) await administration.query(`DROP SCHEMA "${schema}" CASCADE`);
      } finally {
        await administration.end();
      }
    }
  });
}
