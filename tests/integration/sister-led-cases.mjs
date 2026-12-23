import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// "Vlasnica je sestra" is the owner's own statement: its own command, live at once, and no part of
// verification, packages or promotions.
export async function testSisterLed(
  t,
  { pool, directoryRequest, owner, member, other, categoryId },
) {
  const made = [];
  async function fixture(title, status = "published") {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO directory_business (id,owner_user_id,title,category_id,status,package_access)
       VALUES($1,$2,$3,$4,$5,'first_year')`,
      [id, member.user.id, title, categoryId, status],
    );
    made.push(id);
    return id;
  }
  function mark(id, actor, sisterLed, expectedVersion, extra = {}) {
    return directoryRequest("POST", `/api/directory/mine/${id}/sestra`, {
      actor,
      body: { expectedVersion, sisterLed },
      ...extra,
    });
  }
  const row = async (id) =>
    (
      await pool.query(
        `SELECT sister_led,version,status,is_verified,is_featured,package_access,
                verification_version,editorial_revision,published_at
           FROM directory_business WHERE id=$1`,
        [id],
      )
    ).rows[0];
  const listed = async (query) => {
    const result = await directoryRequest("GET", `/api/directory/businesses?${query}`, {});
    assert.equal(result.status, 200);
    return result.data;
  };

  await t.test("a stranger, bad input and a stale version are refused", async () => {
    const id = await fixture("Sestra QA komanda");
    assert.equal((await mark(id, other, true, 1)).status, 404);
    assert.equal((await mark(id, member, true, 9)).data.code, "VERSION_CONFLICT");
    assert.equal(
      (await mark(id, member, true, 1, { origin: "https://other.invalid" })).status,
      403,
    );
    for (const body of [
      { expectedVersion: 1 },
      { sisterLed: true },
      { expectedVersion: 1, sisterLed: "1" },
      { expectedVersion: 1, sisterLed: 1 },
      { expectedVersion: 1, sisterLed: true, verified: true },
      { expectedVersion: 1, sisterLed: true, title: "Drugo ime" },
    ])
      assert.equal(
        (
          await directoryRequest("POST", `/api/directory/mine/${id}/sestra`, {
            actor: member,
            body,
          })
        ).status,
        400,
        JSON.stringify(body),
      );
    assert.equal((await row(id)).sister_led, false);
    assert.equal((await row(id)).version, 1);

    const before = await row(id);
    const publicBefore = (await directoryRequest("GET", `/api/directory/businesses/${id}`, {})).data
      .business;
    assert.equal(publicBefore.sisterLed, false);
    const on = await mark(id, member, true, 1);
    assert.equal(on.status, 200);
    assert.equal(on.data.business.sisterLed, true);
    // The statement does not make a new version, so an open form stays valid.
    assert.equal(on.data.business.version, 1);
    const again = await mark(id, member, true, 1);
    assert.equal(again.status, 200);
    assert.equal(again.data.business.sisterLed, true);
    assert.equal((await mark(id, member, false, 2)).data.code, "VERSION_CONFLICT");

    // Nothing but the mark moved: no version, verification, package or promotion.
    const after = await row(id);
    assert.deepEqual({ ...after, sister_led: false }, before);
    const shown = await directoryRequest("GET", `/api/directory/businesses/${id}`, {});
    assert.equal(shown.status, 200);
    assert.deepEqual(shown.data.business, { ...publicBefore, sisterLed: true });
    assert.equal(shown.data.business.verified, false);
    assert.equal(shown.data.business.featured, false);
  });

  await t.test(
    "the administration takes the mark off and puts it on, each with an audit row; so can the owner, without one",
    async () => {
      const id = await fixture("Sestra QA uprava");
      assert.equal((await mark(id, member, true, 1)).status, 200);
      const off = await mark(id, owner, false, 1);
      assert.equal(off.status, 200);
      assert.equal(off.data.business.sisterLed, false);
      assert.equal(off.data.business.version, 1);
      const put = await mark(id, owner, true, 1);
      assert.equal(put.status, 200);
      assert.equal(put.data.business.sisterLed, true);
      assert.deepEqual(
        (
          await pool.query(
            `SELECT action,reason,previous_version,next_version FROM directory_moderation_audit
              WHERE business_id=$1 AND actor_user_id=$2 ORDER BY created_at,id`,
            [id, owner.user.id],
          )
        ).rows,
        ["Isključeno: Vlasnica je sestra", "Uključeno: Vlasnica je sestra"].map((reason) => ({
          action: "side-update",
          reason,
          previous_version: 1,
          next_version: 1,
        })),
      );
      assert.equal((await mark(id, member, false, 1)).status, 200);
      const back = await mark(id, member, true, 1);
      assert.equal(back.status, 200);
      assert.equal(back.data.business.sisterLed, true);
      // An archived business is not edited, so the mark cannot be put on; taking it off is never
      // refused, or archiving would keep a disputed mark for the day the business comes back.
      const archived = await directoryRequest("POST", `/api/directory/mine/${id}/archive`, {
        actor: member,
        body: { expectedVersion: back.data.business.version },
      });
      assert.equal(archived.status, 200);
      const cleared = await mark(id, owner, false, archived.data.business.version);
      assert.equal(cleared.status, 200);
      assert.equal(cleared.data.business.sisterLed, false);
      assert.equal((await row(id)).sister_led, false);
      assert.deepEqual(await mark(id, member, true, archived.data.business.version), {
        status: 409,
        data: { code: "BUSINESS_ARCHIVED" },
      });
    },
  );

  await t.test(
    "the filter returns only marked public businesses with their count, and rejects other values",
    async () => {
      const marked = await fixture("Sestrafilter QA prva");
      const plain = await fixture("Sestrafilter QA druga");
      const draft = await fixture("Sestrafilter QA nacrt", "draft");
      assert.equal((await mark(marked, member, true, 1)).status, 200);
      await pool.query("UPDATE directory_business SET sister_led=true WHERE id=$1", [draft]);

      const filtered = await listed("q=Sestrafilter&sisterLed=1");
      assert.deepEqual(
        filtered.items.map((item) => item.id),
        [marked],
      );
      assert.equal(filtered.total, 1);
      assert.equal(filtered.items[0].sisterLed, true);
      for (const key of ["ownerId", "status", "version"])
        assert.equal(Object.hasOwn(filtered.items[0], key), false, key);

      // Without the filter the mark is still public on the card, and no count is promised.
      for (const query of ["q=Sestrafilter", "q=Sestrafilter&sisterLed=0"]) {
        const all = await listed(query);
        assert.deepEqual(all.items.map((item) => item.id).sort(), [marked, plain].sort());
        assert.equal(all.total, undefined);
        assert.equal(all.items.find((item) => item.id === marked).sisterLed, true);
        assert.equal(all.items.find((item) => item.id === plain).sisterLed, false);
      }
      // Both chips together still count what is listed.
      const open = await listed("q=Sestrafilter&sisterLed=1&openNow=1");
      assert.deepEqual(open.items, []);
      assert.equal(open.total, 0);
      // A page past the end keeps the real count.
      assert.equal((await listed("q=Sestrafilter&sisterLed=1&page=2")).total, 1);

      for (const query of ["sisterLed=da", "sisterLed=true", "sisterLed=1&sisterLed=1", "sestre=1"])
        assert.equal(
          (await directoryRequest("GET", `/api/directory/businesses?${query}`, {})).status,
          400,
          query,
        );
      // The private lists do not take the public filter.
      assert.equal(
        (await directoryRequest("GET", "/api/directory/mine?sisterLed=1", { actor: member }))
          .status,
        400,
      );

      // A removed business keeps the column for its guard but is never listed.
      const version = (await row(marked)).version;
      assert.equal(
        (
          await directoryRequest("DELETE", `/api/directory/mine/${marked}`, {
            actor: member,
            body: { expectedVersion: version },
          })
        ).status,
        200,
      );
      const afterRemoval = await listed("q=Sestrafilter&sisterLed=1");
      assert.deepEqual(afterRemoval.items, []);
      assert.equal(afterRemoval.total, 0);
      assert.equal((await mark(marked, member, false, version + 1)).status, 404);
    },
  );

  await t.test(
    "an edit sent for review and its approval leave the mark, and the mark leaves the review alone",
    async () => {
      const id = await fixture("Sestra QA pregled");
      const edited = await directoryRequest("PATCH", `/api/directory/mine/${id}`, {
        actor: member,
        body: { expectedVersion: 1, description: "Opis na pregledu" },
      });
      assert.equal(edited.status, 200);
      assert.ok(edited.data.business.editorialRevision);
      const on = await mark(id, member, true, edited.data.business.version);
      assert.equal(on.status, 200);
      // The statement is live at once and does not publish or drop the waiting edit.
      assert.equal(on.data.business.sisterLed, true);
      assert.equal(on.data.business.version, edited.data.business.version);
      assert.deepEqual(on.data.business.editorialRevision, edited.data.business.editorialRevision);
      assert.equal(on.data.business.description, null);
      const approved = await directoryRequest("PATCH", `/api/directory/review/${id}`, {
        actor: owner,
        body: { status: "approve-changes", expectedVersion: on.data.business.version },
      });
      assert.equal(approved.status, 200);
      assert.equal(approved.data.business.description, "Opis na pregledu");
      assert.equal(approved.data.business.sisterLed, true);
      assert.equal((await row(id)).is_verified, false);
    },
  );

  // Leave the member's account as it was found: later cases count its businesses.
  for (const id of made) {
    const current = await row(id);
    const result = await directoryRequest("DELETE", `/api/directory/mine/${id}`, {
      actor: owner,
      body: { expectedVersion: current.version },
    });
    assert.ok([200, 404].includes(result.status), `${id}: ${result.status}`);
  }
}
