import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/**
 * Lists in "Sačuvano" (the owner's decision of 2026-12-11; migration 0092) on the real database:
 * private to their account, a business only while saved and in one list, the technical limits,
 * and erasure. Runs inside the isolated favorites fixture.
 */
export async function testSavedLists(
  t,
  { pool, auth, admin, alice, bob, category, favorites, command, baseURL },
) {
  const { createSavedListsService, createSavedListsHttpHandler } = await import(
    "../../src/server/saved-lists.ts"
  );
  const lists = createSavedListsService({ auth, pool }),
    http = createSavedListsHttpHandler({ service: lists, baseURL });
  const denied = (fn, status, code) =>
    assert.rejects(fn, (error) => error.status === status && (!code || error.code === code));
  async function published(title) {
    const id = randomUUID();
    await pool.query(
      "INSERT INTO directory_business(id,owner_user_id,title,category_id,status,published_at) VALUES($1,$2,$3,$4,'published',now())",
      [id, admin.user.id, title, category],
    );
    return id;
  }
  async function save(actor, id) {
    const state = (await favorites.states(actor.headers, [id])).items[0];
    return favorites.set(actor.headers, id, command(true, state.version));
  }
  async function unsave(actor, id) {
    const state = (await favorites.states(actor.headers, [id])).items[0];
    return favorites.set(actor.headers, id, command(false, state.version));
  }
  const items = async (business) =>
    (
      await pool.query(
        "SELECT list_id,account_id FROM saved_list_item WHERE business_id=$1 ORDER BY account_id",
        [business],
      )
    ).rows;
  let first;

  await t.test(
    "a list is its account's alone: another can neither read nor change it",
    async () => {
      const made = await lists.create(alice.headers, { name: "  Primjer lista  " });
      first = made.listId;
      assert.equal(made.accountId, alice.user.id);
      assert.deepEqual(
        made.lists.map((list) => [list.id, list.name, list.count]),
        [[first, "Primjer lista", 0]],
      );
      assert.deepEqual((await lists.overview(bob.headers)).lists, []);
      // Alice's saved business: bob saves nothing here, so his favorites stay untouched.
      const business = await published("Lista privatnost");
      await save(alice, business);
      for (const attempt of [
        () => lists.list(bob.headers, first),
        () => lists.rename(bob.headers, first, { name: "Tuđa" }),
        () => lists.add(bob.headers, first, business),
        () => lists.take(bob.headers, first, business),
        () => lists.remove(bob.headers, first),
      ])
        await denied(attempt, 404, "SAVED_LIST_NOT_FOUND");
      assert.deepEqual(
        (await pool.query("SELECT name,account_id FROM saved_list WHERE id=$1", [first])).rows,
        [{ name: "Primjer lista", account_id: alice.user.id }],
      );
      assert.deepEqual(await items(business), []);
      await denied(() => lists.overview(new Headers()), 401);
      // A change names the account the page shows.
      const unnamed = new Headers(alice.headers);
      unnamed.delete("X-AhiBizz-Account-ID");
      await denied(
        () => lists.rename(unnamed, first, { name: "X" }),
        401,
        "ACCOUNT_IDENTITY_CHANGED",
      );
    },
  );

  await t.test(
    "a business goes into one list while it is saved, and leaves it with the heart",
    async () => {
      const business = await published("Lista jedna");
      await denied(() => lists.add(alice.headers, first, business), 409, "BUSINESS_NOT_SAVED");
      await save(alice, business);
      const added = await lists.add(alice.headers, first, business);
      assert.equal(added.lists.find((list) => list.id === first).count, 1);
      assert.deepEqual(
        added.lists.find((list) => list.id === first).preview.map((item) => item.id),
        [business],
      );
      assert.equal("ownerId" in added.lists[0].preview[0], false);
      // A new list with the business takes it out of the first: one list per account.
      const second = await lists.create(alice.headers, { name: "Druga", businessId: business });
      assert.deepEqual(await items(business), [
        { list_id: second.listId, account_id: alice.user.id },
      ]);
      const page = await lists.list(alice.headers, second.listId);
      assert.deepEqual([page.list.count, page.items.map((item) => item.id)], [1, [business]]);
      // Out of the list it stays saved; off the heart it leaves every list.
      await lists.take(alice.headers, second.listId, business);
      assert.deepEqual(await items(business), []);
      assert.equal((await favorites.states(alice.headers, [business])).items[0].saved, true);
      await lists.add(alice.headers, second.listId, business);
      await unsave(alice, business);
      assert.deepEqual(await items(business), []);
      // A hidden business cannot be added, and deleting a list keeps the saved businesses.
      await pool.query("UPDATE directory_business SET status='draft' WHERE id=$1", [business]);
      await denied(() => lists.add(alice.headers, first, business), 404, "BUSINESS_NOT_FOUND");
      const kept = await published("Lista ostaje sačuvana");
      await save(alice, kept);
      await lists.add(alice.headers, second.listId, kept);
      await lists.remove(alice.headers, second.listId);
      assert.deepEqual(await items(kept), []);
      assert.equal((await favorites.states(alice.headers, [kept])).items[0].saved, true);
    },
  );

  await t.test(
    "names and the technical limit are kept by the server and the database",
    async () => {
      for (const name of ["", "   ", "a".repeat(51), "Red\nnovi"])
        await denied(() => lists.create(alice.headers, { name }), 400, "INVALID_SAVED_LIST");
      await denied(() => lists.create(alice.headers, { name: "X", extra: 1 }), 400);
      const have = (await lists.overview(alice.headers)).lists.length;
      for (let n = have; n < 50; n++) await lists.create(alice.headers, { name: `Lista ${n}` });
      await denied(() => lists.create(alice.headers, { name: "Previše" }), 409, "SAVED_LIST_LIMIT");
      await assert.rejects(
        () =>
          pool.query("INSERT INTO saved_list(account_id,name) VALUES($1,'Mimo servera')", [
            alice.user.id,
          ]),
        (error) => error.code === "23514",
      );
    },
  );

  await t.test("removing a business or erasing the account clears the lists", async () => {
    const business = await published("Lista uklanjanje");
    await save(alice, business);
    await lists.add(alice.headers, first, business);
    await pool.query(
      "UPDATE directory_business SET deleted_at=now(),deleted_by=$2,status='archived',archived_at=now() WHERE id=$1",
      [business, admin.user.id],
    );
    await pool.query("SELECT erase_business_content($1)", [business]);
    assert.deepEqual(await items(business), []);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // As eraseAccountRows does it, inside a transaction that is rolled back below.
      await client.query(
        `UPDATE auth_user SET name='Obrisan nalog',email=$2,"emailVerified"=false,image=NULL,
           profile_verified=false,approval='suspended',role='member',erased_at=clock_timestamp()
         WHERE id=$1`,
        [alice.user.id, `erased-${randomUUID()}@ahibizz.invalid`],
      );
      await client.query("SELECT erase_account_content($1,$2)", [alice.user.id, alice.user.email]);
      const left = (
        await client.query(
          "SELECT (SELECT count(*) FROM saved_list WHERE account_id=$1)::integer AS lists,(SELECT count(*) FROM saved_list_item WHERE account_id=$1)::integer AS items",
          [alice.user.id],
        )
      ).rows[0];
      assert.deepEqual(left, { lists: 0, items: 0 });
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  await t.test(
    "the interface answers private no-store and changes only from its origin",
    async () => {
      const read = await http(
        new Request(`${baseURL}/api/saved-lists`, { headers: alice.headers }),
      );
      assert.equal(read.status, 200);
      assert.equal(read.headers.get("Cache-Control"), "private, no-store");
      const foreign = await http(
        new Request(`${baseURL}/api/saved-lists/${first}`, {
          method: "PATCH",
          headers: {
            ...Object.fromEntries(alice.headers),
            origin: "https://foreign.invalid",
            "content-type": "application/json",
          },
          body: JSON.stringify({ name: "Strana" }),
        }),
      );
      assert.equal(foreign.status, 403);
      assert.equal(
        (await pool.query("SELECT name FROM saved_list WHERE id=$1", [first])).rows[0].name,
        "Primjer lista",
      );
    },
  );
}
