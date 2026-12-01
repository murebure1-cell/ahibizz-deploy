import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createHomeFeaturedStore, readPublicHomeFeatured } from "../../src/server/home-featured.ts";

/**
 * "Istaknuto" on the home (migration 0075) on the directory suite's isolated schema: chosen by
 * the administration alone, at most three, shown only while each business is public and not
 * blocked by the viewer, never charged. Run while `owner` still holds the administrator's role.
 */
export async function testHomeFeatured(t, { auth, pool, owner, member, other, categoryId }) {
  const store = createHomeFeaturedStore(auth, pool);
  const count = async () =>
    (await pool.query("SELECT count(*)::integer AS n FROM home_featured")).rows[0].n;
  const order = async () =>
    (
      await pool.query(
        "SELECT business_id, position, chosen_by FROM home_featured ORDER BY position",
      )
    ).rows;
  const shown = async (viewer = null) =>
    (await readPublicHomeFeatured(pool, viewer)).map((business) => business.id);
  const made = [];
  const business = async (title, status = "published") => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO directory_business (id,owner_user_id,title,category_id,status,package_access,
                                       published_at,city)
       VALUES($1,$2,$3,$4,$5,'first_year',CASE WHEN $5 = 'published' THEN now() END,'Tuzla')`,
      [id, member.user.id, title, categoryId, status],
    );
    made.push(id);
    return id;
  };
  const [first, second, third, fourth] = [
    await business("Istaknuta QA 1"),
    await business("Istaknuta QA 2"),
    await business("Istaknuta QA 3"),
    await business("Istaknuta QA 4"),
  ];
  const draft = await business("Istaknuta QA nacrt", "draft");

  try {
    await t.test(
      "a member and a guest cannot read or change the list, and nothing is written",
      async () => {
        for (const [headers, status] of [
          [member.headers, 403],
          [new Headers(), 401],
        ]) {
          const refused = (error) => error.status === status;
          await assert.rejects(store.list(headers), refused);
          await assert.rejects(store.add(headers, first), refused);
          await assert.rejects(store.remove(headers, first), refused);
          await assert.rejects(store.move(headers, first, "up"), refused);
          await assert.rejects(store.search(headers, "Istaknuta"), refused);
        }
        await assert.rejects(store.add(member.headers, first), { code: "OWNER_REQUIRED" });
        assert.equal(await count(), 0);
        assert.deepEqual(await shown(), []);
      },
    );

    await t.test("the administration adds up to three, reorders and removes", async () => {
      await store.add(owner.headers, first);
      await store.add(owner.headers, second);
      await store.add(owner.headers, third);
      assert.deepEqual(
        (await order()).map((row) => [row.business_id, row.position, row.chosen_by]),
        [
          [first, 0, owner.user.id],
          [second, 1, owner.user.id],
          [third, 2, owner.user.id],
        ],
      );
      await assert.rejects(store.add(owner.headers, fourth), { code: "FEATURED_FULL" });
      await assert.rejects(store.add(owner.headers, first), { code: "FEATURED_DUPLICATE" });
      await assert.rejects(store.move(owner.headers, fourth, "up"), {
        code: "FEATURED_NOT_FOUND",
      });
      // The database holds the same bound: no fourth place and no place twice.
      await assert.rejects(
        pool.query("INSERT INTO home_featured (business_id, position) VALUES ($1, 3)", [fourth]),
        { code: "23514" },
      );
      await assert.rejects(
        pool.query("INSERT INTO home_featured (business_id, position) VALUES ($1, 0)", [fourth]),
        { code: "23505" },
      );

      await store.move(owner.headers, third, "up");
      assert.deepEqual(
        (await order()).map((row) => row.business_id),
        [first, third, second],
      );
      await store.move(owner.headers, first, "down");
      assert.deepEqual(await shown(), [third, first, second]);
      // Moving the first one up changes nothing.
      await store.move(owner.headers, third, "up");
      assert.deepEqual(await shown(), [third, first, second]);

      await store.remove(owner.headers, first);
      assert.deepEqual(
        (await order()).map((row) => [row.business_id, row.position]),
        [
          [third, 0],
          [second, 1],
        ],
      );
      await store.set(owner.headers, [first, second, third]);
      assert.deepEqual(await shown(), [first, second, third]);
      const listed = await store.list(owner.headers);
      assert.equal(listed.operatorId, owner.user.id);
      assert.deepEqual(
        listed.featured.map((item) => [item.businessId, item.title, item.city, item.public]),
        [
          [first, "Istaknuta QA 1", "Tuzla", true],
          [second, "Istaknuta QA 2", "Tuzla", true],
          [third, "Istaknuta QA 3", "Tuzla", true],
        ],
      );
      // The search offers published businesses that are not chosen yet.
      const found = (await store.search(owner.headers, "Istaknuta QA")).map(
        (item) => item.businessId,
      );
      assert.deepEqual(found, [fourth]);
    });

    await t.test("an unpublished business cannot be chosen and is never shown", async () => {
      await store.remove(owner.headers, third);
      await assert.rejects(store.add(owner.headers, draft), { code: "BUSINESS_NOT_FOUND" });
      await assert.rejects(store.add(owner.headers, randomUUID()), { code: "BUSINESS_NOT_FOUND" });
      assert.equal(await count(), 2);
      // A chosen business that leaves public view leaves the home with it, and comes back.
      await pool.query("UPDATE directory_business SET status='draft' WHERE id=$1", [second]);
      assert.deepEqual(await shown(), [first]);
      assert.equal(
        (await store.list(owner.headers)).featured.find((item) => item.businessId === second)
          ?.public,
        false,
      );
      await pool.query(
        "UPDATE directory_business SET status='published', published_at=now() WHERE id=$1",
        [second],
      );
      assert.deepEqual(await shown(), [first, second]);
      await pool.query("UPDATE directory_business SET deleted_at=now() WHERE id=$1", [second]);
      assert.deepEqual(await shown(), [first]);
      await pool.query("UPDATE directory_business SET deleted_at=NULL WHERE id=$1", [second]);
      assert.deepEqual(await shown(), [first, second]);
    });

    await t.test("a viewer who blocked the owner does not see the business", async () => {
      await pool.query("INSERT INTO people_block(actor_id,target_id,blocked) VALUES($1,$2,true)", [
        other.user.id,
        member.user.id,
      ]);
      try {
        assert.deepEqual(await shown(other.user.id), []);
        assert.deepEqual(await shown(owner.user.id), [first, second]);
        assert.deepEqual(await shown(), [first, second]);
        const featured = await readPublicHomeFeatured(pool);
        assert.ok(featured.every((item) => item.featured === true));
        // Being chosen grants no mark: verification stays the business's own.
        assert.ok(featured.every((item) => item.verified === false));
      } finally {
        await pool.query("DELETE FROM people_block WHERE actor_id=$1 AND target_id=$2", [
          other.user.id,
          member.user.id,
        ]);
      }
    });

    await t.test("deleting a business removes its place; nothing is charged", async () => {
      await pool.query("DELETE FROM directory_business WHERE id=$1", [first]);
      made.splice(made.indexOf(first), 1);
      assert.deepEqual(
        (await order()).map((row) => row.business_id),
        [second],
      );
      const columns = (
        await pool.query(
          "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='home_featured'",
        )
      ).rows.map((row) => row.column_name);
      assert.deepEqual(columns.sort(), ["business_id", "chosen_at", "chosen_by", "position"]);
    });
  } finally {
    await pool.query("DELETE FROM home_featured");
    // Leave the member's account as it was found: later cases count its businesses.
    await pool.query("DELETE FROM directory_business WHERE id = ANY($1::uuid[])", [made]);
  }
}
