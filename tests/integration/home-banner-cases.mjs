import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { createHomeBannerStore, liveHomeBannerSql } from "../../src/server/home-banner.ts";

/**
 * The home banner (migration 0074) on the directory suite's isolated schema: set by the
 * administration alone, shown only inside its time and while what it leads to is public, never
 * charged. Run while `owner` still holds the administrator's role.
 */
export async function testHomeBanner(
  t,
  { auth, pool, directoryRequest, owner, member, categoryId },
) {
  const store = createHomeBannerStore(auth, pool);
  const live = async () => (await pool.query(liveHomeBannerSql)).rows;
  const count = async (table) =>
    (await pool.query(`SELECT count(*)::integer AS n FROM ${table}`)).rows[0].n;
  const existing = [];
  for (const table of ["promotion_order", "wallet_category_promotion", "wallet_package_period"])
    if ((await pool.query("SELECT to_regclass($1) AS t", [table])).rows[0].t) existing.push(table);
  const moneyBefore = {};
  for (const table of existing) moneyBefore[table] = await count(table);
  const hour = 60 * 60 * 1000;
  const input = (change = {}) => ({
    businessId: null,
    url: "/pretraga?zene=1",
    title: "Baner QA",
    subtitle: null,
    ctaLabel: "Pošalji upit",
    startsAt: new Date(Date.now() - hour),
    endsAt: null,
    active: true,
    position: 0,
    ...change,
  });
  const linked = (change = {}) => input({ businessId: business, url: null, ...change });
  const business = randomUUID();
  await pool.query(
    `INSERT INTO directory_business (id,owner_user_id,title,category_id,status,package_access,
                                     published_at,city)
     VALUES($1,$2,'Baner QA radnja',$3,'published','first_year',now(),'Mostar')`,
    [business, member.user.id, categoryId],
  );
  const made = [];

  try {
    await t.test(
      "a member and a guest cannot read or write banners, and nothing is written",
      async () => {
        for (const [headers, status] of [
          [member.headers, 403],
          [new Headers(), 401],
        ]) {
          const refused = (error) => error.status === status;
          await assert.rejects(store.list(headers), refused);
          await assert.rejects(store.save(headers, input()), refused);
        }
        await assert.rejects(store.save(member.headers, input()), { code: "OWNER_REQUIRED" });
        assert.equal(await count("home_banner"), 0);
      },
    );

    await t.test("the table keeps one destination, a safe address and its bounds", async () => {
      const insert = (url, businessId, endsAt = null) =>
        pool.query(
          `INSERT INTO home_banner (id,business_id,url,title,starts_at,ends_at)
           VALUES($1,$2,$3,'Granica QA',now(),$4)`,
          [randomUUID(), businessId, url, endsAt],
        );
      for (const [url, id] of [
        ["/x", business],
        [null, null],
        ["http://example.invalid", null],
        ["javascript:alert(1)", null],
      ])
        await assert.rejects(insert(url, id), { code: "23514" }, String(url));
      await assert.rejects(insert("/x", null, new Date(Date.now() - hour)), { code: "23514" });
      assert.equal(await count("home_banner"), 0);
    });

    await t.test(
      "the administration's banner shows only in its time, switched on and leading somewhere public",
      async () => {
        const { id } = await store.save(owner.headers, linked());
        made.push(id);
        let shown = await live();
        assert.deepEqual(
          shown.map((row) => [row.id, row.businessId, row.businessName, row.businessCity]),
          [[id, business, "Baner QA radnja", "Mostar"]],
        );
        // An unpublished business hides its banner.
        await pool.query("UPDATE directory_business SET status='draft' WHERE id=$1", [business]);
        assert.deepEqual(await live(), []);
        await pool.query("UPDATE directory_business SET status='published' WHERE id=$1", [
          business,
        ]);
        assert.equal((await live()).length, 1);

        // Not yet started, already ended, or switched off: not on the home page.
        await store.save(owner.headers, {
          ...linked({ startsAt: new Date(Date.now() + hour) }),
          id,
        });
        assert.deepEqual(await live(), []);
        await store.save(owner.headers, {
          ...linked({
            startsAt: new Date(Date.now() - 2 * hour),
            endsAt: new Date(Date.now() - hour),
          }),
          id,
        });
        assert.deepEqual(await live(), []);
        await store.save(owner.headers, { ...linked(), id });
        assert.equal((await live()).length, 1);
        await assert.rejects(store.switchOff(member.headers, id), { code: "OWNER_REQUIRED" });
        await store.switchOff(owner.headers, id);
        assert.deepEqual(await live(), []);
        assert.deepEqual(
          (await pool.query("SELECT active, updated_by FROM home_banner WHERE id=$1", [id]))
            .rows[0],
          { active: false, updated_by: owner.user.id },
        );

        // The lower position stands first among two live banners.
        const second = await store.save(owner.headers, input({ position: 1, title: "Drugi QA" }));
        made.push(second.id);
        const first = await store.save(owner.headers, input({ position: 0, title: "Prvi QA" }));
        made.push(first.id);
        shown = await live();
        assert.deepEqual(
          shown.map((item) => item.id),
          [first.id],
        );
        assert.equal(shown[0].url, "/pretraga?zene=1");
        assert.equal(shown[0].businessId, null);
      },
    );

    await t.test(
      "a missing business or banner is refused; a picture is stored as WebP",
      async () => {
        await assert.rejects(
          store.save(owner.headers, input({ businessId: randomUUID(), url: null })),
          { code: "BUSINESS_NOT_FOUND" },
        );
        await assert.rejects(store.save(owner.headers, { ...input(), id: randomUUID() }), {
          code: "BANNER_NOT_FOUND",
        });
        await assert.rejects(store.switchOff(owner.headers, randomUUID()), {
          code: "BANNER_NOT_FOUND",
        });
        const png = await sharp({
          create: {
            width: 2400,
            height: 900,
            channels: 3,
            background: { r: 20, g: 120, b: 110 },
          },
        })
          .png()
          .toBuffer();
        const picture = input({ title: "Slika QA", position: 2 });
        const { id } = await store.save(owner.headers, {
          ...picture,
          image: new Uint8Array(png),
        });
        made.push(id);
        assert.deepEqual(
          (
            await pool.query(
              "SELECT mime, width, height FROM home_banner_image WHERE banner_id=$1",
              [id],
            )
          ).rows[0],
          { mime: "image/webp", width: 1600, height: 600 },
        );
        assert.ok((await store.image(owner.headers, id)).bytes.length > 0);
        await assert.rejects(store.image(member.headers, id), { code: "OWNER_REQUIRED" });
        await store.save(owner.headers, { ...picture, id, dropImage: true });
        assert.equal(await count("home_banner_image"), 0);
        await assert.rejects(
          store.save(owner.headers, { ...input(), image: new Uint8Array([1, 2, 3]) }),
          { code: "MEDIA_INVALID" },
        );
      },
    );

    await t.test("banners charge nothing, and deleting one removes it for good", async () => {
      for (const table of existing) assert.equal(await count(table), moneyBefore[table], table);
      const columns = (
        await pool.query(
          "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='home_banner'",
        )
      ).rows.map((row) => row.column_name);
      for (const column of columns)
        assert.doesNotMatch(column, /price|amount|payment|package|order|wallet|owner/, column);
      assert.equal((await store.list(owner.headers)).banners.length, made.length);
      await assert.rejects(store.remove(member.headers, made[0]), { code: "OWNER_REQUIRED" });
      for (const id of made) await store.remove(owner.headers, id);
      await store.remove(owner.headers, made[0]);
      assert.equal(await count("home_banner"), 0);
    });
  } finally {
    await pool.query("DELETE FROM home_banner");
    // Leave the member's account as it was found: later cases count its businesses.
    const { version } = (
      await pool.query("SELECT version FROM directory_business WHERE id=$1", [business])
    ).rows[0];
    const removed = await directoryRequest("DELETE", `/api/directory/mine/${business}`, {
      actor: owner,
      body: { expectedVersion: version },
    });
    assert.equal(removed.status, 200);
  }
}
