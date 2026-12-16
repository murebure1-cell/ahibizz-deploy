import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/**
 * "Ko ti može pisati" against the real database. `other` is the person who chooses, `member`
 * already shares the personal conversation `personal` with her, and `owner` has none.
 * Everything changed here is put back, because the cases after this one count rows.
 */
export async function testMessagePolicy(
  t,
  {
    pool,
    auth,
    messaging,
    directory,
    category,
    baseURL,
    owner,
    member,
    other,
    personal,
    deny,
    snapshot,
  },
) {
  const { createMessagePolicyService, createMessagePolicyHttpHandler } = await import(
    "../../src/server/message-policy.ts"
  );
  const { readMessagePolicy } = await import("../../src/lib/message-policy.ts");
  const { readChatThread } = await import("../../src/lib/messaging.ts");
  const policy = createMessagePolicyService(auth, pool);
  const she = other;
  const bound = (actor) => {
    const headers = new Headers(actor.headers);
    headers.set("X-AhiBizz-Account-ID", actor.user.id);
    return headers;
  };
  const send = (actor, threadId, body) =>
    messaging.send(actor.headers, threadId, { body }, randomUUID());
  const thread = async (actor, id) =>
    readChatThread((await messaging.read(actor.headers, id, {})).thread);
  const ask = (actor, personId = she.user.id) => messaging.request(actor.headers, { personId });
  const answer = async (target, action, actor = she) =>
    readMessagePolicy(await policy.person(bound(actor), target.user.id, { action }));
  const choose = async (value, actor = she) =>
    readMessagePolicy(await policy.change(bound(actor), { policy: value }));
  const refused = (action, code) =>
    assert.rejects(action, (error) => error.status === 409 && error.code === code);
  const permissions = async () =>
    (
      await pool.query(
        "SELECT owner_id,sender_id,status FROM message_permission ORDER BY owner_id,sender_id",
      )
    ).rows;
  // What a request must never touch: queued pushes and activity entries.
  const side = async () =>
    (
      await pool.query(
        "SELECT (SELECT count(*)::integer FROM push_delivery) AS push,(SELECT count(*)::integer FROM account_activity) AS activity",
      )
    ).rows[0];
  const toHer = { kind: "person", targetId: she.user.id };
  const ids = (people) => people.map((person) => person.id).sort();
  let ownerThread;
  let connection;

  try {
    await pool.query(
      "UPDATE personal_profile SET is_public=true,version=version+1 WHERE user_id=$1",
      [she.user.id],
    );

    await t.test(
      "a limit is kept with the options for sisters off and refuses a stranger and an earlier sender alike; a request is a row without text, message, push or activity",
      async () => {
        assert.deepEqual(readMessagePolicy(await policy.read(bound(she))), {
          policy: "everyone",
          allowed: [],
          allowedCount: 0,
          requests: [],
          requestCount: 0,
          friends: [],
          blockedCount: 0,
        });
        // Nobody asks a person who takes messages from everyone.
        assert.deepEqual(await ask(owner), { status: "allowed" });
        assert.deepEqual(await permissions(), []);
        assert.equal((await choose("allowed")).policy, "allowed");
        assert.deepEqual(
          (
            await pool.query(
              "SELECT sisters_benefits,message_policy FROM auth_account_preferences WHERE user_id=$1",
              [she.user.id],
            )
          ).rows,
          [{ sisters_benefits: false, message_policy: "allowed" }],
        );
        const before = await snapshot(),
          quiet = await side();
        // The refusal names her, as her public profile does, and offers the request.
        await assert.rejects(
          () => messaging.open(owner.headers, toHer, randomUUID()),
          (error) =>
            error.status === 409 &&
            error.code === "MESSAGE_REQUEST_REQUIRED" &&
            error.detail?.name === she.user.name &&
            error.detail.requested === undefined,
        );
        let view = await thread(member, personal.threadId);
        assert.deepEqual([view.canSend, view.blocked, view.contact], [false, false, "request"]);
        await deny(
          () => send(member, personal.threadId, "Bez dopuštenja"),
          409,
          "MESSAGE_REQUEST_REQUIRED",
        );
        // Her own side of the same conversation is open: the other person limits nothing.
        view = await thread(she, personal.threadId);
        assert.deepEqual([view.canSend, "contact" in view], [true, false]);
        // "Niko" takes no request either, with or without a conversation.
        await choose("nobody");
        await deny(
          () => messaging.open(owner.headers, toHer, randomUUID()),
          409,
          "MESSAGE_NOT_ACCEPTED",
        );
        await deny(() => ask(owner), 409, "MESSAGE_NOT_ACCEPTED");
        await deny(() => ask(member), 409, "MESSAGE_NOT_ACCEPTED");
        assert.equal((await thread(member, personal.threadId)).contact, "closed");
        await deny(
          () => send(member, personal.threadId, "Ne prima poruke"),
          409,
          "MESSAGE_NOT_ACCEPTED",
        );
        assert.deepEqual(await permissions(), []);
        await choose("allowed");
        for (const input of [
          { personId: she.user.id, body: "Tekst uz zahtjev" },
          { personId: "../private" },
          { targetId: she.user.id },
          {},
        ])
          await deny(() => messaging.request(owner.headers, input), 400, "INVALID_MESSAGING_INPUT");
        await deny(() => ask(owner, owner.user.id), 400, "SELF_MESSAGE_NOT_ALLOWED");
        await deny(() => ask(owner, "missing-fixture"), 404, "PERSON_NOT_FOUND");
        await deny(() => messaging.request(new Headers(), { personId: she.user.id }), 401);
        assert.deepEqual(await ask(owner), { status: "requested" });
        assert.deepEqual(await ask(owner), { status: "requested" });
        assert.deepEqual(await ask(member), { status: "requested" });
        assert.equal((await thread(member, personal.threadId)).contact, "requested");
        assert.deepEqual(
          (await messaging.list(member.headers, { inbox: "personal" })).items.find(
            (item) => item.id === personal.threadId,
          )?.contact,
          "requested",
        );
        // Coming back without a conversation, she is told the request waits, not offered it again.
        await assert.rejects(
          () => messaging.open(owner.headers, toHer, randomUUID()),
          (error) =>
            error.status === 409 &&
            error.code === "MESSAGE_REQUEST_REQUIRED" &&
            error.detail?.requested === true,
        );
        assert.deepEqual(await snapshot(), before);
        assert.deepEqual(await side(), quiet);
        assert.deepEqual(
          (await permissions()).map((row) => [row.owner_id, row.status]),
          [
            [she.user.id, "requested"],
            [she.user.id, "requested"],
          ],
        );
        const listed = readMessagePolicy(await policy.read(bound(she)));
        assert.deepEqual(ids(listed.requests), ids([member.user, owner.user]));
        assert.equal(listed.requestCount, 2);
        assert.deepEqual(listed.allowed, []);
        assert.equal(
          listed.requests.find((person) => person.id === owner.user.id).name,
          owner.user.name,
        );
        assert.equal(JSON.stringify(listed).includes(owner.user.email), false);
        // The requests are hers alone.
        assert.deepEqual(readMessagePolicy(await policy.read(bound(owner))).requests, []);
      },
    );

    await t.test(
      "Dopusti lets the sender in, Odbij deletes the request so it can be asked again, and Ukloni closes the way",
      async () => {
        let view = await answer(owner, "decline");
        assert.deepEqual(ids(view.requests), [member.user.id]);
        assert.equal(
          (await permissions()).some((row) => row.sender_id === owner.user.id),
          false,
        );
        await deny(
          () => messaging.open(owner.headers, toHer, randomUUID()),
          409,
          "MESSAGE_REQUEST_REQUIRED",
        );
        // Declining twice, or removing someone who is not on the list, changes nothing.
        await answer(owner, "decline");
        await answer(owner, "remove");
        await refused(() => answer(owner, "allow"), "MESSAGE_REQUEST_GONE");
        // The declined sender pauses for a week; the marker is not one of the rows.
        const { messageRequestCooldownKey } = await import(
          "../../src/server/messaging/request-cooldown.ts"
        );
        const rows = await permissions();
        await deny(() => ask(owner), 429, "MESSAGE_REQUEST_COOLDOWN");
        assert.deepEqual(await permissions(), rows);
        await pool.query("DELETE FROM auth_attempt_limit WHERE key=$1", [
          messageRequestCooldownKey(she.user.id, owner.user.id),
        ]);
        assert.deepEqual(await ask(owner), { status: "requested" });
        view = await answer(owner, "allow");
        assert.deepEqual(ids(view.allowed), [owner.user.id]);
        assert.equal(view.allowedCount, 1);
        assert.deepEqual(ids(view.requests), [member.user.id]);
        // Allowing again is the same answer.
        assert.equal((await answer(owner, "allow")).allowedCount, 1);
        assert.deepEqual(await ask(owner), { status: "allowed" });
        ownerThread = (await messaging.open(owner.headers, toHer, randomUUID())).threadId;
        await send(owner, ownerThread, "Hvala na dopuštenju.");
        await answer(member, "allow");
        view = await thread(member, personal.threadId);
        assert.deepEqual([view.canSend, "contact" in view], [true, false]);
        await send(member, personal.threadId, "Opet mogu pisati.");
        view = await answer(member, "remove");
        assert.deepEqual(ids(view.allowed), [owner.user.id]);
        assert.equal((await thread(member, personal.threadId)).contact, "request");
        await deny(
          () => send(member, personal.threadId, "Uklonjena osoba"),
          409,
          "MESSAGE_REQUEST_REQUIRED",
        );
        // Her answers cannot be given for her, nor about herself.
        const forged = new Headers(owner.headers);
        forged.set("X-AhiBizz-Account-ID", she.user.id);
        for (const action of [
          () => policy.person(forged, member.user.id, { action: "allow" }),
          () => policy.change(forged, { policy: "everyone" }),
          () => policy.change(she.headers, { policy: "everyone" }),
        ])
          await assert.rejects(
            action,
            (error) => error.status === 401 && error.code === "ACCOUNT_IDENTITY_CHANGED",
          );
        await assert.rejects(
          () => policy.person(bound(she), she.user.id, { action: "add" }),
          (error) => error.status === 400,
        );
        assert.equal((await policy.read(bound(she))).policy, "allowed");
      },
    );

    await t.test(
      "whoever she writes to first is put among the allowed, and Ukloni on that person still holds",
      async () => {
        await send(she, personal.threadId, "Pišem prva.");
        const row = async () =>
          (
            await pool.query(
              "SELECT status,updated_at FROM message_permission WHERE owner_id=$1 AND sender_id=$2",
              [she.user.id, member.user.id],
            )
          ).rows;
        const first = await row();
        assert.equal(first[0]?.status, "allowed");
        assert.equal((await thread(member, personal.threadId)).canSend, true);
        await send(member, personal.threadId, "Odgovor.");
        // Writing again does not move the day she allowed the person.
        await send(she, personal.threadId, "Još jedna.");
        assert.deepEqual(await row(), first);
        // Her reply to someone does not allow her to write to that someone: the row has a direction.
        assert.equal(
          (await permissions()).some((item) => item.owner_id === member.user.id),
          false,
        );
        await answer(member, "remove");
        assert.deepEqual(await row(), []);
        await deny(
          () => send(member, personal.threadId, "Poslije uklanjanja"),
          409,
          "MESSAGE_REQUEST_REQUIRED",
        );
        // Under "Niko" writing first is the only way in, and it works the same.
        await choose("nobody");
        assert.equal((await thread(member, personal.threadId)).contact, "closed");
        await send(owner, ownerThread, "Dopuštena ostaje i pod Niko.");
        await send(she, personal.threadId, "Pišem prva i pod Niko.");
        await send(member, personal.threadId, "Odgovor pod Niko.");
        await answer(member, "remove");
        await deny(
          () => send(member, personal.threadId, "Opet zatvoreno"),
          409,
          "MESSAGE_NOT_ACCEPTED",
        );
        await choose("allowed");
      },
    );

    await t.test(
      "a block is told before her choice, a business is written to as before, and only a friend can be added by her",
      async () => {
        await answer(member, "remove");
        assert.deepEqual(await ask(member), { status: "requested" });
        await messaging.block(she.headers, personal.threadId, { blocked: true }, randomUUID());
        let view = await thread(member, personal.threadId);
        assert.deepEqual([view.blocked, view.canSend, "contact" in view], [true, false, false]);
        await deny(() => send(member, personal.threadId, "Blokirana"), 409, "MESSAGING_BLOCKED");
        await deny(() => ask(member), 409, "MESSAGING_BLOCKED");
        // A request from someone she has blocked is neither listed nor counted.
        let listed = readMessagePolicy(await policy.read(bound(she)));
        assert.deepEqual([listed.requests, listed.requestCount, listed.blockedCount], [[], 0, 1]);
        await messaging.block(she.headers, personal.threadId, { blocked: false }, randomUUID());
        listed = readMessagePolicy(await policy.read(bound(she)));
        assert.deepEqual(ids(listed.requests), [member.user.id]);
        assert.equal(listed.blockedCount, 0);
        await answer(member, "decline");

        // The owner of a business limits personal messages; customers still reach the business.
        let shop = await directory.create(
          owner.headers,
          {
            title: "Message policy business",
            categoryId: category.id,
            latitude: 44.5384,
            longitude: 18.6671,
          },
          randomUUID(),
        );
        shop = await directory.publish(owner.headers, shop.id, { expectedVersion: shop.version });
        await choose("nobody", owner);
        const inquiry = await messaging.open(
          member.headers,
          { kind: "business", targetId: shop.id },
          randomUUID(),
        );
        view = await thread(member, inquiry.threadId);
        assert.deepEqual([view.canSend, "contact" in view], [true, false]);
        await send(member, inquiry.threadId, "Upit za djelatnost.");
        const ownRows = async () =>
          (await permissions()).filter((row) => row.owner_id === owner.user.id);
        // Leaving Svi already allowed those he wrote to first personally, so only the reply's effect is compared.
        const kept = await ownRows();
        await send(owner, inquiry.threadId, "Odgovor djelatnosti.");
        assert.deepEqual(
          await ownRows(),
          kept,
          "A reply as the business allows nobody into personal messages.",
        );
        await choose("everyone", owner);

        // Friends are offered, strangers cannot be added.
        await answer(owner, "remove");
        await refused(() => answer(owner, "add"), "FRIENDSHIP_REQUIRED");
        await refused(() => answer(member, "add"), "FRIENDSHIP_REQUIRED");
        connection = randomUUID();
        await pool.query(
          `INSERT INTO people_connection(id,left_user_id,right_user_id,requester_user_id,status,version)
           SELECT $1::uuid,CASE WHEN $2::text COLLATE "C" < $3::text COLLATE "C" THEN $2 ELSE $3 END,
                  CASE WHEN $2::text COLLATE "C" < $3::text COLLATE "C" THEN $3 ELSE $2 END,$2,'pending',1`,
          [connection, owner.user.id, she.user.id],
        );
        assert.deepEqual(readMessagePolicy(await policy.read(bound(she))).friends, []);
        await refused(() => answer(owner, "add"), "FRIENDSHIP_REQUIRED");
        await pool.query("UPDATE people_connection SET status='accepted',version=2 WHERE id=$1", [
          connection,
        ]);
        listed = readMessagePolicy(await policy.read(bound(she)));
        assert.deepEqual(listed.friends, [{ id: owner.user.id, name: owner.user.name }]);
        await deny(
          () => send(owner, ownerThread, "Prijateljstvo nije dopuštenje"),
          409,
          "MESSAGE_REQUEST_REQUIRED",
        );
        listed = await answer(owner, "add");
        assert.deepEqual(ids(listed.allowed), [owner.user.id]);
        assert.deepEqual(listed.friends, []);
        await send(owner, ownerThread, "Dodana iz prijatelja.");
      },
    );

    await t.test(
      "new requests are bounded per sender and hour, and back on Svi everyone writes while the list is kept but not grown",
      async () => {
        await answer(owner, "remove");
        const key = `message-request:${owner.user.id}`;
        const exhaust = () =>
          pool.query(
            `INSERT INTO auth_attempt_limit(key,count,window_started_at) VALUES($1,20,clock_timestamp())
             ON CONFLICT (key) DO UPDATE SET count=20,window_started_at=clock_timestamp()`,
            [key],
          );
        await exhaust();
        const rows = await permissions();
        await deny(() => ask(owner), 429, "MESSAGING_RATE_LIMIT");
        assert.deepEqual(await permissions(), rows);
        await pool.query("DELETE FROM auth_attempt_limit WHERE key=$1", [key]);
        assert.deepEqual(await ask(owner), { status: "requested" });
        // A request already made is answered without counting again.
        await exhaust();
        assert.deepEqual(await ask(owner), { status: "requested" });
        // Every answer that tells her choice is counted per asker and minute, the refusals too,
        // although their transaction is rolled back; past the bound nothing more is told.
        const told = `message-contact:${owner.user.id}`;
        const counted = async () =>
          (await pool.query("SELECT count FROM auth_attempt_limit WHERE key=$1", [told])).rows[0]
            ?.count ?? 0;
        // From an empty window, so a window that ran out meanwhile cannot shift the count.
        await pool.query("DELETE FROM auth_attempt_limit WHERE key=$1", [told]);
        const start = await counted();
        // This asker already has a conversation with her, which stays open for reading, so only
        // the request itself is an answer about her choice here.
        assert.deepEqual(await ask(owner), { status: "requested" });
        assert.equal(await counted(), start + 1);
        await pool.query(
          `INSERT INTO auth_attempt_limit(key,count,window_started_at) VALUES($1,60,clock_timestamp())
           ON CONFLICT (key) DO UPDATE SET count=60,window_started_at=clock_timestamp()`,
          [told],
        );
        await deny(() => ask(owner), 429, "MESSAGING_RATE_LIMIT");
        await pool.query("DELETE FROM auth_attempt_limit WHERE key=$1", [told]);
        await answer(owner, "allow");

        const http = createMessagePolicyHttpHandler({ service: policy, baseURL });
        const call = (method, path, body, headers = bound(she)) =>
          http(
            new Request(new URL(path, baseURL), {
              method,
              headers: {
                ...Object.fromEntries(headers),
                ...(body ? { "content-type": "application/json" } : {}),
              },
              ...(body ? { body: JSON.stringify(body) } : {}),
            }),
          );
        const read = await call("GET", "/api/account/message-policy");
        assert.equal(read.status, 200);
        assert.equal(read.headers.get("cache-control"), "private, no-store");
        assert.deepEqual(ids(readMessagePolicy(await read.json()).allowed), [owner.user.id]);
        assert.equal(
          (await call("GET", "/api/account/message-policy", undefined, new Headers())).status,
          401,
        );
        const changed = await call("PATCH", "/api/account/message-policy", { policy: "everyone" });
        assert.equal(changed.status, 200);
        const open = readMessagePolicy(await changed.json());
        assert.equal(open.policy, "everyone");
        assert.deepEqual(ids(open.allowed), [owner.user.id], "The list is kept, only not applied.");
        const view = await thread(member, personal.threadId);
        assert.deepEqual([view.canSend, "contact" in view], [true, false]);
        await send(member, personal.threadId, "Svi opet mogu pisati.");
        assert.deepEqual(await ask(member), { status: "allowed" });
        const before = await permissions();
        await send(she, personal.threadId, "Pod Svi se niko ne dodaje.");
        assert.deepEqual(await permissions(), before);
      },
    );

    await t.test(
      "leaving Svi puts among the allowed whoever she wrote to first before, and only on leaving Svi",
      async () => {
        // `member` wrote the first message of `personal` long before she limits anything.
        let listed = await choose("allowed", member);
        assert.equal(ids(listed.allowed).includes(she.user.id), true);
        assert.equal(ids(listed.allowed).includes(owner.user.id), false);
        let view = await thread(she, personal.threadId);
        assert.deepEqual([view.canSend, "contact" in view], [true, false]);
        await send(she, personal.threadId, "Pisala si mi prva.");
        // Her answer to a conversation she did not start allows nobody into her own list.
        assert.equal(
          (await permissions()).some(
            (row) => row.owner_id === she.user.id && row.sender_id === member.user.id,
          ),
          false,
        );
        // Ukloni holds: moving between the two limits does not bring the person back.
        listed = await answer(she, "remove", member);
        assert.equal(ids(listed.allowed).includes(she.user.id), false);
        listed = await choose("nobody", member);
        assert.equal(ids(listed.allowed).includes(she.user.id), false);
        view = await thread(she, personal.threadId);
        assert.equal(view.contact, "closed");
        await choose("everyone", member);
      },
    );
  } finally {
    await pool.query("DELETE FROM message_permission");
    await pool.query(
      "DELETE FROM auth_attempt_limit WHERE key LIKE 'message-request:%' OR key LIKE 'message-contact:%'",
    );
    await pool.query(
      "UPDATE auth_account_preferences SET message_policy='everyone' WHERE user_id=ANY($1::text[])",
      [[she.user.id, owner.user.id, member.user.id]],
    );
    if (connection) await pool.query("DELETE FROM people_connection WHERE id=$1", [connection]);
    await pool.query(
      "UPDATE people_block SET blocked=false,version=version+1,updated_at=clock_timestamp() WHERE actor_id=$1 AND target_id=$2 AND blocked",
      [she.user.id, member.user.id],
    );
    await pool.query(
      "UPDATE message_thread_member SET blocked=false WHERE thread_id=$1 AND user_id=$2 AND blocked",
      [personal.threadId, she.user.id],
    );
    await pool.query(
      "UPDATE personal_profile SET is_public=false,version=version+1 WHERE user_id=$1",
      [she.user.id],
    );
  }
}
