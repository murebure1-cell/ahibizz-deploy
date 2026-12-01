import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { categorySlug } from "../../src/components/admin/responses.ts";
import { createAccountExportService } from "../../src/server/account-export.ts";
import { createAuthService, readCurrentAuthUser } from "../../src/server/auth/index.ts";
import { createAuthHttpHandler } from "../../src/server/auth-http.ts";
import { createPreregistrations } from "../../src/server/preregistration/service.ts";

/**
 * Pre-registrations (migration 0068): the import of a prepared file into accounts and drafts,
 * the one e-mail to the people it brought in, the way in through the password recovery, and
 * erasing one of them on request. Every person and business here is made up. Run before the
 * administration is separated, while `owner` still holds the administrator's role.
 */
export async function testPreregistrations(
  t,
  { auth, pool, owner, member, accounts, directory, baseURL },
) {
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

  await t.test("the import makes pending accounts and drafts, and nothing more", async () => {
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
      // No password, and no package: an account without a row holds Basic like everyone.
      passwords: before.passwords,
      packages: before.packages,
    });

    const emir = await person(address("emir"));
    assert.deepEqual(
      { ...emir, id: undefined },
      {
        id: undefined,
        name: "Emir Primjerović",
        email: address("emir"),
        emailVerified: false,
        role: "member",
        approval: "pending",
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
    assert.deepEqual(
      { ...draft, id: undefined },
      {
        id: undefined,
        title: "Stolarija Primjerović QA",
        status: "draft",
        version: 1,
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
    // The logo went through the same normalisation as an uploaded one.
    assert.deepEqual(
      (
        await pool.query(
          "SELECT kind,slot,mime,width,height,version FROM directory_business_image WHERE business_id=$1",
          [draft.id],
        )
      ).rows,
      [{ kind: "logo", slot: 0, mime: "image/webp", width: 512, height: 512, version: 1 }],
    );

    // One account for the person with two businesses; both are drafts.
    const haris = await person(address("haris"));
    assert.deepEqual(
      (await businessesOf(haris.id)).map((row) => [row.title, row.status, row.subcategory_id]),
      [
        ["Autoservis Haris QA", "draft", null],
        ["Vulkanizer Haris QA", "draft", sub[0].id],
      ],
    );
    // The account that was there is used as it is; only the draft is new.
    const selma = await person(address("selma"));
    assert.deepEqual(
      [selma.id, selma.name, selma.emailVerified, selma.approval],
      [existingId, "Selma Od Ranije", true, "approved"],
    );
    assert.deepEqual(
      (await businessesOf(existingId)).map((row) => [row.title, row.status]),
      [["Cvjećara Selma QA", "draft"]],
    );

    assert.deepEqual(
      (
        await pool.query(
          `SELECT u.email,a.account_created,a.notify,a.imported_by,a.notice_sent_at,a.notice_failures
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
      })),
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

  await t.test("nothing of it is published or found by a visitor", async () => {
    for (const title of [
      "Stolarija Primjerović QA",
      "Studio Lejla QA",
      "Vulkanizer Haris QA",
      // A draft of an approved, confirmed account is a draft all the same.
      "Cvjećara Selma QA",
    ]) {
      assert.deepEqual((await directory.listPublic({ q: title })).items, [], title);
      const id = (await pool.query("SELECT id FROM directory_business WHERE title=$1", [title]))
        .rows[0].id;
      await refused(() => directory.readPublic(id), 404, "BUSINESS_NOT_FOUND");
    }
    assert.deepEqual(
      (await directory.listPublic({ q: "QA", city: "Tuzla" })).items.filter((item) =>
        item.title.endsWith(" QA"),
      ),
      [],
    );
    const category = (
      await pool.query("SELECT id FROM directory_category WHERE name='Pretprijave QA'")
    ).rows[0].id;
    assert.deepEqual((await directory.listPublic({ categoryId: category })).items, []);
    // The administration finds the drafts among the businesses.
    const drafts = await directory.listAdmin(owner.headers, { status: "draft", q: "Haris QA" });
    assert.deepEqual(drafts.items.map((item) => item.title).sort(), [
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
  });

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
    assert.deepEqual(await service.notices(admin), { waiting: 4, sent: 0, held: 1 });
    // The number the administrator confirmed must still hold, and the app must be closed.
    await refused(() => service.sendNotices(admin, 3), 409, "RECIPIENTS_CHANGED");
    for (const bad of [0, -1, 1.5, "4", null])
      await refused(() => service.sendNotices(admin, bad), 400, "INVALID_REQUEST");
    closed = false;
    await refused(() => service.sendNotices(admin, 4), 409, "APP_OPEN");
    closed = true;
    assert.equal(sentMail.length, 0);

    failFor = address("amra");
    const first = await service.sendNotices(admin, 4);
    assert.deepEqual(
      { ...first, failed: first.failed.map((item) => item.email) },
      { waiting: 1, sent: 3, held: 1, delivered: 3, failed: [address("amra")], ready: 0 },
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
    assert.deepEqual(sentMail.find((message) => message.to === address("haris")).businesses, [
      "Autoservis Haris QA",
      "Vulkanizer Haris QA",
    ]);
    assert.deepEqual(sentMail.find((message) => message.to === address("emir")).businesses, [
      "Stolarija Primjerović QA",
    ]);
    const marks = async () =>
      (
        await pool.query(
          `SELECT u.email,a.notice_sent_at IS NOT NULL AS sent,a.notice_failures AS failures
             FROM preregistration_account a JOIN auth_user u ON u.id=a.user_id
            WHERE u.email LIKE $1 ORDER BY u.email`,
          [`%@${domain}`],
        )
      ).rows.map((row) => [row.email.split("@")[0], row.sent, row.failures]);
    assert.deepEqual(await marks(), [
      ["amra", false, 1],
      ["emir", true, 0],
      ["haris", true, 0],
      ["lejla", false, 0],
      ["selma", true, 0],
    ]);

    // A second press sends nothing twice. The one that failed rests a moment first.
    failFor = null;
    const rest = await service.sendNotices(admin, 1);
    assert.deepEqual(
      { delivered: rest.delivered, failed: rest.failed, waiting: rest.waiting, ready: rest.ready },
      { delivered: 0, failed: [], waiting: 1, ready: 0 },
    );
    assert.equal(sentMail.length, 3);
    await pool.query(
      `UPDATE preregistration_account SET notice_attempt_at = now() - interval '3 minutes'
        WHERE notice_sent_at IS NULL`,
    );
    const retried = await service.sendNotices(admin, 1);
    assert.deepEqual(
      { delivered: retried.delivered, waiting: retried.waiting, sent: retried.sent },
      { delivered: 1, waiting: 0, sent: 4 },
    );
    assert.equal(sentMail.at(-1).to, address("amra"));
    assert.equal(sentMail.length, 4);
    await refused(() => service.sendNotices(admin, 1), 409, "RECIPIENTS_CHANGED");
    assert.equal(sentMail.length, 4);

    // The held one is released by a later file that allows it, and is then written to once.
    const released = await service.run(admin, encode(records({ lejlaNotify: true })));
    assert.deepEqual(
      released.lines.map((line) => line.result),
      Array(6).fill("already"),
    );
    assert.deepEqual(await service.notices(admin), { waiting: 1, sent: 4, held: 0 });
    const last = await service.sendNotices(admin, 1);
    assert.equal(last.delivered, 1);
    assert.equal(sentMail.at(-1).to, address("lejla"));
    assert.equal(new Set(sentMail.map((message) => message.to)).size, 5);
    assert.equal(new Set(sentMail.map((message) => message.noticeId)).size, 5);
    // A file that would hold back someone already written to changes nothing.
    await service.run(admin, encode(records({ lejlaNotify: false })));
    assert.deepEqual(await service.notices(admin), { waiting: 0, sent: 5, held: 0 });
    await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'preregistration:%'");
  });

  await t.test(
    "the person gets in through the password recovery, which confirms the address",
    async () => {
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
      assert.deepEqual([before.emailVerified, before.approval], [false, "pending"]);
      await setPassword(address("emir"));
      const after = await person(address("emir"));
      // A password now stands where there was none, and the address is confirmed. Approval is
      // still the administration's: the person does not get in by this alone.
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
        [true, "pending", "member"],
      );
      const waiting = await signIn(address("emir"));
      assert.equal(waiting.status, 403);
      // She now stands among the accounts ready for the administration's decision.
      const ready = await accounts.listAccounts(
        owner.headers,
        { approval: "pending", page: 1 },
        true,
      );
      assert.ok(ready.accounts.some((account) => account.id === after.id));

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

      // Once the administration approves, she signs in and finds her draft and what was noted.
      await accounts.decide(owner.headers, after.id, { approval: "approved", expected: "pending" });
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
        [["Stolarija Primjerović QA", "draft"]],
      );
      // Nobody else's export carries the mark.
      const mine = await createAccountExportService(auth, pool).export(member.headers, ["profile"]);
      assert.equal(mine.profile.preregistration, null);
      await pool.query('DELETE FROM auth_session WHERE "userId"=$1', [after.id]);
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
    // An account the administration has approved, whether it was there before the import or
    // the import made it, is erased through its own request like every member's.
    await refused(() => service.erase(admin, address("selma"), true), 409, "ACCOUNT_IN_USE");
    await refused(() => service.erase(admin, address("emir"), true), 409, "ACCOUNT_IN_USE");
    // An account the import never touched is not found here, whatever its state.
    await refused(
      () => service.erase(admin, address("obicna"), true),
      404,
      "PREREGISTRATION_NOT_FOUND",
    );

    // An account that was there before the import and still waits for approval cannot sign in
    // to ask either: it is erased here too, with the draft the import gave it.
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
    assert.deepEqual([draft.title, draft.status], ["Krojačnica Dina QA", "draft"]);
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
    assert.deepEqual(await service.notices(admin), { waiting: 0, sent: 4, held: 0 });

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
    assert.equal(sentMail.length, 5);
    await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'preregistration:%'");
  });
}
