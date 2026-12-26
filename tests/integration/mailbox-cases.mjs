import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  deleteDraft,
  deleteTemplate,
  readContacts,
  readDrafts,
  readRecipient,
  readTemplates,
  saveDraft,
  saveTemplate,
  settleDraft,
  takeDraft,
} from "../../src/server/mailbox/drafts.ts";

const refused = (status, code) => (error) => error.status === status && error.code === code;

/** "Pošta" on the made-up rows of admin-dashboard.test.mjs; undone at the end. */
export async function mailboxCases(client) {
  await client.query("BEGIN");
  try {
    const actorId = "owner";
    const id = randomUUID();
    const draft = {
      id,
      to: "M1@fixture.invalid",
      subject: "Naslov",
      body: "Do {{dan}}",
      answers: "i7",
    };
    const save = (change = {}) => saveDraft(client, { actorId, body: { ...draft, ...change } });

    // A repeated save is one draft; what does not belong in it is refused.
    await save({ to: "", subject: "", body: "" });
    await save();
    assert.deepEqual(
      (await readDrafts(client)).map(({ updatedAt: _, ...rest }) => rest),
      [draft],
    );
    for (const wrong of [
      { answers: "s7" },
      { answers: "i0" },
      { id: "x" },
      { body: 1 },
      { more: 1 },
    ])
      await assert.rejects(save(wrong), refused(400, "INVALID_INPUT"));
    await assert.rejects(save({ body: "x".repeat(6001) }), refused(400, "TOO_LONG"));

    // Nothing leaves with an empty field, without a reader or without words.
    const take = async (change, code) => {
      await save(change);
      await client.query("SAVEPOINT taken");
      await assert.rejects(takeDraft(client, id), refused(400, code));
      await client.query("ROLLBACK TO taken");
    };
    await take({}, "EMPTY_FIELD");
    await take({ body: "" }, "EMPTY_LETTER");
    await take({ body: "Selam", to: "a@b.ba, c@d.ba" }, "INVALID_RECIPIENT");

    // One draft goes out once: while it goes nobody else has it, and a failure gives it back.
    await save({ body: "Selam" });
    assert.equal((await takeDraft(client, id)).body, "Selam");
    await assert.rejects(takeDraft(client, id), refused(409, "ALREADY_SENT"));
    await assert.rejects(save({ body: "drugo" }), refused(409, "SENDING"));
    await deleteDraft(client, { body: { id } });
    assert.deepEqual(await readDrafts(client), []);
    await settleDraft(client, id, false);
    assert.equal((await readDrafts(client)).length, 1);
    await takeDraft(client, id);
    // A server that stopped in the middle does not lose it.
    await client.query("UPDATE admin_mail_draft SET sending_at=now()-interval '11 minutes'");
    assert.equal((await readDrafts(client)).length, 1);
    await save({ body: "Selam opet" });
    assert.equal((await takeDraft(client, id)).body, "Selam opet");
    await settleDraft(client, id, true);
    await assert.rejects(takeDraft(client, id), refused(409, "ALREADY_SENT"));

    const texts = await readTemplates(client);
    assert.equal(texts.length, 20);
    const words = { category: "Moji šabloni", name: "Moj", subject: "S", body: "Selam {{grad}}" };
    const made = await saveTemplate(client, { actorId, body: { id: null, ...words } });
    await saveTemplate(client, { actorId, body: { id: made.id, ...words, name: "Moj drugi" } });
    assert.deepEqual((await readTemplates(client)).at(-1), {
      id: made.id,
      ...words,
      name: "Moj drugi",
    });
    await assert.rejects(
      saveTemplate(client, { actorId, body: { id: null, ...words, body: " " } }),
      refused(400, "EMPTY_TEMPLATE"),
    );
    await deleteTemplate(client, { body: { id: made.id } });
    await assert.rejects(
      saveTemplate(client, { actorId, body: { id: made.id, ...words } }),
      refused(404, "NOT_FOUND"),
    );

    const contacts = await readContacts(client, [
      "M1@FIXTURE.invalid",
      "m3@fixture.invalid",
      "x@y.ba",
    ]);
    assert.deepEqual(Object.keys(contacts).sort(), ["m1@fixture.invalid", "m3@fixture.invalid"]);
    assert.match(contacts["m1@fixture.invalid"].about, /^Član od .* · Basic · 1 djelatnost$/);
    assert.equal(contacts["m3@fixture.invalid"].about, "Email nije potvrđen");
    assert.equal((await readRecipient(client, "m1")).email, "m1@fixture.invalid");
    await assert.rejects(readRecipient(client, "nema"), refused(404, "NOT_FOUND"));

    // Erasing an account takes the letter that was being written to it.
    await save();
    await client.query(
      `UPDATE auth_user SET erased_at=now(), approval='suspended', "emailVerified"=false, name='Obrisan nalog',
              email='erased-'||$1::text||'@ahibizz.invalid' WHERE id='m1'`,
      [randomUUID()],
    );
    assert.deepEqual(await readDrafts(client), []);
  } finally {
    await client.query("ROLLBACK");
  }
}
