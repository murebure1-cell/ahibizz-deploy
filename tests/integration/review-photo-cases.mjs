import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/**
 * Migration 0118 (the bars, the three orders, tags and photos of a review) on the isolated schema
 * of business-reviews.test.mjs. Every person and address here is made up.
 */
export async function reviewPhotoCases(t, { pool, service, http, baseURL, actors, category }) {
  const [admin, owner, alice, bob] = actors;
  const sharp = (await import("sharp")).default;
  const denied = (promise, status, code) =>
    assert.rejects(promise, (error) => error.status === status && (!code || error.code === code));
  const business = randomUUID();
  await pool.query(
    "INSERT INTO directory_business(id,owner_user_id,title,category_id,status,published_at) VALUES($1,$2,'Ćevabdžinica Primjer',$3,'published',now())",
    [business, owner.user.id, category],
  );
  const image = (background = "#7be3b7") =>
    sharp({ create: { width: 24, height: 16, channels: 3, background } })
      .png()
      .toBuffer();
  const call = (actor, method, path, { body, type, origin = baseURL } = {}) =>
    http(
      new Request(`${baseURL}/api/reviews${path}`, {
        method,
        headers: {
          ...(actor ? Object.fromEntries(actor.headers) : {}),
          origin,
          ...(type ? { "content-type": type } : {}),
        },
        ...(body === undefined ? {} : { body }),
      }),
    );
  const save = (rating, version, extra = {}) => ({
    rating,
    text: "Ćevapi odlični, somun topao, a čekali smo kratko.",
    visitDate: "2025-06-15",
    expectedVersion: version,
    idempotencyKey: randomUUID(),
    ...extra,
  });
  const photoRows = async (review) =>
    (
      await pool.query(
        "SELECT count(*)::integer AS n FROM business_review_photo WHERE review_id=$1",
        [review],
      )
    ).rows[0].n;
  // 22 confirmed guest reviews, so the list has a second page; ratings 1 to 5 in turn.
  const guests = [];
  for (let index = 0; index < 22; index++) {
    const id = randomUUID();
    guests.push(id);
    await pool.query(
      "INSERT INTO business_review(id,business_id,guest_name,guest_email,rating,body,visit_date,version) VALUES($1,$2,'Amra Primjer',$3,$4,'Opis posjete gosta bez naloga.','2025-06-15',1)",
      [id, business, `gost-${index}@photo-fixture.invalid`, (index % 5) + 1],
    );
    await pool.query("UPDATE business_review SET guest_confirmed_at=now(),version=2 WHERE id=$1", [
      id,
    ]);
  }
  let a = await service.save(
    alice.headers,
    business,
    save(5, 0, { tags: ["good_price", "tasty"] }),
  );
  let b = await service.save(bob.headers, business, save(2, 0));

  await t.test("the bars count every visible review on each page, in three orders", async () => {
    const first = await service.list(business),
      second = await service.list(business, 2);
    assert.equal(first.items.length, 20);
    assert.equal(second.items.length, 4);
    assert.deepEqual(first.summary, second.summary);
    // Guests: 5,5,4,4,4 of ratings 1..5 (22 in turn); alice 5, bob 2.
    assert.deepEqual(first.summary, {
      count: 24,
      sum: 70,
      byRating: { 1: 5, 2: 6, 3: 4, 4: 4, 5: 5 },
    });
    for (const [sort, ordered] of [
      ["newest", () => true],
      ["best", (x, y) => x.rating >= y.rating],
      ["worst", (x, y) => x.rating <= y.rating],
    ]) {
      const all = [
        ...(await service.list(business, 1, sort)).items,
        ...(await service.list(business, 2, sort)).items,
      ];
      assert.equal(new Set(all.map((row) => row.id)).size, 24);
      for (let index = 1; index < all.length; index++) {
        const x = all[index - 1],
          y = all[index];
        assert.ok(ordered(x, y), sort);
        if (sort === "newest" || x.rating === y.rating)
          assert.ok(Date.parse(x.createdAt) >= Date.parse(y.createdAt), `${sort}: newest first`);
      }
    }
    const worst = await call(null, "GET", `/businesses/${business}?sort=worst&page=2`);
    assert.equal(worst.status, 200);
    const page = await worst.json();
    assert.equal(page.items.at(-1).rating, 5);
    assert.deepEqual(page.summary.byRating, first.summary.byRating);
    for (const query of ["?sort=oldest", "?sort=best&sort=worst", "?order=best"])
      assert.equal((await call(null, "GET", `/businesses/${business}${query}`)).status, 400);
    await denied(service.list(business, 1, "oldest"), 400, "INVALID_REVIEW_INPUT");
    const guest = first.items.find((row) => guests.includes(row.id));
    assert.deepEqual([guest.tags, guest.photos, guest.author.guest], [[], [], true]);
  });

  await t.test("tags are saved in the list's order, kept when left out and bounded", async () => {
    const listed = async () =>
      (await service.list(business, 1, "best")).items.find((row) => row.id === a.id).tags;
    assert.deepEqual((await service.own(alice.headers, business)).review.tags, [
      "tasty",
      "good_price",
    ]);
    assert.deepEqual(await listed(), ["tasty", "good_price"]);
    a = await service.save(alice.headers, business, save(5, a.version));
    assert.deepEqual(await listed(), ["tasty", "good_price"]);
    a = await service.save(alice.headers, business, save(5, a.version, { tags: [] }));
    assert.deepEqual(await listed(), []);
    for (const tags of [
      ["nope"],
      ["tasty", "tasty"],
      ["tasty", "friendly", "clean", "fast", "good_price", "tasty"],
      "tasty",
    ]) {
      const refused = await call(alice, "PUT", `/businesses/${business}/own`, {
        type: "application/json",
        body: JSON.stringify(save(5, a.version, { tags })),
      });
      assert.equal(refused.status, 400);
      assert.equal((await refused.json()).code, "INVALID_REVIEW_INPUT");
    }
    const all = ["fast", "clean", "good_price", "friendly", "tasty"];
    const saved = await call(alice, "PUT", `/businesses/${business}/own`, {
      type: "application/json",
      body: JSON.stringify(save(5, a.version, { tags: all })),
    });
    assert.equal(saved.status, 200);
    a = await saved.json();
    assert.deepEqual(await listed(), ["tasty", "friendly", "clean", "fast", "good_price"]);
    await assert.rejects(
      pool.query("UPDATE business_review SET tags='{nope}',version=version+1 WHERE id=$1", [a.id]),
      (error) => error.constraint === "business_review_tags_check",
    );
  });

  let versions;
  await t.test("the author fills, replaces and empties three slots; nobody else does", async () => {
    const path = (slot, review = a.id) => `/photos?review=${review}&slot=${slot}`;
    const put = async (slot, actor = alice, review = a.id) =>
      call(actor, "PUT", path(slot, review), { type: "image/png", body: await image() });
    const firstPut = await put(1);
    assert.equal(firstPut.status, 200);
    const first = (await firstPut.json()).photos;
    assert.deepEqual(first, [{ slot: 1, version: first[0].version, width: 24, height: 16 }]);
    const replaced = (await (await put(1)).json()).photos;
    assert.equal(replaced.length, 1);
    assert.ok(replaced[0].version > first[0].version);
    await put(2);
    const three = (await (await put(3)).json()).photos;
    assert.deepEqual(
      three.map((photo) => photo.slot),
      [1, 2, 3],
    );
    versions = three.map((photo) => photo.version);
    assert.equal(new Set(versions).size, 3);
    // A fourth slot, a missing slot, a guest's review, another account, a foreign origin.
    for (const query of [path(4), path(0), `/photos?review=${a.id}`, `${path(1)}&x=1`])
      assert.equal(
        (await call(alice, "PUT", query, { type: "image/png", body: await image() })).status,
        400,
      );
    assert.equal((await put(1, bob)).status, 404);
    assert.equal((await put(1, alice, guests[0])).status, 404);
    assert.equal((await call(bob, "DELETE", path(1))).status, 404);
    assert.equal(
      (await call(null, "PUT", path(1), { type: "image/png", body: await image() })).status,
      401,
    );
    assert.equal(
      (
        await call(alice, "PUT", path(1), {
          type: "image/png",
          body: await image(),
          origin: "https://evil.invalid",
        })
      ).status,
      403,
    );
    assert.equal(
      (await call(alice, "PUT", path(1), { type: "text/plain", body: "nije slika" })).status,
      415,
    );
    assert.equal(await photoRows(a.id), 3);
    // Public with the review at once, in the list and in the author's own read.
    const item = (await service.list(business, 1, "best")).items.find((row) => row.id === a.id);
    assert.deepEqual(item.photos, three);
    assert.deepEqual((await service.own(alice.headers, business)).review.photos, three);
    const served = await call(null, "GET", `/photos/${a.id}/1?v=${versions[0]}`);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get("content-type"), "image/webp");
    assert.equal(served.headers.get("cache-control"), "public, max-age=86400");
    assert.equal((await sharp(Buffer.from(await served.arrayBuffer())).metadata()).format, "webp");
    assert.equal(
      (await call(null, "GET", `/photos/${a.id}/1`)).headers.get("cache-control"),
      "no-store",
    );
    assert.equal((await call(null, "GET", `/photos/${a.id}/1?v=${first[0].version}`)).status, 404);
    assert.equal((await call(null, "GET", `/photos/${a.id}/4`)).status, 404);
    assert.equal((await call(null, "GET", `/photos/${a.id}/1?w=10`)).status, 400);
    const removed = await call(alice, "DELETE", path(2));
    assert.equal(removed.status, 200);
    assert.deepEqual(
      (await removed.json()).photos.map((photo) => photo.slot),
      [1, 3],
    );
    assert.equal((await call(alice, "DELETE", path(2))).status, 200);
    assert.equal((await call(null, "GET", `/photos/${a.id}/2?v=${versions[1]}`)).status, 404);
    // A photo does not move the review's version: the next save still fits.
    assert.equal((await service.own(alice.headers, business)).review.version, a.version);
  });

  await t.test("a photo is served only while its review is publicly listed", async () => {
    const address = `/photos/${a.id}/1?v=${versions[0]}`;
    await pool.query("UPDATE directory_business SET status='draft' WHERE id=$1", [business]);
    assert.equal((await call(null, "GET", address)).status, 404);
    await pool.query("UPDATE directory_business SET status='published' WHERE id=$1", [business]);
    await pool.query("UPDATE auth_user SET approval='suspended' WHERE id=$1", [alice.user.id]);
    assert.equal((await call(null, "GET", address)).status, 404);
    await pool.query("UPDATE auth_user SET approval='approved' WHERE id=$1", [alice.user.id]);
    assert.equal((await call(null, "GET", address)).status, 200);
  });

  await t.test("hiding and withdrawing a review remove its photos", async () => {
    const moderate = (hidden, version) => ({
      hidden,
      reason: hidden ? "Provjeren neprimjeren sadržaj." : "Ponovna provjera završena.",
      expectedVersion: version,
      idempotencyKey: randomUUID(),
    });
    a = await service.moderate(admin.headers, a.id, moderate(true, a.version));
    assert.equal(await photoRows(a.id), 0);
    assert.equal((await call(null, "GET", `/photos/${a.id}/1?v=${versions[0]}`)).status, 404);
    assert.deepEqual((await service.own(alice.headers, business)).review.photos, []);
    // The review is checked first: what is not a picture is not decoded to find that out.
    const wrong = Buffer.from("not a picture");
    await denied(service.memberPhoto(alice.headers, a.id, 1, wrong), 403, "REVIEW_HIDDEN");
    await denied(service.memberPhoto(bob.headers, a.id, 1, wrong), 404, "REVIEW_NOT_FOUND");
    a = await service.moderate(admin.headers, a.id, moderate(false, a.version));
    const again = (await service.memberPhoto(alice.headers, a.id, 1, await image())).photos;
    // An emptied slot never gets an address a cache may still hold.
    assert.ok(again[0].version > Math.max(...versions));
    a = await service.withdraw(alice.headers, business, {
      expectedVersion: a.version,
      idempotencyKey: randomUUID(),
    });
    assert.equal(await photoRows(a.id), 0);
    assert.equal((await call(null, "GET", `/photos/${a.id}/1?v=${again[0].version}`)).status, 404);
    await denied(service.memberPhoto(alice.headers, a.id, 1, wrong), 404, "REVIEW_NOT_FOUND");
    await denied(service.memberPhoto(alice.headers, a.id, 1, null), 404, "REVIEW_NOT_FOUND");
  });

  await t.test("erasing the account removes its reviews' photos", async () => {
    await service.memberPhoto(bob.headers, b.id, 3, await image("#335577"));
    assert.equal(await photoRows(b.id), 1);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE auth_user SET role='member', approval='suspended', "emailVerified"=false,
         profile_verified=false, image=NULL, name='Obrisan nalog',
         email='erased-'||gen_random_uuid()||'@ahibizz.invalid', erased_at=now() WHERE id=$1`,
        [bob.user.id],
      );
      await client.query("SELECT erase_account_content($1, 'x@erased.invalid')", [bob.user.id]);
      assert.equal(
        (
          await client.query(
            "SELECT count(*)::integer AS n FROM business_review_photo WHERE review_id=$1",
            [b.id],
          )
        ).rows[0].n,
        0,
      );
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
    assert.equal(await photoRows(b.id), 1);
    b = await service.withdraw(bob.headers, business, {
      expectedVersion: b.version,
      idempotencyKey: randomUUID(),
    });
    assert.equal(await photoRows(b.id), 0);
  });
}
