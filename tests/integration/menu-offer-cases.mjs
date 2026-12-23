import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { offerItemLimits } from "../../src/lib/offer-items.ts";
import {
  deleteOwnMenuFile,
  menuFileResponse,
  menuFileRule,
  putOwnMenuFile,
  readMenuFilePage,
  readOwnMenu,
  readPublicMenu,
  saveOwnMenu,
} from "../../src/server/business-menu.ts";
import { readOwnOffer, readPublicOffer, saveOwnOfferItem } from "../../src/server/offer-items.ts";
import { recordView, viewTarget } from "../../src/server/views.ts";

// Djelatnost, jelovnik i proizvodi, second round (migration 0121, contract part 5.6) on the
// directory suite's isolated schema: several subcategories, the booking flag, views in the
// owner's list, the new menu fields with "confirmed", the menu's file, and a product's quantity.
export async function testMenuAndOffer(
  t,
  { auth, pool, directory, directoryRequest, owner, member, other },
) {
  async function listing(ownerId, title, categoryId, status = "published") {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO directory_business (id,owner_user_id,title,category_id,status,package_access,
                                       published_at,city,country_code,latitude,longitude)
       VALUES($1,$2,$3,$4,$5,'first_year',now(),'Tuzla','BA',44.5,18.6)`,
      [id, ownerId, title, categoryId, status],
    );
    return id;
  }
  // A removed business keeps its row (0031): archived, with who removed it.
  const remove = (id) =>
    pool.query(
      "UPDATE directory_business SET status='archived', archived_at=now(), deleted_at=now(), deleted_by=$2 WHERE id=$1",
      [id, owner.user.id],
    );
  const refused = (operation, status, code) =>
    assert.rejects(operation, (error) => error.status === status && (!code || error.code === code));
  let main;
  let kinds;
  let stranger;

  await t.test("a category may say its businesses work by appointment", async () => {
    main = await directory.createCategory(owner.headers, {
      name: "Njega 0121",
      slug: "njega-0121",
      booking: true,
    });
    assert.equal(main.booking, true);
    kinds = [];
    for (const index of [1, 2, 3, 4, 5, 6, 7])
      kinds.push(
        await directory.createCategory(owner.headers, {
          name: `Njega vrsta ${index}`,
          slug: `njega-0121-vrsta-${index}`,
          parentId: main.id,
        }),
      );
    // A subcategory reads its parent's flag, like vehicleRental.
    assert.equal(kinds[0].booking, true);
    const plain = await directory.createCategory(owner.headers, {
      name: "Trgovina 0121",
      slug: "trgovina-0121",
    });
    stranger = await directory.createCategory(owner.headers, {
      name: "Trgovina vrsta",
      slug: "trgovina-0121-vrsta",
      parentId: plain.id,
    });
    assert.equal(stranger.booking, false);
    const { categories } = (await directoryRequest("GET", "/api/directory/categories")).data;
    const flag = (slug) => categories.find((row) => row.slug === slug)?.booking;
    assert.equal(flag("njega-0121"), true);
    assert.equal(flag("njega-0121-vrsta-3"), true);
    assert.equal(flag("trgovina-0121"), false);
    // The migration set it for the seeded main category by its slug, and its children follow.
    assert.equal(flag("zdravstvo"), true);
    assert.equal(flag("zdravstvo-stomatolog"), true);
    assert.equal(flag("mesnice"), false);
    await refused(
      () => directory.createCategory(owner.headers, { name: "X", slug: "x-0121", booking: "da" }),
      400,
    );
  });

  await t.test(
    "subcategoryIds: up to six of the chosen category, the first the main one",
    async () => {
      const ids = kinds.map((row) => row.id);
      const base = { title: "Salon šest vrsta 0121", categoryId: main.id };
      const wrong = await directoryRequest("POST", "/api/directory/mine", {
        actor: owner,
        key: randomUUID(),
        body: { ...base, subcategoryIds: [ids[0], stranger.id] },
      });
      assert.deepEqual(
        [wrong.status, wrong.data],
        [400, { code: "INVALID_DIRECTORY_INPUT", field: "subcategoryIds" }],
      );
      for (const list of [ids, [ids[0], ids[0]], "sve"])
        assert.equal(
          (
            await directoryRequest("POST", "/api/directory/mine", {
              actor: owner,
              key: randomUUID(),
              body: { ...base, subcategoryIds: list },
            })
          ).status,
          400,
        );
      // The two ways of writing the same thing are not mixed.
      assert.equal(
        (
          await directoryRequest("POST", "/api/directory/mine", {
            actor: owner,
            key: randomUUID(),
            body: { ...base, subcategoryIds: [ids[0]], extraSubcategoryIds: [ids[1]] },
          })
        ).status,
        400,
      );
      const made = await directoryRequest("POST", "/api/directory/mine", {
        actor: owner,
        key: randomUUID(),
        body: { ...base, subcategoryIds: ids.slice(0, 3) },
      });
      assert.equal(made.status, 201);
      let business = made.data.business;
      assert.equal(business.subcategoryId, ids[0]);
      assert.deepEqual(business.extraSubcategoryIds, [ids[1], ids[2]]);
      assert.deepEqual(business.subcategoryIds, ids.slice(0, 3));

      const six = [ids[1], ids[0], ids[2], ids[3], ids[4], ids[5]];
      const patched = await directoryRequest("PATCH", `/api/directory/mine/${business.id}`, {
        actor: owner,
        body: { expectedVersion: business.version, subcategoryIds: six },
      });
      assert.equal(patched.status, 200);
      business = patched.data.business;
      assert.deepEqual(business.subcategoryIds, six);
      assert.equal(business.subcategoryId, ids[1]);
      const foreign = await directoryRequest("PATCH", `/api/directory/mine/${business.id}`, {
        actor: owner,
        body: { expectedVersion: business.version, subcategoryIds: [stranger.id] },
      });
      assert.deepEqual([foreign.status, foreign.data.field], [400, "subcategoryIds"]);

      // An older client sends only subcategoryId: it answers as before, the 409 included, and the
      // other choices that still fit are kept.
      const old = await directoryRequest("PATCH", `/api/directory/mine/${business.id}`, {
        actor: owner,
        body: { expectedVersion: business.version, subcategoryId: ids[2] },
      });
      assert.equal(old.status, 200);
      business = old.data.business;
      assert.equal(business.subcategoryId, ids[2]);
      assert.deepEqual(business.subcategoryIds, [ids[2], ids[0], ids[3], ids[4], ids[5]]);
      const conflict = await directoryRequest("PATCH", `/api/directory/mine/${business.id}`, {
        actor: owner,
        body: { expectedVersion: business.version, subcategoryId: stranger.id },
      });
      assert.deepEqual([conflict.status, conflict.data], [409, { code: "CATEGORY_CONFLICT" }]);
      const none = await directoryRequest("PATCH", `/api/directory/mine/${business.id}`, {
        actor: owner,
        body: { expectedVersion: business.version, title: "Salon šest vrsta 0121 b" },
      });
      assert.deepEqual(none.data.business.subcategoryIds, business.subcategoryIds);
      business = none.data.business;

      // Public: search by any of the subcategories finds it, and the object carries the list.
      await pool.query(
        "UPDATE directory_business SET status='published', published_at=now() WHERE id=$1",
        [business.id],
      );
      for (const [sub, found] of [
        [ids[5], true],
        [ids[2], true],
        [ids[6], false],
      ]) {
        const result = await directoryRequest(
          "GET",
          `/api/directory/businesses?subcategoryId=${sub}`,
        );
        assert.equal(
          result.data.items.some((row) => row.id === business.id),
          found,
          sub,
        );
      }
      const shown = await directoryRequest("GET", `/api/directory/businesses/${business.id}`);
      assert.deepEqual(shown.data.business.subcategoryIds, business.subcategoryIds);
      assert.equal(Object.hasOwn(shown.data.business, "views"), false);

      // D1: opens of the last 30 days on each of the owner's businesses.
      for (const _ of [1, 2]) await recordView(pool, viewTarget("business", business.id), null);
      const mine = await directoryRequest(
        "GET",
        `/api/directory/mine?q=${encodeURIComponent("Salon šest vrsta 0121")}`,
        { actor: owner },
      );
      assert.equal(mine.data.items.find((row) => row.id === business.id).views, 2);
      await pool.query("UPDATE business_view_day SET day = day - 31 WHERE business_id=$1", [
        business.id,
      ]);
      const later = await directoryRequest(
        "GET",
        `/api/directory/mine?q=${encodeURIComponent("Salon šest vrsta 0121")}`,
        { actor: owner },
      );
      assert.equal(later.data.items.find((row) => row.id === business.id).views, 0);
      await remove(business.id);
    },
  );

  await t.test("a member's change of the list waits for review and is approved whole", async () => {
    const ids = kinds.map((row) => row.id);
    const id = await listing(member.user.id, "Salon na pregledu 0121", main.id);
    const before = (await directoryRequest("GET", `/api/directory/mine/${id}`, { actor: member }))
      .data.business;
    assert.deepEqual(before.subcategoryIds, []);
    const staged = await directoryRequest("PATCH", `/api/directory/mine/${id}`, {
      actor: member,
      body: { expectedVersion: before.version, subcategoryIds: [ids[3], ids[4], ids[0], ids[1]] },
    });
    assert.equal(staged.status, 200);
    // Published values stand until the administration decides; the proposal carries the list.
    assert.deepEqual(staged.data.business.subcategoryIds, []);
    assert.deepEqual(staged.data.business.editorialRevision.fields, {
      subcategoryId: ids[3],
      extraSubcategoryIds: [ids[4], ids[0], ids[1]],
    });
    const approved = await directoryRequest("PATCH", `/api/directory/review/${id}`, {
      actor: owner,
      body: { expectedVersion: staged.data.business.version, status: "approve-changes" },
    });
    assert.equal(approved.status, 200);
    assert.deepEqual(approved.data.business.subcategoryIds, [ids[3], ids[4], ids[0], ids[1]]);
    await remove(id);
  });

  await t.test("the menu's new fields, the file and a product's quantity", async () => {
    const restaurant = await listing(member.user.id, "Ćevabdžinica 0121", main.id);
    const butcher = await listing(other.user.id, "Mesnica 0121", main.id);
    const meat = { kind: "Junetina", supplier: "Mesnica 0121", supplierBusinessId: butcher };
    const input = {
      items: [
        {
          name: "Ćevapi, 10 komada",
          priceCents: 1200,
          group: "Roštilj",
          description: "U somunu, luk, kajmak",
          photoSlot: 2,
          meat,
        },
        { name: "Čaj", priceCents: 200 },
      ],
      meat: [meat, { kind: "Piletina", supplier: "Peradarstvo Lukavac" }],
      expectedVersion: 0,
    };
    // The picture of a dish is one of the business's own gallery pictures.
    await refused(
      () => saveOwnMenu(auth, pool, member.headers, restaurant, input),
      400,
      "INVALID_MENU_PHOTO",
    );
    const picture = await sharp({
      create: { width: 60, height: 90, channels: 3, background: "#ffffff" },
    })
      .png()
      .toBuffer();
    const webp = await sharp(picture).webp().toBuffer();
    await pool.query(
      `INSERT INTO directory_business_image (business_id,kind,slot,bytes,mime,width,height,version)
       SELECT id,'gallery',2,$2,'image/webp',60,90,version FROM directory_business WHERE id=$1`,
      [restaurant, webp],
    );
    const saved = await saveOwnMenu(auth, pool, member.headers, restaurant, input);
    const unconfirmed = { ...meat, confirmed: false };
    assert.deepEqual(saved, {
      items: [{ ...input.items[0], meat: unconfirmed }, input.items[1]],
      meat: [
        unconfirmed,
        {
          kind: "Piletina",
          supplier: "Peradarstvo Lukavac",
          supplierBusinessId: null,
          confirmed: false,
        },
      ],
      file: null,
      version: 1,
    });
    // The owner cannot say "confirmed" herself.
    const claimed = await saveOwnMenu(auth, pool, member.headers, restaurant, {
      ...input,
      meat: [{ ...meat, confirmed: true }],
      expectedVersion: 1,
    });
    assert.equal(claimed.meat[0].confirmed, false);

    // Confirmed only while a confirmed partnership stands in which the restaurant buys from it.
    const partnership = randomUUID();
    await pool.query(
      `INSERT INTO business_partnership (id,buyer_business_id,supplier_business_id,
                                         requester_business_id,items,status)
       VALUES ($1,$2,$3,$2,ARRAY['Junetina'],'pending')`,
      [partnership, restaurant, butcher],
    );
    const confirmed = async (read = () => readPublicMenu(pool, restaurant)) => {
      const menu = await read();
      return [menu.items[0].meat.confirmed, menu.meat[0].confirmed];
    };
    assert.deepEqual(await confirmed(), [false, false]);
    await pool.query(
      "UPDATE business_partnership SET status='confirmed',confirmed_at=now() WHERE id=$1",
      [partnership],
    );
    assert.deepEqual(await confirmed(), [true, true]);
    assert.deepEqual(
      await confirmed(async () => (await readOwnMenu(auth, pool, member.headers, restaurant)).menu),
      [true, true],
    );
    // The butcher's own menu naming the restaurant is not a supplier's confirmation.
    await saveOwnMenu(auth, pool, other.headers, butcher, {
      items: [],
      meat: [{ kind: "Junetina", supplier: "Ćevabdžinica 0121", supplierBusinessId: restaurant }],
      expectedVersion: 0,
    });
    assert.equal((await readPublicMenu(pool, butcher)).meat[0].confirmed, false);
    await pool.query("UPDATE business_partnership SET status='ended',closed_at=now() WHERE id=$1", [
      partnership,
    ]);
    assert.deepEqual(await confirmed(), [false, false]);

    // A row from before 0121 reads as it did; only the meat rows say "not confirmed".
    await pool.query(
      `UPDATE business_menu SET items='[{"name":"Sahan","priceCents":900}]'::jsonb,
         meat='[{"kind":"Piletina","supplier":"Mesnica"}]'::jsonb WHERE business_id=$1`,
      [restaurant],
    );
    const old = await readPublicMenu(pool, restaurant);
    assert.deepEqual(old.items, [{ name: "Sahan", priceCents: 900 }]);
    assert.deepEqual(old.meat, [
      { kind: "Piletina", supplier: "Mesnica", supplierBusinessId: null, confirmed: false },
    ]);

    // "PDF ili slike": pictures by page, or one PDF; one kind removes the other.
    const put = (page, kind, bytes, actor = member) =>
      putOwnMenuFile(auth, pool, actor.headers, restaurant, page, kind, bytes);
    const pdf = Buffer.from("%PDF-1.4\n% an isolated fixture, not a real document\n%%EOF\n");
    // Another's menu is refused before the picture is decoded: a broken one answers the same.
    for (const bytes of [picture, pdf])
      await refused(() => put(1, "image", bytes, other), 404, "BUSINESS_NOT_FOUND");
    await refused(() => put(1, "image", pdf), 400, "MEDIA_INVALID");
    await refused(() => put(1, "pdf", picture), 400, "INVALID_MENU_FILE");
    await refused(() => put(2, "pdf", pdf), 400, "INVALID_MENU_FILE");
    await refused(() => put(1, "pdf", Buffer.concat([pdf, Buffer.alloc(5 * 1024 * 1024)])), 413);
    await put(1, "image", picture);
    let file = await put(2, "image", picture);
    assert.equal(file.kind, "images");
    assert.deepEqual(
      file.pages.map((row) => row.page),
      [1, 2],
    );
    const firstVersion = file.pages[0].version;
    file = await put(1, "image", picture);
    assert.ok(file.pages[0].version > firstVersion);
    assert.deepEqual((await readPublicMenu(pool, restaurant)).file, file);
    const page = await readMenuFilePage(pool, restaurant, 1, null);
    assert.equal(page.mime, "image/webp");
    assert.equal((await sharp(page.bytes).metadata()).format, "webp");
    assert.equal(menuFileResponse(page, page.version).headers.get("content-type"), "image/webp");
    // Cached for everyone only under its own version; any other number is no file at all.
    assert.equal(page.version, String(file.pages[0].version));
    assert.equal(
      menuFileResponse(page, page.version).headers.get("cache-control"),
      "public, max-age=86400",
    );
    assert.equal(menuFileResponse(page, null).headers.get("cache-control"), "private, no-store");
    for (const other of [String(firstVersion), "999999999", "", "x"]) {
      const stale = menuFileResponse(page, other);
      assert.deepEqual([stale.status, stale.headers.get("cache-control")], [404, "no-store"]);
    }
    // Nobody's upload is decoded before she is signed in: a broken picture answers 401, not 400.
    await refused(
      () => putOwnMenuFile(auth, pool, new Headers(), restaurant, 1, "image", pdf),
      401,
    );

    file = await put(1, "pdf", pdf);
    assert.deepEqual([file.kind, file.pages.length, file.pages[0].page], ["pdf", 1, 1]);
    const download = await readMenuFilePage(pool, restaurant, 1, null);
    assert.deepEqual(download.bytes, pdf);
    const response = menuFileResponse(download, download.version);
    // A PDF is whatever its owner sent: a download only, never shown on an AhiBizz page.
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.match(response.headers.get("content-disposition"), /^attachment/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(await readMenuFilePage(pool, restaurant, 2, null), null);

    // Not public while the business is a draft: only its owner reads the file.
    await pool.query("UPDATE directory_business SET status='draft' WHERE id=$1", [restaurant]);
    assert.equal(await readMenuFilePage(pool, restaurant, 1, null), null);
    assert.equal(await readMenuFilePage(pool, restaurant, 1, other.user.id), null);
    const own = await readMenuFilePage(pool, restaurant, 1, member.user.id);
    assert.equal(own.open, false);
    assert.equal(
      menuFileResponse(own, own.version).headers.get("cache-control"),
      "private, no-store",
    );
    assert.deepEqual(await readPublicMenu(pool, restaurant), {
      items: [],
      meat: [],
      file: null,
      version: 0,
    });
    assert.equal((await readOwnMenu(auth, pool, member.headers, restaurant)).menu.file.kind, "pdf");
    await pool.query(
      "UPDATE directory_business SET status='published',published_at=now() WHERE id=$1",
      [restaurant],
    );

    file = await put(3, "image", picture);
    assert.deepEqual([file.kind, file.pages.map((row) => row.page)], ["images", [3]]);
    await put(4, "image", picture);
    // Uploads are counted per account, and the full hour answers before anything is decoded.
    const counter = `menu-file:${member.user.id}`;
    await pool.query("UPDATE auth_attempt_limit SET count=$2 WHERE key=$1", [
      counter,
      menuFileRule.max,
    ]);
    await refused(() => put(5, "image", pdf), 429, "TOO_MANY_REQUESTS");
    await pool.query("DELETE FROM auth_attempt_limit WHERE key=$1", [counter]);
    await refused(
      () => deleteOwnMenuFile(auth, pool, other.headers, restaurant, null),
      404,
      "BUSINESS_NOT_FOUND",
    );
    file = await deleteOwnMenuFile(auth, pool, member.headers, restaurant, 3);
    assert.deepEqual(
      file.pages.map((row) => row.page),
      [4],
    );
    assert.equal(await deleteOwnMenuFile(auth, pool, member.headers, restaurant, null), null);

    // D8, D9: the owner's membership beside the limit, and how much of a product the price is for.
    const offer = await readOwnOffer(auth, pool, member.headers, restaurant);
    assert.ok(["basic", "startup", "business"].includes(offer.package));
    assert.deepEqual(
      [offer.products, offer.productLimit, offer.limit],
      [0, offerItemLimits[offer.package], offerItemLimits[offer.package]],
    );
    const product = {
      expectedVersion: 0,
      kind: "product",
      name: "Domaći ajvar",
      description: "Pečena paprika, bez konzervansa, tegla.",
      priceMinor: 900,
      priceUnit: "piece",
      enabled: true,
    };
    let item = await saveOwnOfferItem(auth, pool, member.headers, restaurant, {
      ...product,
      quantity: "720  ml",
    });
    assert.equal(item.quantity, "720 ml");
    assert.equal((await readPublicOffer(pool, restaurant)).products[0].quantity, "720 ml");
    // An older client changes the item without the field: the stored value is kept.
    item = await saveOwnOfferItem(auth, pool, member.headers, restaurant, {
      ...product,
      id: item.id,
      expectedVersion: item.version,
      priceMinor: 950,
    });
    assert.deepEqual([item.quantity, item.priceMinor], ["720 ml", 950]);
    item = await saveOwnOfferItem(auth, pool, member.headers, restaurant, {
      ...product,
      id: item.id,
      expectedVersion: item.version,
      quantity: null,
    });
    assert.equal(item.quantity, null);
    await refused(
      () =>
        saveOwnOfferItem(auth, pool, member.headers, restaurant, {
          ...product,
          kind: "addon",
          quantity: "2 kom",
        }),
      400,
      "INVALID_OFFER_ITEM",
    );
    assert.equal((await readOwnOffer(auth, pool, member.headers, restaurant)).products, 1);
    // An add-on has no quantity and is still written: the check of 0121 refused every add-on,
    // 0122 holds the rule that was meant.
    await pool.query(
      `INSERT INTO business_offer_item(id,business_id,kind,name,description,price_minor,price_unit,applies_to)
       VALUES ($1,$2,'addon','Dostava','Dostava na kućnu adresu u gradu.',300,'piece',ARRAY[$1]::uuid[])`,
      [randomUUID(), restaurant],
    );
    await assert.rejects(
      pool.query(
        "UPDATE business_offer_item SET quantity='2 kom' WHERE business_id=$1 AND kind='addon'",
        [restaurant],
      ),
      { code: "23514" },
    );
    await assert.rejects(
      pool.query(
        "UPDATE business_offer_item SET quantity=' ' WHERE business_id=$1 AND kind='product'",
        [restaurant],
      ),
      { code: "23514" },
    );

    // A removed business keeps its row; its menu file goes with it.
    await put(1, "pdf", pdf);
    await remove(restaurant);
    assert.equal(
      (
        await pool.query("SELECT count(*)::int AS n FROM business_menu_file WHERE business_id=$1", [
          restaurant,
        ])
      ).rows[0].n,
      0,
    );
    await remove(butcher);
  });
}
