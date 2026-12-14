import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { categorySlug } from "../../src/components/admin/responses.ts";
import { COMMUNITY_RULES_VERSION } from "../../src/lib/community-rules.ts";
import { createAccountExportService } from "../../src/server/account-export.ts";
import { createAccountHttpHandler } from "../../src/server/account-http.ts";
import {
  createAccountService,
  createAuthService,
  readCurrentAuthUser,
} from "../../src/server/auth/index.ts";
import { createAuthHttpHandler } from "../../src/server/auth-http.ts";
import { administrationCheck, administrationWhileClosed } from "../../src/server/closed-api.ts";
import { preregistrationMailCopy } from "../../src/server/mail/preregistration.ts";
import {
  createPreregistrations,
  preregistrationPublishReason,
} from "../../src/server/preregistration/service.ts";

/**
 * Pre-registrations (migrations 0068 and 0078): the import of a prepared file into approved
 * accounts and published businesses that only the administration sees while the app is closed,
 * the one e-mail to the people it brought in, the way in through the password recovery with
 * Basic's free year from the first access, and erasing one of them on request. Every person and business here is made up. Run before the
 * administration is separated, while `owner` still holds the administrator's role.
 */
export async function testPreregistrations(t, { auth, pool, owner, member, directory, baseURL }) {
  const domain = "preregistration-fixture.invalid";
  const address = (name) => `${name}@${domain}`;
  const source = Object.fromEntries(
    ["emir", "lejla", "harisOne", "harisTwo", "selma", "amra"].map((key) => [key, randomUUID()]),
  );
  const png = await sharp({
    create: { width: 40, height: 20, channels: 4, background: { r: 14, g: 122, b: 109, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const logo = {
    contentType: "image/png",
    base64: png.toString("base64"),
    sha256: createHash("sha256").update(png).digest("hex"),
  };
  const entry = (sourceId, name, email, title, change = {}) => ({
    sourceId,
    owner: { name, email },
    business: {
      title,
      description: "Izmišljena djelatnost za provjeru uvoza.",
      contactEmail: email,
      contactPhone: "+387 61 000 000",
      websiteUrl: null,
      addressLine: "Primjer ulica 1",
      city: "Tuzla",
      countryCode: "BA",
      latitude: null,
      longitude: null,
    },
    category: { name: "Pretprijave QA", subcategory: "Stolari QA" },
    logo: null,
    notify: true,
    ...change,
  });
  const records = (change = {}) => [
    entry(source.emir, "Emir Primjerović", address("emir"), "Stolarija Primjerović QA", { logo }),
    entry(source.lejla, "Lejla Primjer", address("lejla"), "Studio Lejla QA", {
      notify: change.lejlaNotify ?? false,
    }),
    entry(source.harisOne, "Haris Primjer", address("haris"), "Autoservis Haris QA", {
      category: { name: "Pretprijave QA", subcategory: null },
    }),
    entry(source.harisTwo, "Haris Primjer", address("haris"), "Vulkanizer Haris QA"),
    entry(source.selma, "Selma Primjer", address("selma"), "Cvjećara Selma QA"),
    entry(source.amra, "Amra Primjer", address("amra"), "Pekara Amra QA", { logo }),
  ];
  const encode = (list) =>
    new TextEncoder().encode(
      JSON.stringify({ format: "ahibizz-preregistration-import", version: 1, records: list }),
    );

  const bound = (actor) => {
    const headers = new Headers(actor.headers);
    headers.set("X-AhiBizz-Account-ID", actor.user.id);
    return headers;
  };
  const admin = bound(owner);
  const sentMail = [];
  let failFor = null;
  let closed = true;
  const service = createPreregistrations(auth, pool, {
    baseURL,
    closed: () => closed,
    send: async (message) => {
      if (message.to === failFor) throw new Error("fixture delivery failure");
      sentMail.push(message);
    },
  });
  const refused = (operation, status, code) =>
    assert.rejects(
      operation,
      (error) => error.status === status && (code === undefined || error.code === code),
    );
  const count = async (table) =>
    (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
  const totals = async () => ({
    users: await count("auth_user"),
    businesses: await count("directory_business"),
    categories: await count("directory_category"),
    images: await count("directory_business_image"),
    accounts: await count("preregistration_account"),
    records: await count("preregistration_record"),
    passwords: await count("auth_account"),
    packages: await count("account_package"),
    freePeriods: await count("account_free_period"),
  });
  const person = async (email) =>
    (
      await pool.query(
        `SELECT id,name,email,"emailVerified",role,approval,account_kind,founder,profile_verified,
                erased_at IS NOT NULL AS erased
           FROM auth_user WHERE lower(email)=$1`,
        [email],
      )
    ).rows[0];
  const businessesOf = async (userId) =>
    (
      await pool.query(
        `SELECT id,title,status,version,is_verified,is_featured,sister_led,package_access,
                published_at,deleted_at,contact_email,city,category_id,subcategory_id
           FROM directory_business WHERE owner_user_id=$1 ORDER BY title`,
        [userId],
      )
    ).rows;

  // An account that is already there, approved and confirmed, with the address of one record.
  const existingId = randomUUID();
  await pool.query(
    `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
     VALUES($1,'Selma Od Ranije',$2,true,'member','approved')`,
    [existingId, address("selma")],
  );

  await t.test("only the administration checks, imports, sends and erases", async () => {
    const file = encode(records());
    const before = await totals();
    for (const [headers, status] of [
      [bound(member), 403],
      [new Headers(), 401],
      // The administrator's own session, on a page drawn for nobody or for somebody else.
      [owner.headers, 401],
      [
        (() => {
          const other = new Headers(owner.headers);
          other.set("X-AhiBizz-Account-ID", member.user.id);
          return other;
        })(),
        401,
      ],
    ]) {
      await refused(() => service.operator(headers), status);
      await refused(() => service.check(headers, file), status);
      await refused(() => service.run(headers, file), status);
      await refused(() => service.notices(headers), status);
      await refused(() => service.sendNotices(headers, 1), status);
      await refused(() => service.erase(headers, address("emir"), true), status);
    }
    assert.deepEqual(await totals(), before);
    assert.deepEqual(await service.operator(admin), { id: owner.user.id });
  });

  await t.test("the dry run and a refused file write nothing", async () => {
    const before = await totals();
    const checked = await service.check(admin, encode(records()));
    assert.equal(checked.status, "ready");
    assert.deepEqual(checked.plan.counts, {
      records: 6,
      accounts: 4,
      businesses: 6,
      categories: 2,
      already: 0,
      upgraded: 0,
      unpublishable: 0,
      notify: 4,
      held: 1,
    });
    assert.deepEqual(
      checked.plan.lines.map((line) => [line.number, line.state, line.notice, line.overPackage]),
      [
        [1, "create", "send", false],
        [2, "create", "hold", false],
        [3, "create", "send", false],
        // The second business of one person: more than Basic allows, and said so.
        [4, "attach", "send", true],
        [5, "attach", "send", false],
        [6, "create", "send", false],
      ],
    );
    assert.deepEqual(checked.plan.lines[0].newCategories, [
      "Pretprijave QA",
      "Pretprijave QA / Stolari QA",
    ]);
    // What each business would still lack, and the e-mail each person would get, before
    // anything is written: one per person the file lets us write to, by the numbers of rows.
    assert.deepEqual(
      checked.plan.lines.map((line) => line.gaps),
      [
        ["mapPoint", "cover", "hours"],
        ["mapPoint", "cover", "logo", "hours"],
        ["mapPoint", "cover", "logo", "hours", "subcategory"],
        ["mapPoint", "cover", "logo", "hours"],
        ["mapPoint", "cover", "logo", "hours"],
        ["mapPoint", "cover", "hours"],
      ],
    );
    assert.deepEqual(
      checked.mails.map((mail) => [mail.numbers, mail.email]),
      [
        [[1], address("emir")],
        [[3, 4], address("haris")],
        [[5], address("selma")],
        [[6], address("amra")],
      ],
    );
    assert.ok(
      checked.mails[0].lines.includes(
        "Šta još treba dopuniti: tačka na mapi, naslovna slika, radno vrijeme.",
      ),
    );
    assert.deepEqual(await totals(), before);

    const wrong = records();
    wrong[2].business.contactPhone = "nazovi";
    wrong[5].owner.email = "Amra@Preregistration-Fixture.invalid";
    for (const call of [service.check, service.run]) {
      const answer = await call(admin, encode(wrong));
      assert.equal(answer.status, "invalid");
      assert.deepEqual(answer.problems, [
        { record: 3, field: "business.contactPhone", code: "INVALID_FIELD" },
        { record: 6, field: "owner.email", code: "INVALID_FIELD" },
      ]);
    }
    // A picture that is no picture is found before anything is written, and stops the run.
    const noise = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), randomBytes(64)]);
    const broken = records();
    broken[0].logo = {
      contentType: "image/png",
      base64: noise.toString("base64"),
      sha256: createHash("sha256").update(noise).digest("hex"),
    };
    const blocked = await service.run(admin, encode(broken));
    assert.equal(blocked.status, "blocked");
    assert.deepEqual(blocked.plan.lines[0].problems, ["LOGO_UNREADABLE"]);
    assert.deepEqual(await totals(), before);

    // Somebody registered with a pre-registered person's address and never confirmed it. The
    // account may be a stranger's, with the stranger's password: it gets no business, and the
    // file is refused until the address is confirmed or the record is left out.
    const strangerId = randomUUID();
    await pool.query(
      `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
       VALUES($1,'Neko Drugi',$2,false,'member','pending')`,
      [strangerId, address("dina")],
    );
    await pool.query(
      `INSERT INTO auth_account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
       VALUES($1,$2,'credential',$2,'fixture-not-a-hash',now(),now())`,
      [randomUUID(), strangerId],
    );
    const withStranger = [
      ...records(),
      entry(randomUUID(), "Dina Primjer", address("dina"), "Krojačnica Dina QA"),
    ];
    const held = await totals();
    for (const call of [service.check, service.run]) {
      const answer = await call(admin, encode(withStranger));
      assert.equal(answer.status, "blocked");
      assert.deepEqual(
        answer.plan.lines.map((line) => line.problems),
        [[], [], [], [], [], [], ["ACCOUNT_UNCONFIRMED"]],
      );
      assert.equal(answer.plan.lines[6].state, "attach");
    }
    assert.deepEqual(await totals(), held);
    assert.deepEqual(await businessesOf(strangerId), []);
    // With the address confirmed the same file is in order.
    await pool.query(`UPDATE auth_user SET "emailVerified"=true WHERE id=$1`, [strangerId]);
    assert.equal((await service.check(admin, encode(withStranger))).status, "ready");
    await pool.query('DELETE FROM auth_account WHERE "userId"=$1', [strangerId]);
    await pool.query("DELETE FROM auth_user WHERE id=$1", [strangerId]);
    assert.deepEqual(await totals(), before);
  });

  await t.test("the import makes approved accounts and published businesses", async () => {
    const before = await totals();
    const run = await service.run(admin, encode(records()));
    assert.equal(run.status, "done");
    assert.deepEqual(
      run.lines.map((line) => [line.number, line.title, line.result]),
      [
        [1, "Stolarija Primjerović QA", "created"],
        [2, "Studio Lejla QA", "created"],
        [3, "Autoservis Haris QA", "created"],
        [4, "Vulkanizer Haris QA", "attached"],
        [5, "Cvjećara Selma QA", "attached"],
        [6, "Pekara Amra QA", "created"],
      ],
    );
    const after = await totals();
    assert.deepEqual(after, {
      users: before.users + 4,
      businesses: before.businesses + 6,
      categories: before.categories + 2,
      images: before.images + 2,
      accounts: before.accounts + 5,
      records: before.records + 6,
      // No password, and no package: an account without a row holds Basic like everyone. The
      // free year starts at the first access, not here.
      passwords: before.passwords,
      packages: before.packages,
      freePeriods: before.freePeriods,
    });

    const emir = await person(address("emir"));
    assert.deepEqual(
      { ...emir, id: undefined },
      {
        id: undefined,
        name: "Emir Primjerović",
        email: address("emir"),
        // Approved on the administration's review of the list; the address stands on its word.
        emailVerified: true,
        role: "member",
        approval: "approved",
        account_kind: "personal",
        founder: false,
        profile_verified: false,
        erased: false,
      },
    );
    for (const table of ["auth_account", "auth_session"])
      assert.equal(
        (await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE "userId"=$1`, [emir.id]))
          .rows[0].n,
        0,
        table,
      );
    const [draft] = await businessesOf(emir.id);
    const root = (
      await pool.query("SELECT id,slug,parent_id FROM directory_category WHERE name=$1", [
        "Pretprijave QA",
      ])
    ).rows;
    const sub = (
      await pool.query("SELECT id,slug,parent_id FROM directory_category WHERE name=$1", [
        "Stolari QA",
      ])
    ).rows;
    // Categories are created once, the way the earlier import of businesses names them.
    assert.deepEqual(root, [
      { id: root[0].id, slug: categorySlug("Pretprijave QA"), parent_id: null },
    ]);
    assert.deepEqual(sub, [
      {
        id: sub[0].id,
        slug: categorySlug("Stolari QA", categorySlug("Pretprijave QA")),
        parent_id: root[0].id,
      },
    ]);
    assert.ok(draft.published_at instanceof Date);
    assert.deepEqual(
      { ...draft, id: undefined, published_at: null },
      {
        id: undefined,
        title: "Stolarija Primjerović QA",
        status: "published",
        version: 2,
        is_verified: false,
        is_featured: false,
        sister_led: false,
        // The kind every business gets on creation; it counts no time.
        package_access: "legacy",
        published_at: null,
        deleted_at: null,
        contact_email: address("emir"),
        city: "Tuzla",
        category_id: root[0].id,
        subcategory_id: sub[0].id,
      },
    );
    // The administration's decision stands in the directory's own audit, by who ran the import.
    assert.deepEqual(
      (
        await pool.query(
          `SELECT actor_user_id,action,previous_status,next_status,previous_version,next_version,reason
             FROM directory_moderation_audit WHERE business_id=$1`,
          [draft.id],
        )
      ).rows,
      [
        {
          actor_user_id: owner.user.id,
          action: "publish",
          previous_status: "draft",
          next_status: "published",
          previous_version: 1,
          next_version: 2,
          reason: preregistrationPublishReason,
        },
      ],
    );
    // The logo went through the same normalisation as an uploaded one.
    assert.deepEqual(
      (
        await pool.query(
          "SELECT kind,slot,mime,width,height,version FROM directory_business_image WHERE business_id=$1",
          [draft.id],
        )
      ).rows,
      [{ kind: "logo", slot: 0, mime: "image/webp", width: 512, height: 512, version: 2 }],
    );

    // One account for the person with two businesses; both are published, none is dropped.
    const haris = await person(address("haris"));
    assert.deepEqual(
      (await businessesOf(haris.id)).map((row) => [row.title, row.status, row.subcategory_id]),
      [
        ["Autoservis Haris QA", "published", null],
        ["Vulkanizer Haris QA", "published", sub[0].id],
      ],
    );
    // The account that was there is used as it is; only the business is new.
    const selma = await person(address("selma"));
    assert.deepEqual(
      [selma.id, selma.name, selma.emailVerified, selma.approval],
      [existingId, "Selma Od Ranije", true, "approved"],
    );
    assert.deepEqual(
      (await businessesOf(existingId)).map((row) => [row.title, row.status]),
      [["Cvjećara Selma QA", "published"]],
    );

    assert.deepEqual(
      (
        await pool.query(
          `SELECT u.email,a.account_created,a.notify,a.imported_by,a.notice_sent_at,a.notice_failures,
                  a.approved_at IS NOT NULL AS approved,a.first_access_at
             FROM preregistration_account a JOIN auth_user u ON u.id=a.user_id
            WHERE u.email LIKE $1 ORDER BY u.email`,
          [`%@${domain}`],
        )
      ).rows,
      ["amra", "emir", "haris", "lejla", "selma"].map((name) => ({
        email: address(name),
        account_created: name !== "selma",
        notify: name !== "lejla",
        imported_by: owner.user.id,
        notice_sent_at: null,
        notice_failures: 0,
        // The account that was approved before is not approved by the import.
        approved: name !== "selma",
        first_access_at: null,
      })),
    );
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM preregistration_record WHERE source_id=ANY($1::uuid[]) AND published",
          [Object.values(source)],
        )
      ).rows[0].n,
      6,
    );
    assert.deepEqual(
      (
        await pool.query(
          `SELECT r.source_id,u.email,b.title,r.business_created FROM preregistration_record r
             JOIN auth_user u ON u.id=r.user_id JOIN directory_business b ON b.id=r.business_id
            WHERE r.source_id=ANY($1::uuid[]) ORDER BY b.title`,
          [Object.values(source)],
        )
      ).rows.map((row) => [row.source_id, row.email, row.title, row.business_created]),
      [
        [source.harisOne, address("haris"), "Autoservis Haris QA", true],
        [source.selma, address("selma"), "Cvjećara Selma QA", true],
        [source.amra, address("amra"), "Pekara Amra QA", true],
        [source.emir, address("emir"), "Stolarija Primjerović QA", true],
        [source.lejla, address("lejla"), "Studio Lejla QA", true],
        [source.harisTwo, address("haris"), "Vulkanizer Haris QA", true],
      ],
    );
    // The import sends nothing by itself.
    assert.equal(sentMail.length, 0);
  });

  await t.test(
    "while the app is closed only the administration reads them; nobody else gets anything",
    async () => {
      const titles = [
        "Stolarija Primjerović QA",
        "Studio Lejla QA",
        "Autoservis Haris QA",
        "Vulkanizer Haris QA",
        "Cvjećara Selma QA",
        "Pekara Amra QA",
      ];
      // The interfaces of the directory as the routes run them: the wrapper of closed-api.ts
      // around the directory's own public reads, with the real check of who asks.
      let reads = 0;
      let appClosed = true;
      const options = {
        closed: () => appClosed,
        administration: administrationCheck(() => ({ auth, pool })),
      };
      const list = administrationWhileClosed(async () => {
        reads++;
        return Response.json(await directory.listPublic({ q: "QA", city: "Tuzla", pageSize: 50 }));
      }, options);
      const one = administrationWhileClosed(async (request) => {
        reads++;
        return Response.json(
          await directory.readPublic(new URL(request.url).pathname.split("/").at(-1)),
        );
      }, options);
      const ask = (handler, headers, path = "/api/directory/businesses") =>
        handler(new Request(new URL(path, baseURL), { headers }));
      const emirBusiness = (
        await pool.query("SELECT id FROM directory_business WHERE title=$1", [titles[0]])
      ).rows[0].id;

      // A guest, and a signed-in, approved member who is not the administration: refused
      // before anything is read, the list and one business alike.
      for (const headers of [new Headers(), member.headers]) {
        for (const response of [
          await ask(list, headers),
          await ask(one, headers, `/api/directory/businesses/${emirBusiness}`),
        ]) {
          assert.equal(response.status, 403);
          const body = await response.text();
          assert.equal(body, JSON.stringify({ code: "APP_CLOSED" }));
          for (const title of titles) assert.ok(!body.includes(title));
          assert.ok(!body.includes(domain));
        }
      }
      assert.equal(reads, 0);

      // The administration sees every one of them wherever a published business is read.
      const seen = await ask(list, owner.headers);
      assert.equal(seen.status, 200);
      assert.deepEqual(
        (await seen.json()).items
          .map((item) => item.title)
          .filter((title) => title.endsWith(" QA"))
          .sort(),
        [...titles].sort(),
      );
      const profile = await ask(one, owner.headers, `/api/directory/businesses/${emirBusiness}`);
      assert.equal(profile.status, 200);
      assert.equal((await profile.json()).title, titles[0]);
      // A business without a point on the map is listed, and simply has no place on the map.
      const listed = (await directory.listPublic({ q: titles[0] })).items[0];
      assert.deepEqual([listed.latitude, listed.longitude], [null, null]);
      assert.equal(listed.media.cover, null);
      assert.ok(listed.media.logo);

      // At the opening they are public with everything else.
      appClosed = false;
      const open = await ask(list, new Headers());
      assert.equal(open.status, 200);
      assert.equal(
        (await open.json()).items.filter((item) => item.title.endsWith(" QA")).length,
        titles.length,
      );
      appClosed = true;
      // The administration finds them among the published businesses.
      const published = await directory.listAdmin(owner.headers, {
        status: "published",
        q: "Haris QA",
      });
      assert.deepEqual(published.items.map((item) => item.title).sort(), [
        "Autoservis Haris QA",
        "Vulkanizer Haris QA",
      ]);
      // A person brought in cannot sign in: there is no password to try.
      const authHttp = createAuthHttpHandler({
        auth,
        baseURL,
        readUser: (id) => readCurrentAuthUser(pool, id),
      });
      const signIn = await authHttp(
        new Request(new URL("/api/auth/sign-in/email", baseURL), {
          method: "POST",
          headers: { origin: baseURL, "content-type": "application/json" },
          body: JSON.stringify({ email: address("emir"), password: "Bilo-koja-lozinka-123!" }),
        }),
      );
      assert.ok([401, 403].includes(signIn.status));
    },
  );

  await t.test("a second run of the same file creates nothing", async () => {
    const before = await totals();
    const checked = await service.check(admin, encode(records()));
    assert.equal(checked.status, "ready");
    assert.deepEqual(
      { ...checked.plan.counts, notify: undefined, held: undefined },
      {
        records: 6,
        accounts: 0,
        businesses: 0,
        categories: 0,
        already: 6,
        upgraded: 0,
        unpublishable: 0,
        notify: undefined,
        held: undefined,
      },
    );
    const run = await service.run(admin, encode(records()));
    assert.equal(run.status, "done");
    assert.deepEqual(
      run.lines.map((line) => line.result),
      Array(6).fill("already"),
    );
    assert.deepEqual(await totals(), before);
    // The same people under new source ids: the accounts and their businesses are recognised
    // by address and by name, so still no second account and no second business.
    const again = records().map((record) => ({ ...record, sourceId: randomUUID() }));
    const second = await service.run(admin, encode(again));
    assert.deepEqual(
      second.lines.map((line) => line.result),
      Array(6).fill("already"),
    );
    assert.deepEqual(await totals(), { ...before, records: before.records + 6 });
    await pool.query("DELETE FROM preregistration_record WHERE source_id=ANY($1::uuid[])", [
      again.map((record) => record.sourceId),
    ]);
    // A record brought in for one address cannot come again for another.
    const moved = records();
    moved[0].owner.email = address("emir-drugi");
    moved[0].business.contactEmail = address("emir-drugi");
    const blocked = await service.run(admin, encode(moved));
    assert.equal(blocked.status, "blocked");
    assert.deepEqual(blocked.plan.lines[0].problems, ["SOURCE_OTHER_ACCOUNT"]);
    assert.deepEqual(await totals(), before);
  });

  await t.test("the e-mail goes once to each person the file allows", async () => {
    assert.deepEqual(await service.notices(admin), { waiting: 4, sent: 0, held: 1, failed: [] });
    // The number the administrator confirmed must still hold, and the app must be closed.
    await refused(() => service.sendNotices(admin, 3), 409, "RECIPIENTS_CHANGED");
    for (const bad of [0, -1, 1.5, "4", null])
      await refused(() => service.sendNotices(admin, bad), 400, "INVALID_REQUEST");
    closed = false;
    await refused(() => service.sendNotices(admin, 4), 409, "APP_OPEN");
    closed = true;
    assert.equal(sentMail.length, 0);

    // Before sending, the administration reads the exact e-mail of each waiting person.
    const previews = await service.mails(admin);
    assert.deepEqual(
      previews.map((mail) => mail.email).sort(),
      ["amra", "emir", "haris", "selma"].map(address),
    );
    const harisPreview = previews.find((mail) => mail.email === address("haris"));
    assert.equal(harisPreview.subject, "Tvoje djelatnosti su dodane na AhiBizz");
    assert.deepEqual(harisPreview.sourceIds.sort(), [source.harisOne, source.harisTwo].sort());
    assert.ok(
      harisPreview.lines.includes(
        "Šta još treba dopuniti za „Autoservis Haris QA“: tačka na mapi, naslovna slika, logo, radno vrijeme, potkategorija.",
      ),
    );
    assert.equal(sentMail.length, 0);

    failFor = address("amra");
    const first = await service.sendNotices(admin, 4);
    assert.deepEqual(
      { ...first, failed: first.failed.map((item) => item.email) },
      { waiting: 0, sent: 3, held: 1, delivered: 3, failed: [address("amra")], ready: 0 },
    );
    assert.deepEqual(first.failed, [{ name: "Amra Primjer", email: address("amra") }]);
    assert.deepEqual(sentMail.map((message) => message.to).sort(), [
      address("emir"),
      address("haris"),
      address("selma"),
    ]);
    for (const message of sentMail) {
      assert.equal(message.kind, "preregistration");
      assert.equal(message.url, `${baseURL}/`);
      assert.match(message.noticeId, /^[0-9a-f-]{36}$/);
    }
    // Each business with its category, its place and what it still lacks, from the database.
    assert.deepEqual(sentMail.find((message) => message.to === address("haris")).businesses, [
      {
        title: "Autoservis Haris QA",
        category: "Pretprijave QA",
        city: "Tuzla",
        gaps: ["mapPoint", "cover", "logo", "hours", "subcategory"],
      },
      {
        title: "Vulkanizer Haris QA",
        category: "Stolari QA",
        city: "Tuzla",
        gaps: ["mapPoint", "cover", "logo", "hours"],
      },
    ]);
    assert.deepEqual(sentMail.find((message) => message.to === address("emir")).businesses, [
      {
        title: "Stolarija Primjerović QA",
        category: "Stolari QA",
        city: "Tuzla",
        gaps: ["mapPoint", "cover", "hours"],
      },
    ]);
    // What was previewed is what was sent.
    assert.deepEqual(
      harisPreview.lines,
      (() => {
        const copy = preregistrationMailCopy(
          sentMail.find((message) => message.to === address("haris")).businesses,
        );
        return [copy.intro, ...copy.paragraphs, copy.note];
      })(),
    );
    const marks = async () =>
      (
        await pool.query(
          `SELECT u.email,a.notice_sent_at IS NOT NULL AS claimed,a.notice_failures AS failures
             FROM preregistration_account a JOIN auth_user u ON u.id=a.user_id
            WHERE u.email LIKE $1 ORDER BY u.email`,
          [`%@${domain}`],
        )
      ).rows.map((row) => [row.email.split("@")[0], row.claimed, row.failures]);
    assert.deepEqual(await marks(), [
      ["amra", true, 1],
      ["emir", true, 0],
      ["haris", true, 0],
      ["lejla", false, 0],
      ["selma", true, 0],
    ]);

    // A failed delivery remains visible after the response is lost or the page reloads.
    failFor = null;
    assert.deepEqual((await service.notices(admin)).failed, first.failed);
    await refused(() => service.sendNotices(admin, 1), 409, "RECIPIENTS_CHANGED");
    assert.equal(sentMail.length, 3);
    // The previous sender wrote its attempt first. An old unconfirmed attempt stays blocked,
    // and a delivery confirmed on a previous retry still counts as a success.
    await pool.query(
      `UPDATE preregistration_account SET notice_attempt_at=now()-interval '3 minutes', notice_sent_at=NULL
        WHERE user_id=(SELECT id FROM auth_user WHERE email=$1)`,
      [address("amra")],
    );
    await pool.query(
      "UPDATE preregistration_account SET notice_failures=1 WHERE user_id=(SELECT id FROM auth_user WHERE email=$1)",
      [address("haris")],
    );
    assert.deepEqual(await service.notices(admin), {
      waiting: 0,
      sent: 3,
      held: 1,
      failed: first.failed,
    });
    assert.deepEqual(await service.mails(admin), []);
    await refused(() => service.sendNotices(admin, 1), 409, "RECIPIENTS_CHANGED");
    assert.equal(sentMail.length, 3);

    // The held one is released by a later file that allows it, and is then written to once.
    const released = await service.run(admin, encode(records({ lejlaNotify: true })));
    assert.deepEqual(
      released.lines.map((line) => line.result),
      Array(6).fill("already"),
    );
    assert.deepEqual(await service.notices(admin), {
      waiting: 1,
      sent: 3,
      held: 0,
      failed: first.failed,
    });
    let concurrentResult;
    const interrupted = createPreregistrations(auth, pool, {
      baseURL,
      closed: () => closed,
      send: async (message) => {
        sentMail.push(message);
        // Another administrator request arrives after transport accepted the message and before
        // this sender gets a chance to confirm it. Its result is asserted outside the sender.
        concurrentResult = await service.sendNotices(admin, 1).catch((error) => error.code);
      },
    });
    await pool.query(`CREATE FUNCTION fixture_break_notice_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'fixture interrupted after delivery'; END; $$`);
    await pool.query(`CREATE TRIGGER fixture_break_notice_confirmation BEFORE UPDATE OF notice_attempt_at
      ON preregistration_account FOR EACH ROW EXECUTE FUNCTION fixture_break_notice_confirmation()`);
    let last;
    try {
      last = await interrupted.sendNotices(admin, 1);
    } finally {
      await pool.query("DROP TRIGGER fixture_break_notice_confirmation ON preregistration_account");
      await pool.query("DROP FUNCTION fixture_break_notice_confirmation()");
    }
    assert.equal(concurrentResult, "RECIPIENTS_CHANGED");
    assert.equal(last.delivered, 0);
    assert.deepEqual(last.failed.map((p) => p.email).sort(), [address("amra"), address("lejla")]);
    assert.equal(sentMail.at(-1).to, address("lejla"));
    assert.deepEqual((await service.notices(admin)).failed, last.failed);
    await refused(() => service.sendNotices(admin, 1), 409, "RECIPIENTS_CHANGED");
    assert.equal(sentMail.length, 4);
    assert.equal(new Set(sentMail.map((message) => message.to)).size, 4);
    assert.equal(new Set(sentMail.map((message) => message.noticeId)).size, 4);
    // A file that would hold back someone already written to changes nothing.
    await service.run(admin, encode(records({ lejlaNotify: false })));
    assert.deepEqual(await service.notices(admin), {
      waiting: 0,
      sent: 3,
      held: 0,
      failed: last.failed,
    });
    assert.deepEqual((await service.check(admin, encode(records()))).mails, []);
    await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'preregistration:%'");
  });

  await t.test(
    "the person gets in by setting a password, and Basic's free year starts at her first access",
    async () => {
      const setting = process.env.AHIBIZZ_OPENING_AT;
      t.after(() => {
        if (setting === undefined) delete process.env.AHIBIZZ_OPENING_AT;
        else process.env.AHIBIZZ_OPENING_AT = setting;
      });
      // The app is closed, as it is today.
      process.env.AHIBIZZ_OPENING_AT = "closed";
      const access = async (email) =>
        (
          await pool.query(
            `SELECT a.first_access_at AS first, f.package, f.started_at AS started,
                    f.free_until AS until, f.source,
                    f.free_until = f.started_at + interval '12 months' AS year
               FROM preregistration_account a JOIN auth_user u ON u.id=a.user_id
               LEFT JOIN account_free_period f ON f.user_id=a.user_id
              WHERE lower(u.email)=$1`,
            [email],
          )
        ).rows[0];
      const mail = [];
      // The recovery as the app runs it: the sign-in library with its own e-mail, caught here.
      const recovery = createAuthService({
        pool,
        baseURL,
        production: true,
        secret: `preregistration-fixture-${randomBytes(32).toString("hex")}`,
        sendEmail: async (message) => {
          mail.push(message);
        },
      });
      const http = createAuthHttpHandler({
        auth: recovery,
        baseURL,
        readUser: (id) => readCurrentAuthUser(pool, id),
      });
      const request = (method, route, body) => {
        const headers = new Headers({ origin: baseURL, "user-agent": "Preregistration fixture" });
        if (body !== undefined) headers.set("content-type", "application/json");
        return http(
          new Request(new URL(route, baseURL), {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
          }),
        );
      };
      const password = "Pretprijava-fixture-lozinka-512!";
      const setPassword = async (email) => {
        mail.length = 0;
        const asked = await request("POST", "/api/auth/request-password-reset", {
          email,
          redirectTo: "/nova-lozinka",
        });
        assert.equal(asked.status, 200);
        assert.equal(mail.length, 1);
        assert.deepEqual([mail[0].kind, mail[0].to], ["password-reset", email]);
        const link = new URL(mail[0].url);
        assert.equal(link.origin, baseURL);
        const token = /^\/api\/auth\/reset-password\/([A-Za-z0-9_-]+)$/.exec(link.pathname)?.[1];
        assert.ok(token);
        const opened = await request("GET", `${link.pathname}${link.search}`);
        assert.ok([200, 302].includes(opened.status));
        const set = await request("POST", "/api/auth/reset-password", {
          newPassword: password,
          token,
        });
        assert.equal(set.status, 200);
      };
      const signIn = (email) => request("POST", "/api/auth/sign-in/email", { email, password });

      const before = await person(address("emir"));
      assert.deepEqual([before.emailVerified, before.approval], [true, "approved"]);
      await setPassword(address("emir"));
      const after = await person(address("emir"));
      // A password now stands where there was none; the account was approved at the import.
      assert.equal(
        (
          await pool.query(
            `SELECT count(*)::int AS n FROM auth_account
              WHERE "userId"=$1 AND "providerId"='credential' AND password IS NOT NULL`,
            [after.id],
          )
        ).rows[0].n,
        1,
      );
      assert.deepEqual(
        [after.emailVerified, after.approval, after.role],
        [true, "approved", "member"],
      );
      // The password was set while the app is closed: nothing starts, with or without a
      // sign-in. (The pages still hold her at "Uskoro otvaramo"; see tests/opening.test.ts.)
      const closedSignIn = await signIn(address("emir"));
      assert.equal(closedSignIn.status, 200);
      const cookie = closedSignIn.headers
        .getSetCookie()
        .map((line) => line.split(";", 1)[0])
        .join("; ");
      const accountHttp = createAccountHttpHandler({
        service: createAccountService({ auth: recovery, pool }),
        baseURL,
      });
      const overview = () =>
        accountHttp(
          new Request(new URL("/api/account/overview", baseURL), { headers: { cookie } }),
        );
      assert.equal((await overview()).status, 200);
      assert.deepEqual(await access(address("emir")), {
        first: null,
        package: null,
        started: null,
        until: null,
        source: null,
        year: null,
      });
      assert.equal(await count("account_free_period"), 0);
      // The header opens the overview with the same session from before the opening.
      process.env.AHIBIZZ_OPENING_AT = "off";
      const beforeOverview = Date.now();
      assert.equal((await overview()).status, 200);
      const started = await access(address("emir"));
      assert.ok(started.first.getTime() >= beforeOverview - 5000);
      assert.equal(started.started.getTime(), started.first.getTime());
      assert.deepEqual(
        [started.package, started.source, started.year],
        ["basic", "preregistration", true],
      );
      assert.equal((await overview()).status, 200);
      assert.deepEqual(await access(address("emir")), started);
      await refused(() => service.erase(admin, address("emir"), true), 409, "ACCOUNT_IN_USE");
      // Once: a later sign-in or a later password moves neither the day nor the term.
      assert.equal((await signIn(address("emir"))).status, 200);
      await setPassword(address("emir"));
      assert.deepEqual(await access(address("emir")), started);
      // No package row is written (an account without one holds Basic), and nothing is charged.
      assert.equal(
        (
          await pool.query("SELECT count(*)::int AS n FROM account_package WHERE user_id=$1", [
            after.id,
          ])
        ).rows[0].n,
        0,
      );
      // A person who sets her first password with the app open starts that very moment.
      await pool.query("DELETE FROM auth_rate_limit");
      await pool.query("DELETE FROM auth_attempt_limit WHERE key NOT LIKE 'preregistration:%'");
      assert.equal((await access(address("haris"))).first, null);
      await setPassword(address("haris"));
      const haris = await access(address("haris"));
      assert.ok(haris.first instanceof Date);
      assert.deepEqual([haris.package, haris.year], ["basic", true]);
      // An account the import never touched gets no term, whatever it does.
      assert.equal(await count("account_free_period"), 2);
      process.env.AHIBIZZ_OPENING_AT = "closed";

      // Any other unconfirmed account keeps its own confirmation: a reset confirms nothing.
      const plain = randomUUID();
      await pool.query(
        `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
         VALUES($1,'Obična Prijava',$2,false,'member','pending')`,
        [plain, address("obicna")],
      );
      await setPassword(address("obicna"));
      assert.equal((await person(address("obicna"))).emailVerified, false);
      // And so does an account the import only attached a business to, were it unconfirmed.
      await pool.query(`UPDATE auth_user SET "emailVerified"=false WHERE id=$1`, [existingId]);
      await setPassword(address("selma"));
      assert.equal((await person(address("selma"))).emailVerified, false);
      await pool.query(`UPDATE auth_user SET "emailVerified"=true WHERE id=$1`, [existingId]);

      // Registering again with a pre-registered address is the natural thing to try. The answer
      // is the same as for any address, and the person the import brought in, who has no
      // password yet, gets the recovery link; nothing of the account changes.
      const again = async (email) => {
        mail.length = 0;
        // Each try stands alone: the bounds on registering from one place are not what is tested.
        await pool.query("DELETE FROM auth_rate_limit");
        await pool.query("DELETE FROM auth_attempt_limit WHERE key NOT LIKE 'preregistration:%'");
        const users = await count("auth_user");
        const answer = await request("POST", "/api/auth/sign-up/email", {
          name: "Neko Ko Se Registruje",
          email,
          password,
          rulesVersion: COMMUNITY_RULES_VERSION,
        });
        assert.equal(answer.status, 200);
        assert.equal(await count("auth_user"), users);
        return mail.map((message) => [message.kind, message.to]);
      };
      const lejlaBefore = await person(address("lejla"));
      assert.deepEqual(await again(address("lejla")), [["password-reset", address("lejla")]]);
      assert.equal(new URL(mail[0].url).origin, baseURL);
      assert.deepEqual(await person(address("lejla")), lejlaBefore);
      assert.equal(
        (
          await pool.query('SELECT count(*)::int AS n FROM auth_account WHERE "userId"=$1', [
            lejlaBefore.id,
          ])
        ).rows[0].n,
        0,
      );
      // Not for an imported account that has set its password, an account that was there
      // before the import, or one the import never touched: those keep the silence.
      assert.deepEqual(await again(address("emir")), []);
      assert.deepEqual(await again(address("selma")), []);
      assert.deepEqual(await again(address("obicna")), []);

      // She signs in and finds her business and what was noted.
      await pool.query("DELETE FROM auth_rate_limit");
      await pool.query("DELETE FROM auth_attempt_limit WHERE key NOT LIKE 'preregistration:%'");
      const signed = await signIn(address("emir"));
      assert.equal(signed.status, 200);
      const headers = new Headers({
        origin: baseURL,
        cookie: signed.headers
          .getSetCookie()
          .map((line) => line.split(";", 1)[0])
          .join("; "),
      });
      const exported = await createAccountExportService(recovery, pool).export(headers, [
        "profile",
        "businesses",
      ]);
      assert.equal(exported.profile.name, "Emir Primjerović");
      // The member number (0073) is her own data and goes into the export.
      const [{ member_number: number }] = (
        await pool.query("SELECT member_number FROM auth_user WHERE id=$1", [after.id])
      ).rows;
      assert.ok(Number(number) > 0);
      assert.equal(Number(exported.profile.memberNumber), Number(number));
      assert.deepEqual(
        {
          ...exported.profile.preregistration,
          importedAt: typeof exported.profile.preregistration.importedAt,
          noticeSentAt: typeof exported.profile.preregistration.noticeSentAt,
          records: exported.profile.preregistration.records.map((record) => ({
            ...record,
            importedAt: typeof record.importedAt,
          })),
        },
        {
          importedAt: "object",
          accountMadeByImport: true,
          noticeAllowed: true,
          noticeSentAt: "object",
          records: [
            { sourceId: source.emir, importedAt: "string", business: "Stolarija Primjerović QA" },
          ],
        },
      );
      assert.deepEqual(
        exported.businesses.map((item) => [item.title, item.status]),
        [["Stolarija Primjerović QA", "published"]],
      );
      // Nobody else's export carries the mark.
      const mine = await createAccountExportService(auth, pool).export(member.headers, ["profile"]);
      assert.equal(mine.profile.preregistration, null);
      await pool.query('DELETE FROM auth_session WHERE "userId"=$1', [after.id]);

      // A different member returns without a session. Her first new sign-in also starts the term.
      await setPassword(address("lejla"));
      assert.equal((await access(address("lejla"))).first, null);
      process.env.AHIBIZZ_OPENING_AT = "off";
      assert.equal((await signIn(address("lejla"))).status, 200);
      const onSignIn = await access(address("lejla"));
      assert.ok(onSignIn.first instanceof Date);
      assert.equal(onSignIn.started.getTime(), onSignIn.first.getTime());
      assert.deepEqual([onSignIn.package, onSignIn.year], ["basic", true]);
      process.env.AHIBIZZ_OPENING_AT = "closed";
    },
  );

  await t.test("a person who asks is erased with everything the import made for her", async () => {
    for (const [email, confirmed] of [
      [address("amra"), false],
      [address("amra"), "true"],
      ["nije adresa", true],
      [null, true],
    ])
      await refused(() => service.erase(admin, email, confirmed), 400, "INVALID_REQUEST");
    await refused(
      () => service.erase(admin, address("nepoznata"), true),
      404,
      "PREREGISTRATION_NOT_FOUND",
    );
    // An account that was approved before the import, or one the import made whose person has
    // since been in, is erased through its own request like every member's.
    await refused(() => service.erase(admin, address("selma"), true), 409, "ACCOUNT_IN_USE");
    await refused(() => service.erase(admin, address("emir"), true), 409, "ACCOUNT_IN_USE");
    // An account the import never touched is not found here, whatever its state.
    await refused(
      () => service.erase(admin, address("obicna"), true),
      404,
      "PREREGISTRATION_NOT_FOUND",
    );

    // An account that was there before the import and still waited for approval is approved
    // by it and, like the ones it made, has never been in: it is erased here too, with the
    // business the import gave it.
    const waitingId = randomUUID();
    await pool.query(
      `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
       VALUES($1,'Dina Od Ranije',$2,true,'member','pending')`,
      [waitingId, address("dina")],
    );
    const attached = await service.run(
      admin,
      encode([
        entry(randomUUID(), "Dina Primjer", address("dina"), "Krojačnica Dina QA", {
          notify: false,
        }),
      ]),
    );
    assert.deepEqual(
      attached.lines.map((line) => line.result),
      ["attached"],
    );
    const [draft] = await businessesOf(waitingId);
    assert.deepEqual([draft.title, draft.status], ["Krojačnica Dina QA", "published"]);
    assert.equal((await person(address("dina"))).approval, "approved");
    await service.erase(admin, address("dina"), true);
    assert.equal(await person(address("dina")), undefined);
    assert.deepEqual(
      (
        await pool.query(
          `SELECT u.name, u.erased_at IS NOT NULL AS erased, b.title, b.contact_email,
                  b.deleted_at IS NOT NULL AS removed
             FROM auth_user u JOIN directory_business b ON b.owner_user_id=u.id WHERE u.id=$1`,
          [waitingId],
        )
      ).rows,
      [
        {
          name: "Obrisan nalog",
          erased: true,
          title: "Uklonjena djelatnost",
          contact_email: null,
          removed: true,
        },
      ],
    );

    const amra = await person(address("amra"));
    const [business] = await businessesOf(amra.id);
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM directory_business_image WHERE business_id=$1",
          [business.id],
        )
      ).rows[0].n,
      1,
    );
    await service.erase(admin, ` ${address("amra").toUpperCase()} `, true);
    assert.equal(await person(address("amra")), undefined);
    const gone = (
      await pool.query(
        `SELECT name,email,"emailVerified",approval,erased_at IS NOT NULL AS erased
           FROM auth_user WHERE id=$1`,
        [amra.id],
      )
    ).rows[0];
    assert.deepEqual(
      { ...gone, email: /^erased-[a-f0-9-]{36}@ahibizz\.invalid$/.test(gone.email) },
      {
        name: "Obrisan nalog",
        email: true,
        emailVerified: false,
        approval: "suspended",
        erased: true,
      },
    );
    assert.deepEqual(
      (
        await pool.query(
          `SELECT title,description,contact_email,contact_phone,address_line,city,status,
                  deleted_at IS NOT NULL AS removed, deleted_by
             FROM directory_business WHERE id=$1`,
          [business.id],
        )
      ).rows,
      [
        {
          title: "Uklonjena djelatnost",
          description: null,
          contact_email: null,
          contact_phone: null,
          address_line: null,
          city: null,
          status: "archived",
          removed: true,
          deleted_by: owner.user.id,
        },
      ],
    );
    for (const [table, column, value] of [
      ["directory_business_image", "business_id", business.id],
      ["auth_account", '"userId"', amra.id],
      ["auth_session", '"userId"', amra.id],
      ["account_package", "user_id", amra.id],
    ])
      assert.equal(
        (await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column}=$1`, [value]))
          .rows[0].n,
        0,
        table,
      );
    assert.deepEqual(
      (
        await pool.query(
          "SELECT account_id,processed_by FROM account_erasure_receipt WHERE account_id=$1",
          [amra.id],
        )
      ).rows,
      [{ account_id: amra.id, processed_by: owner.user.id }],
    );
    // Nothing of her name, address or business is left anywhere in the two tables' reach.
    for (const text of ["Amra Primjer", address("amra"), "Pekara Amra QA"])
      assert.equal(
        (
          await pool.query(
            `SELECT (SELECT count(*) FROM auth_user WHERE name=$1 OR lower(email)=lower($1))
                  + (SELECT count(*) FROM directory_business WHERE title=$1 OR contact_email=$1)
                    AS n`,
            [text],
          )
        ).rows[0].n,
        "0",
        text,
      );
    // A repeated press finds nobody, and the others are untouched.
    await refused(
      () => service.erase(admin, address("amra"), true),
      404,
      "PREREGISTRATION_NOT_FOUND",
    );
    assert.equal((await person(address("lejla"))).name, "Lejla Primjer");
    assert.deepEqual(await service.notices(admin), {
      waiting: 0,
      sent: 3,
      held: 0,
      failed: [{ name: "Lejla Primjer", email: address("lejla") }],
    });

    // The same file again does not bring her back: her record is remembered without her.
    const before = await totals();
    const checked = await service.check(admin, encode(records({ lejlaNotify: true })));
    assert.deepEqual(
      checked.plan.lines.map((line) => line.state),
      ["already", "already", "already", "already", "already", "erased"],
    );
    const run = await service.run(admin, encode(records({ lejlaNotify: true })));
    assert.equal(run.lines[5].result, "erased");
    assert.deepEqual(await totals(), before);
    assert.equal(await person(address("amra")), undefined);
    assert.equal(sentMail.length, 4);
    await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'preregistration:%'");
  });

  await t.test(
    "the file preview includes exactly the businesses and package in the delivered mail",
    async () => {
      const email = address("pregled");
      const line = (title, subcategory, notify = true) =>
        entry(randomUUID(), "Pregled QA", email, title, {
          category: { name: "Pregled ponude QA", subcategory },
          notify,
        });
      const earlier = line("Ranija djelatnost QA", null, false);
      assert.equal((await service.run(admin, encode([earlier]))).status, "done");
      const account = await person(email);
      const [old] = await businessesOf(account.id);
      await pool.query(
        "INSERT INTO account_package(user_id,package,version) VALUES($1,'startup',1)",
        [account.id],
      );
      const existing = [
        ["Postojeća ponuda QA", "draft"],
        ["Arhivirana ponuda QA", "archived"],
        ["Druga ponuda QA", "draft"],
      ];
      for (const [title, status] of existing)
        await pool.query(
          `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,archived_at)
         VALUES($1,$2,$3,$4,'Mostar',$5,CASE WHEN $5='archived' THEN now() END)`,
          [randomUUID(), account.id, title, old.category_id, status],
        );
      // The last record gives both the previously imported business and the new one a subcategory to choose.
      const file = encode([
        line("POSTOJEĆA PONUDA QA", null),
        line("Arhivirana ponuda QA", null),
        line("Nova bez potkategorije QA", null),
        line("Nova s potkategorijom QA", "Popravke QA"),
      ]);
      const before = await service.check(admin, file);
      assert.equal(before.status, "ready");
      const [preview] = before.mails;
      assert.ok(preview);
      assert.equal((await service.run(admin, file)).status, "done");
      const after = (await service.mails(admin)).find((mail) => mail.email === email);
      assert.equal(after.subject, preview.subject);
      assert.deepEqual(after.lines, preview.lines);
      assert.equal((await service.sendNotices(admin, 1)).delivered, 1);
      const message = sentMail.find((mail) => mail.to === email);
      assert.equal(message.accountPackage, "startup");
      assert.deepEqual(
        message.businesses.map((item) => item.title),
        [
          "Ranija djelatnost QA",
          "Postojeća ponuda QA",
          "Nova bez potkategorije QA",
          "Nova s potkategorijom QA",
        ],
      );
      assert.equal(message.businesses[1].city, "Mostar");
      assert.deepEqual(
        message.businesses.map((item) => item.gaps.includes("subcategory")),
        [true, true, true, false],
      );
      const sentCopy = preregistrationMailCopy(message.businesses, message.accountPackage);
      assert.equal(preview.subject, sentCopy.subject);
      assert.deepEqual(preview.lines, [sentCopy.intro, ...sentCopy.paragraphs, sentCopy.note]);
      await service.erase(admin, email, true);
    },
  );

  await t.test(
    "a record brought in before 0078 is approved and published by a later run, once",
    async () => {
      await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'preregistration:%'");
      // The rows exactly as the import of migration 0068 left them: an account that waits with
      // an unconfirmed address and no password, a draft at version 1 with no audit row, and a
      // record that is not published. `sent` is the e-mail that import's sending step delivered.
      const storedCategory = randomUUID();
      await pool.query(
        `INSERT INTO directory_category (id,name,slug,parent_id,vehicle_rental,accommodation)
         VALUES ($1,'Ranije uvezeno QA','ranije-uvezeno-qa',NULL,false,false)`,
        [storedCategory],
      );
      const old = {};
      const earlierImport = async (key, name, titles, { sent = true, archived = false } = {}) => {
        const userId = randomUUID();
        await pool.query(
          `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval)
           VALUES($1,$2,$3,false,'member','pending')`,
          [userId, name, address(key)],
        );
        await pool.query(
          `INSERT INTO preregistration_account
             (user_id, imported_by, account_created, notify, notice_id, notice_sent_at, notice_attempt_at)
           VALUES ($1,$2,true,true,$3,CASE WHEN $4::boolean THEN now() END,
                   CASE WHEN $4::boolean THEN now() END)`,
          [userId, owner.user.id, randomUUID(), sent],
        );
        const list = [];
        for (const title of titles) {
          const sourceId = randomUUID();
          const businessId = randomUUID();
          await pool.query(
            `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,archived_at)
             VALUES($1,$2,$3,$4,'Zenica',$5,CASE WHEN $5='archived' THEN now() END)`,
            [businessId, userId, title, storedCategory, archived ? "archived" : "draft"],
          );
          await pool.query(
            `INSERT INTO preregistration_record (source_id, user_id, business_id, business_created)
             VALUES ($1,$2,$3,true)`,
            [sourceId, userId, businessId],
          );
          list.push({ sourceId, businessId, title });
        }
        old[key] = { userId, name, email: address(key), list };
      };
      await earlierImport("stara-jedna", "Stara Jedna", ["Ranija radnja jedan QA"]);
      await earlierImport("stara-dvije", "Stara Dvije", [
        "Ranija radnja dva QA",
        "Ranija radnja tri QA",
      ]);
      await earlierImport("stara-arhiva", "Stara Arhiva", ["Ranija arhivirana QA"], {
        archived: true,
      });
      await earlierImport("stara-obrisana", "Stara Obrisana", ["Ranija obrisana QA"]);
      await earlierImport("stara-ceka", "Stara Čeka", ["Ranija radnja pet QA"], { sent: false });
      await service.erase(admin, old["stara-obrisana"].email, true);

      // The file names another category than the one the business stands in: the business keeps
      // its own, and the category of the file is not created for a record that is already in.
      const file = encode(
        Object.values(old).flatMap((account) =>
          account.list.map((item) =>
            entry(item.sourceId, account.name, account.email, item.title, {
              category: { name: "Druga kategorija dopune QA", subcategory: null },
            }),
          ),
        ),
      );
      const ids = Object.values(old).map((account) => account.userId);
      const noticeRows = async () =>
        (
          await pool.query(
            `SELECT user_id, notify, notice_id, notice_sent_at, notice_attempt_at, notice_failures,
                    approved_at IS NOT NULL AS approved, first_access_at
               FROM preregistration_account WHERE user_id=ANY($1::text[]) ORDER BY user_id`,
            [ids],
          )
        ).rows;
      const accountOf = async (key) =>
        (
          await pool.query(
            `SELECT u.approval, u."emailVerified", a.approved_at IS NOT NULL AS "approvedByImport"
               FROM auth_user u JOIN preregistration_account a ON a.user_id=u.id WHERE u.id=$1`,
            [old[key].userId],
          )
        ).rows[0];
      const recordsOf = async (key) =>
        (
          await pool.query(
            `SELECT b.title, b.status, b.version, b.category_id, b.published_at IS NOT NULL AS dated,
                    r.published,
                    (SELECT count(*)::int FROM directory_moderation_audit m
                      WHERE m.business_id=b.id) AS audits
               FROM preregistration_record r JOIN directory_business b ON b.id=r.business_id
              WHERE r.user_id=$1 ORDER BY b.title`,
            [old[key].userId],
          )
        ).rows;
      const asImported = (title) => ({
        title,
        status: "draft",
        version: 1,
        category_id: storedCategory,
        dated: false,
        published: false,
        audits: 0,
      });
      const asPublished = (title) => ({
        title,
        status: "published",
        version: 2,
        category_id: storedCategory,
        dated: true,
        published: true,
        audits: 1,
      });
      assert.deepEqual(await recordsOf("stara-dvije"), [
        asImported("Ranija radnja dva QA"),
        asImported("Ranija radnja tri QA"),
      ]);

      const before = await totals();
      const noticesBefore = await service.notices(admin);
      const rowsBefore = await noticeRows();
      const mailBefore = sentMail.length;

      const checked = await service.check(admin, file);
      assert.equal(checked.status, "ready");
      assert.deepEqual(
        checked.plan.lines.map((line) => [line.title, line.state, line.notice]),
        [
          ["Ranija radnja jedan QA", "upgraded", "sent"],
          ["Ranija radnja dva QA", "upgraded", "sent"],
          ["Ranija radnja tri QA", "upgraded", "sent"],
          ["Ranija arhivirana QA", "unpublishable", "sent"],
          ["Ranija obrisana QA", "erased", "none"],
          ["Ranija radnja pet QA", "upgraded", "send"],
        ],
      );
      assert.deepEqual(
        { ...checked.plan.counts, notify: undefined, held: undefined },
        {
          records: 6,
          accounts: 0,
          businesses: 0,
          categories: 0,
          already: 1,
          upgraded: 4,
          unpublishable: 1,
          notify: undefined,
          held: undefined,
        },
      );
      // The dry run wrote nothing.
      assert.deepEqual(await totals(), before);
      assert.deepEqual(await recordsOf("stara-jedna"), [asImported("Ranija radnja jedan QA")]);

      const run = await service.run(admin, file);
      assert.equal(run.status, "done");
      assert.deepEqual(
        run.lines.map((line) => [line.title, line.result]),
        [
          ["Ranija radnja jedan QA", "upgraded"],
          ["Ranija radnja dva QA", "upgraded"],
          ["Ranija radnja tri QA", "upgraded"],
          // Left as it is and said so; the records after it are still brought up to date.
          ["Ranija arhivirana QA", "unpublishable"],
          ["Ranija obrisana QA", "erased"],
          ["Ranija radnja pet QA", "upgraded"],
        ],
      );
      // No second account, business, category, picture or record, no password, no package and
      // no free year: that still starts at the first access.
      assert.deepEqual(await totals(), before);
      for (const key of ["stara-jedna", "stara-dvije", "stara-ceka"]) {
        assert.deepEqual(
          await accountOf(key),
          { approval: "approved", emailVerified: true, approvedByImport: true },
          key,
        );
        assert.equal(
          (
            await pool.query(`SELECT count(*)::int AS n FROM auth_account WHERE "userId"=$1`, [
              old[key].userId,
            ])
          ).rows[0].n,
          0,
          key,
        );
      }
      assert.deepEqual(await recordsOf("stara-jedna"), [asPublished("Ranija radnja jedan QA")]);
      assert.deepEqual(await recordsOf("stara-dvije"), [
        asPublished("Ranija radnja dva QA"),
        asPublished("Ranija radnja tri QA"),
      ]);
      assert.deepEqual(await recordsOf("stara-ceka"), [asPublished("Ranija radnja pet QA")]);
      // The decision stands in the directory's audit exactly as for a fresh record.
      assert.deepEqual(
        (
          await pool.query(
            `SELECT actor_user_id,action,previous_status,next_status,previous_version,next_version,reason
               FROM directory_moderation_audit WHERE business_id=$1`,
            [old["stara-jedna"].list[0].businessId],
          )
        ).rows,
        [
          {
            actor_user_id: owner.user.id,
            action: "publish",
            previous_status: "draft",
            next_status: "published",
            previous_version: 1,
            next_version: 2,
            reason: preregistrationPublishReason,
          },
        ],
      );
      // The archived draft and its account are untouched.
      assert.deepEqual(await accountOf("stara-arhiva"), {
        approval: "pending",
        emailVerified: false,
        approvedByImport: false,
      });
      assert.deepEqual(await recordsOf("stara-arhiva"), [
        { ...asImported("Ranija arhivirana QA"), status: "archived" },
      ]);
      // The erased one stays erased.
      assert.equal(await person(old["stara-obrisana"].email), undefined);
      assert.equal(
        (
          await pool.query("SELECT erased_at IS NOT NULL AS erased FROM auth_user WHERE id=$1", [
            old["stara-obrisana"].userId,
          ])
        ).rows[0].erased,
        true,
      );
      // No e-mail went out and nobody became a recipient again: the notice state of every
      // account is what it was, apart from the mark that the import approved it.
      assert.equal(sentMail.length, mailBefore);
      assert.deepEqual(await service.notices(admin), noticesBefore);
      const approved = new Set(
        ["stara-jedna", "stara-dvije", "stara-ceka"].map((key) => old[key].userId),
      );
      assert.deepEqual(
        await noticeRows(),
        rowsBefore.map((row) => ({ ...row, approved: approved.has(row.user_id) })),
      );

      // A second run finds nothing more to do.
      const settled = await noticeRows();
      const again = await service.check(admin, file);
      assert.deepEqual(
        again.plan.lines.map((line) => line.state),
        ["already", "already", "already", "unpublishable", "erased", "already"],
      );
      assert.equal(again.plan.counts.upgraded, 0);
      const second = await service.run(admin, file);
      assert.equal(second.status, "done");
      assert.deepEqual(
        second.lines.map((line) => line.result),
        ["already", "already", "already", "unpublishable", "erased", "already"],
      );
      assert.deepEqual(await totals(), before);
      assert.deepEqual(await noticeRows(), settled);
      assert.deepEqual(await recordsOf("stara-jedna"), [asPublished("Ranija radnja jedan QA")]);
      assert.equal(sentMail.length, mailBefore);

      for (const key of ["stara-jedna", "stara-dvije", "stara-arhiva", "stara-ceka"])
        await service.erase(admin, old[key].email, true);
    },
  );
}
