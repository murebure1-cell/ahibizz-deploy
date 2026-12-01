import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { homeRowSpecs, readHomeRows } from "../../src/server/directory/home-rows.ts";

// "Usluga samo za žene" (migration 0074) is the owner's own statement: only the owner switches it
// on, the administration may only clear it (and that clear is recorded), a new owner starts
// without it, and it is never a verification, package or promotion.
export async function testWomenOnlyService(
  t,
  { pool, directoryRequest, owner, member, other, categoryId },
) {
  const made = [];
  async function fixture(title, status = "published", category = categoryId) {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO directory_business (id,owner_user_id,title,category_id,status,package_access,
                                       published_at)
       VALUES($1,$2,$3,$4,$5,'first_year',CASE WHEN $5='published' THEN now() END)`,
      [id, member.user.id, title, category, status],
    );
    made.push(id);
    return id;
  }
  function mark(id, actor, womenOnlyService, expectedVersion, extra = {}) {
    return directoryRequest("POST", `/api/directory/mine/${id}/zene`, {
      actor,
      body: { expectedVersion, womenOnlyService },
      ...extra,
    });
  }
  const row = async (id) =>
    (
      await pool.query(
        `SELECT women_only_service,sister_led,version,status,is_verified,is_featured,
                package_access,verification_version,editorial_revision,published_at
           FROM directory_business WHERE id=$1`,
        [id],
      )
    ).rows[0];
  const audits = async (id) =>
    (
      await pool.query(
        `SELECT actor_user_id,action,previous_status,next_status,previous_version,next_version
           FROM directory_moderation_audit WHERE business_id=$1 ORDER BY created_at,id`,
        [id],
      )
    ).rows;
  const listed = async (query) => {
    const result = await directoryRequest("GET", `/api/directory/businesses?${query}`, {});
    assert.equal(result.status, 200, query);
    return result.data;
  };

  await t.test(
    "only the owner switches the statement on; a stranger, the administration, bad input and a stale version are refused",
    async () => {
      const id = await fixture("Zene QA komanda");
      assert.equal((await mark(id, other, true, 1)).status, 404);
      assert.deepEqual(await mark(id, owner, true, 1), {
        status: 403,
        data: { code: "WOMEN_ONLY_OWNER_ONLY" },
      });
      assert.equal((await mark(id, member, true, 9)).data.code, "VERSION_CONFLICT");
      assert.equal(
        (await mark(id, member, true, 1, { origin: "https://other.invalid" })).status,
        403,
      );
      for (const body of [
        { expectedVersion: 1 },
        { womenOnlyService: true },
        { expectedVersion: 1, womenOnlyService: "1" },
        { expectedVersion: 1, womenOnlyService: 1 },
        { expectedVersion: 1, womenOnlyService: true, verified: true },
        { expectedVersion: 1, womenOnlyService: true, sisterLed: true },
      ])
        assert.equal(
          (
            await directoryRequest("POST", `/api/directory/mine/${id}/zene`, {
              actor: member,
              body,
            })
          ).status,
          400,
          JSON.stringify(body),
        );
      const before = await row(id);
      assert.equal(before.women_only_service, false);

      const on = await mark(id, member, true, 1);
      assert.equal(on.status, 200);
      assert.equal(on.data.business.womenOnlyService, true);
      // The statement does not make a new version, so an open form stays valid.
      assert.equal(on.data.business.version, 1);
      assert.equal((await mark(id, member, true, 1)).status, 200);
      // Nothing but the statement moved: no version, verification, package, promotion or sister mark.
      assert.deepEqual({ ...(await row(id)), women_only_service: false }, before);
      // The owner's own switch writes no audit row.
      assert.deepEqual(await audits(id), []);

      const shown = await directoryRequest("GET", `/api/directory/businesses/${id}`, {});
      assert.equal(shown.status, 200);
      assert.equal(shown.data.business.womenOnlyService, true);
      assert.equal(shown.data.business.verified, false);
      assert.equal(shown.data.business.featured, false);

      const off = await mark(id, member, false, 1);
      assert.equal(off.status, 200);
      assert.notEqual(off.data.business.womenOnlyService, true);
      assert.equal((await row(id)).women_only_service, false);
      const hidden = await directoryRequest("GET", `/api/directory/businesses/${id}`, {});
      assert.equal(hidden.data.business.womenOnlyService, false);
    },
  );

  await t.test(
    "the administration clears the statement with an audit row but cannot put it back",
    async () => {
      const id = await fixture("Zene QA uprava");
      assert.equal((await mark(id, member, true, 1)).status, 200);
      const cleared = await mark(id, owner, false, 1);
      assert.equal(cleared.status, 200);
      assert.equal((await row(id)).women_only_service, false);
      assert.equal((await row(id)).version, 1);
      assert.deepEqual(await audits(id), [
        {
          actor_user_id: owner.user.id,
          action: "clear-women-only",
          previous_status: "published",
          next_status: "published",
          previous_version: 1,
          next_version: 1,
        },
      ]);
      // Clearing what is already off records nothing more.
      assert.equal((await mark(id, owner, false, 1)).status, 200);
      assert.equal((await audits(id)).length, 1);
      assert.deepEqual(await mark(id, owner, true, 1), {
        status: 403,
        data: { code: "WOMEN_ONLY_OWNER_ONLY" },
      });
      // The table keeps the exception narrow: only this action may leave the version unchanged.
      await assert.rejects(
        pool.query(
          `INSERT INTO directory_moderation_audit (id,actor_user_id,business_id,action,previous_status,
             next_status,previous_version,next_version) VALUES($1,$2,$3,'moderate','published','published',1,1)`,
          [randomUUID(), owner.user.id, id],
        ),
        { code: "23514" },
      );
      await assert.rejects(
        pool.query(
          `INSERT INTO directory_moderation_audit (id,actor_user_id,business_id,action,previous_status,
             next_status,previous_version,next_version) VALUES($1,$2,$3,'clear-women-only','published','draft',1,1)`,
          [randomUUID(), owner.user.id, id],
        ),
        { code: "23514" },
      );

      // The owner may state it again; on an archived listing only the owner's own clear passes.
      const back = await mark(id, member, true, 1);
      assert.equal(back.status, 200);
      const archived = await directoryRequest("POST", `/api/directory/mine/${id}/archive`, {
        actor: member,
        body: { expectedVersion: 1 },
      });
      assert.equal(archived.status, 200);
      const version = archived.data.business.version;
      assert.deepEqual(await mark(id, owner, false, version), {
        status: 409,
        data: { code: "BUSINESS_ARCHIVED" },
      });
      assert.equal((await mark(id, member, false, version)).status, 200);
      assert.equal((await row(id)).women_only_service, false);
      assert.deepEqual(await mark(id, member, true, version), {
        status: 409,
        data: { code: "BUSINESS_ARCHIVED" },
      });
    },
  );

  await t.test("a new owner starts without the statement; removal clears it", async () => {
    const id = await fixture("Zene QA vlasnik");
    assert.equal((await mark(id, member, true, 1)).status, 200);
    await pool.query("UPDATE directory_business SET sister_led=true WHERE id=$1", [id]);
    await pool.query("UPDATE directory_business SET owner_user_id=$2 WHERE id=$1", [
      id,
      other.user.id,
    ]);
    const moved = await row(id);
    assert.equal(moved.women_only_service, false);
    assert.equal(moved.sister_led, false);
    await pool.query("UPDATE directory_business SET owner_user_id=$2 WHERE id=$1", [
      id,
      member.user.id,
    ]);

    const removed = await fixture("Zene QA uklanjanje");
    assert.equal((await mark(removed, member, true, 1)).status, 200);
    const result = await directoryRequest("DELETE", `/api/directory/mine/${removed}`, {
      actor: member,
      body: { expectedVersion: 1 },
    });
    assert.equal(result.status, 200);
    assert.equal((await row(removed)).women_only_service, false);
  });

  await t.test(
    "the filter returns only public businesses with the statement and counts them",
    async () => {
      const marked = await fixture("Zenefilter QA prva");
      const plain = await fixture("Zenefilter QA druga");
      const draft = await fixture("Zenefilter QA nacrt", "draft");
      assert.equal((await mark(marked, member, true, 1)).status, 200);
      await pool.query("UPDATE directory_business SET women_only_service=true WHERE id=$1", [
        draft,
      ]);

      const filtered = await listed("q=Zenefilter&womenOnlyService=1");
      assert.deepEqual(
        filtered.items.map((item) => item.id),
        [marked],
      );
      assert.equal(filtered.total, 1);
      assert.equal(filtered.items[0].womenOnlyService, true);
      for (const key of ["ownerId", "status", "version"])
        assert.equal(Object.hasOwn(filtered.items[0], key), false, key);
      for (const query of ["q=Zenefilter", "q=Zenefilter&womenOnlyService=0"]) {
        const all = await listed(query);
        assert.deepEqual(all.items.map((item) => item.id).sort(), [marked, plain].sort());
        assert.equal(all.total, undefined);
        assert.equal(all.items.find((item) => item.id === marked).womenOnlyService, true);
        assert.equal(all.items.find((item) => item.id === plain).womenOnlyService, false);
      }
      for (const query of [
        "womenOnlyService=da",
        "womenOnlyService=true",
        "womenOnlyService=1&womenOnlyService=1",
        "zene=1",
      ])
        assert.equal(
          (await directoryRequest("GET", `/api/directory/businesses?${query}`, {})).status,
          400,
          query,
        );
      assert.equal(
        (
          await directoryRequest("GET", "/api/directory/mine?womenOnlyService=1", {
            actor: member,
          })
        ).status,
        400,
      );
    },
  );

  await t.test(
    "the home rows read one category, chosen subcategories and the women row in one query",
    async () => {
      const services = randomUUID();
      const mechanic = randomUUID();
      await pool.query(
        `INSERT INTO directory_category(id,name,slug,parent_id) VALUES
           ($1,'Servisi QA','servisi',NULL),
           ($2,'Automehaničar QA','servisi-automehanicar',$1)`,
        [services, mechanic],
      );
      const auto = (
        await pool.query("SELECT id FROM directory_category WHERE slug='auto-moto-servisi'")
      ).rows[0].id;
      const inMain = await fixture("Redovi QA auto", "published", auto);
      const inSub = randomUUID();
      await pool.query(
        `INSERT INTO directory_business (id,owner_user_id,title,category_id,subcategory_id,status,
                                         package_access,published_at,city)
         VALUES($1,$2,'Redovi QA mehaničar',$3,$4,'published','first_year',now(),'Zenica')`,
        [inSub, member.user.id, services, mechanic],
      );
      made.push(inSub);
      const unrelated = await fixture("Redovi QA ostalo", "published", services);
      const hidden = await fixture("Redovi QA nacrt", "draft", auto);
      const women = await fixture("Redovi QA zene");
      assert.equal((await mark(women, member, true, 1)).status, 200);

      const categories = (
        await pool.query(`SELECT id, slug, parent_id AS "parentId" FROM directory_category`)
      ).rows;
      const specs = homeRowSpecs(categories);
      assert.deepEqual(
        specs.map((spec) => spec.key),
        ["autoServices", "women", "butchers"],
      );
      const rows = await readHomeRows(pool, specs);
      const ids = (key) => (rows.get(key) ?? []).map((item) => item.id);
      assert.deepEqual(ids("autoServices").sort(), [inMain, inSub].sort());
      assert.ok(!ids("autoServices").includes(unrelated));
      assert.ok(!ids("autoServices").includes(hidden));
      assert.ok(ids("women").includes(women));
      assert.ok(ids("women").every((id) => id !== hidden));
      assert.equal(rows.has("butchers"), false);
      for (const item of rows.get("autoServices"))
        for (const key of ["ownerId", "status", "version"])
          assert.equal(Object.hasOwn(item, key), false, key);

      const zenica = await readHomeRows(pool, homeRowSpecs(categories, "zenica"), {
        place: "zenica",
      });
      assert.deepEqual(
        (zenica.get("autoServices") ?? []).map((item) => item.id),
        [inSub],
      );
      // Someone the owner blocked sees none of the owner's cards.
      await pool.query(
        `INSERT INTO people_block(actor_id,target_id,blocked) VALUES($1,$2,true)
         ON CONFLICT (actor_id,target_id) DO UPDATE SET blocked=true`,
        [other.user.id, member.user.id],
      );
      try {
        const blocked = await readHomeRows(pool, specs, { blockViewer: other.user.id });
        assert.equal(blocked.size, 0);
      } finally {
        await pool.query("DELETE FROM people_block WHERE actor_id=$1 AND target_id=$2", [
          other.user.id,
          member.user.id,
        ]);
      }
      // The QA categories stay: removed businesses still point at them, and nothing later
      // counts categories.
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
