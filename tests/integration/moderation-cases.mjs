import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { createAccountService } from "../../src/server/auth/accounts.ts";
import { createBookingService } from "../../src/server/booking/service.ts";
import { createBusinessMediaService } from "../../src/server/business-media/service.ts";
import { readPublicMenu } from "../../src/server/business-menu.ts";
import { createPublicDirectoryService } from "../../src/server/directory/index.ts";
import { createFavoritesService } from "../../src/server/favorites/service.ts";
import { createInspectionService } from "../../src/server/moderation/inspection.ts";
import { deliverNextModerationMail } from "../../src/server/moderation/mail.ts";
import { createOwnWarnings } from "../../src/server/moderation/own.ts";
import { createBusinessReports } from "../../src/server/moderation/reports.ts";
import { createModerationService } from "../../src/server/moderation/service.ts";
import { createPublicPersonBusinessesService } from "../../src/server/public-person-businesses.ts";
import { listPublicReels, readPublicReel, readReelFeed } from "../../src/server/reels/service.ts";
import { createRentalService } from "../../src/server/rentals/service.ts";
import { listReviewReplies } from "../../src/server/review-replies.ts";
import { createGuestReviews } from "../../src/server/reviews/guest.ts";
import { createReviewsService } from "../../src/server/reviews/service.ts";
import { createStayService } from "../../src/server/stays/service.ts";
import { createSupportRequests } from "../../src/server/support-requests.ts";

/**
 * Warnings, inspection and business suspension (migration 0071; spec
 * docs/OPOMENE-I-RECENZIJE.md section 11). Run while `owner` still holds the administrator's
 * role. Accounts made here by SQL are isolated fixtures; `other` is marked as an inspector for
 * the length of these cases and unmarked at the end, and the member's own fixture business is
 * removed again so later cases keep his package room.
 */
export async function testModeration(
  t,
  { auth, pool, owner, member, other, categoryId, directory, baseURL },
) {
  const moderation = createModerationService(auth, pool);
  const inspection = createInspectionService(auth, pool);
  const own = createOwnWarnings(auth, pool);
  const reports = createBusinessReports(auth, pool, { secret: "moderation-ci-fixture-secret" });
  const accounts = createAccountService({ auth, pool });
  const publicDirectory = createPublicDirectoryService({ database: pool });
  const people = createPublicPersonBusinessesService(pool);
  const reviews = createReviewsService({ accounts, auth, pool });
  const booking = createBookingService({ accounts, auth, pool });
  const support = createSupportRequests(auth, pool);
  const favorites = createFavoritesService({ accounts, auth, pool });
  const media = createBusinessMediaService({ accounts, auth, pool });
  const rentals = createRentalService({ auth, pool });
  const stays = createStayService({ auth, pool });
  const guests = createGuestReviews(pool, { secret: "moderation-ci-guest-fixture-secret" });
  const bound = (actor) => {
    const headers = new Headers(actor.headers);
    headers.set("X-AhiBizz-Account-ID", actor.user.id);
    return headers;
  };
  const admin = bound(owner);
  const refused = (operation, status, code) =>
    assert.rejects(operation, (error) => error.status === status && error.code === code);
  const sqlRefused = (operation, pattern) =>
    assert.rejects(operation, (error) => pattern.test(`${error.message} ${error.constraint}`));
  // Businesses of the shared fixture accounts, removed again at the end.
  const sharedBusinesses = [];
  async function user(name) {
    const id = `moderation-${randomUUID()}`;
    await pool.query(
      `INSERT INTO auth_user (id, name, email, "emailVerified", role, approval)
       VALUES ($1, $2, $3, true, 'member', 'approved')`,
      [id, name, `${id}@moderation-fixture.invalid`],
    );
    return id;
  }
  async function business(ownerId, title, status = "published") {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO directory_business (id, owner_user_id, title, category_id, status,
         package_access, city, latitude, longitude, published_at, archived_at)
       VALUES ($1, $2, $3, $4, $5, 'first_year', 'Tuzla', 44.53, 18.66,
         CASE WHEN $5 = 'published' THEN now() END, CASE WHEN $5 = 'archived' THEN now() END)`,
      [id, ownerId, title, categoryId, status],
    );
    return id;
  }
  const row = async (id) =>
    (
      await pool.query(
        `SELECT status, version, suspended_at, suspended_by, editorial_revision
         FROM directory_business WHERE id = $1`,
        [id],
      )
    ).rows[0];
  const warning = (businessId, change = {}) => ({
    businessId,
    rule: "meat_standard",
    finding: "Meso u vitrini bez oznake porijekla.",
    source: "administration",
    idempotencyKey: randomUUID(),
    ...change,
  });
  const insertWarning = (businessId, ownerId, sequence) =>
    pool.query(
      `INSERT INTO business_warning (id, request_id, business_id, owner_user_id, sequence, rule,
         finding, source, issued_by)
       VALUES ($1, $2, $3, $4, $5, 'other', 'Upisano izravno u bazu.', 'administration', $6)`,
      [randomUUID(), randomUUID(), businessId, ownerId, sequence, owner.user.id],
    );
  const today = async (days = 0) =>
    (
      await pool.query(
        `SELECT to_char((now() AT TIME ZONE 'Europe/Sarajevo') + make_interval(days => $1),
           'YYYY-MM-DD') AS day`,
        [days],
      )
    ).rows[0].day;
  const photo = await sharp({
    create: { width: 40, height: 30, channels: 3, background: { r: 90, g: 120, b: 100 } },
  })
    .png()
    .toBuffer();

  const holder = await user("Vlasnik Opomene QA");
  const shop = await business(holder, "Opomene QA radnja");
  const second = await business(holder, "Opomene QA druga radnja");
  await pool.query(
    `INSERT INTO personal_profile (user_id, version, is_public) VALUES ($1, 1, true)
     ON CONFLICT (user_id) DO UPDATE SET is_public = true`,
    [holder],
  );
  // A live Reel on each business and both saved by the member, so the public checks after the
  // third warning compare a hidden business against one that still shows, not against nothing.
  const reels = { shop: randomUUID(), second: randomUUID() };
  for (const [reel, place] of [
    [reels.shop, shop],
    [reels.second, second],
  ])
    await pool.query(
      `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,duration_ms,
         has_poster,reviewed_at,published_at)
       VALUES($1,$2,$3,'Opomene QA','published',32,3000,false,clock_timestamp(),clock_timestamp())`,
      [reel, place, holder],
    );
  await pool.query(
    `INSERT INTO business_favorite (user_id, business_id, saved, version)
     VALUES ($1, $2, true, 1), ($1, $3, true, 1)`,
    [member.user.id, shop, second],
  );
  const reelIds = (items) => items.map((item) => item.id);
  const saved = async () => {
    const pages = [];
    for (let page = 1; page <= 1000; page += 1) {
      const result = await favorites.list(bound(member), page);
      pages.push(...result.items.map((item) => item.id));
      if (result.items.length < 20) break;
    }
    return pages;
  };
  assert.ok(reelIds(await listPublicReels(null, 100, 0, null, pool)).includes(reels.shop));
  assert.ok((await saved()).includes(shop));

  await t.test(
    "the administration counts a category's businesses as the public search finds them",
    async () => {
      // Owner, 2026-12-11 ("DA"): Kategorije shows a count per main category; only a read.
      const counts = await directory.categoryCounts(admin);
      assert.ok(counts.items.length <= 500);
      let found = 0;
      for (let page = 1; page <= 50; page += 1) {
        const listed = await publicDirectory.listPublic({ categoryId, page, pageSize: 50 });
        found += listed.items.length;
        if (!listed.hasMore) break;
      }
      assert.ok(found >= 2);
      assert.equal(counts.items.find((item) => item.categoryId === categoryId)?.count, found);
      assert.ok(counts.items.every((item) => Number.isInteger(item.count) && item.count >= 1));
      await assert.rejects(
        directory.categoryCounts(bound(member)),
        (error) => error.status === 403 && error.code === "OWNER_REQUIRED",
      );
      await assert.rejects(
        directory.categoryCounts(new Headers()),
        (error) => error.status === 401,
      );
    },
  );

  await t.test("warnings 1, 2 and 3 suspend only that business, once confirmed", async () => {
    assert.ok((await publicDirectory.listPublic({ q: "Opomene QA radnja" })).items.length >= 1);
    const first = warning(shop);
    const one = await moderation.warn(admin, first);
    assert.deepEqual(
      { sequence: one.sequence, suspended: one.suspended },
      {
        sequence: 1,
        suspended: false,
      },
    );
    // The same request again is the same warning.
    assert.deepEqual(await moderation.warn(admin, first), one);
    await refused(moderation.warn(owner.headers, warning(shop)), 401, "ACCOUNT_IDENTITY_CHANGED");
    await refused(moderation.warn(bound(member), warning(shop)), 403, "OWNER_REQUIRED");
    assert.equal((await moderation.warn(admin, warning(shop, { rule: "other" }))).sequence, 2);
    await assert.rejects(
      moderation.warn(admin, warning(shop)),
      (error) =>
        error.status === 409 &&
        error.code === "SUSPENSION_CONFIRMATION_REQUIRED" &&
        error.details.sequence === 3,
    );
    assert.equal(
      (
        await pool.query("SELECT count(*)::int AS n FROM business_warning WHERE business_id=$1", [
          shop,
        ])
      ).rows[0].n,
      2,
    );
    const before = await row(shop);
    const third = await moderation.warn(admin, warning(shop, { confirmSuspension: true }));
    assert.deepEqual(
      { sequence: third.sequence, suspended: third.suspended },
      {
        sequence: 3,
        suspended: true,
      },
    );
    const after = await row(shop);
    assert.equal(after.status, "draft");
    assert.ok(after.suspended_at);
    assert.equal(after.suspended_by, owner.user.id);
    assert.equal(after.version, before.version + 1);
    assert.deepEqual(
      (
        await pool.query("SELECT previous_status FROM business_suspension WHERE warning_id = $1", [
          third.id,
        ])
      ).rows,
      [{ previous_status: "published" }],
    );
    await refused(
      moderation.warn(admin, warning(shop, { confirmSuspension: true })),
      409,
      "BUSINESS_SUSPENDED",
    );
    // Izdate opomene (owner, 2026-12-11): the administration reads the three, newest first,
    // with the business suspended; a member and an unbound session do not.
    const issued = await moderation.issued(admin, 0, null);
    const ofShop = issued.items.filter((item) => item.businessId === shop);
    assert.deepEqual(
      ofShop.map((item) => item.sequence),
      [3, 2, 1],
    );
    assert.ok(ofShop.every((item) => item.suspended && item.count === 3));
    assert.equal(ofShop[2].id, one.id);
    assert.equal(typeof ofShop[0].issuedAt, "string");
    const title = (await pool.query("SELECT title FROM directory_business WHERE id = $1", [shop]))
      .rows[0].title;
    assert.ok(
      (await moderation.issued(admin, 0, title.slice(0, 6))).items.some(
        (item) => item.businessId === shop,
      ),
    );
    assert.equal((await moderation.issued(admin, 0, "%_nema_takve_%")).items.length, 0);
    await refused(moderation.issued(bound(member), 0, null), 403, "OWNER_REQUIRED");
    await refused(moderation.issued(admin, -1, null), 400, "INVALID_REQUEST");
    await sqlRefused(insertWarning(shop, holder, 4), /business_warning_invalid|check/);
    await sqlRefused(insertWarning(shop, holder, 3), /business_warning_invalid|unique/);
    await sqlRefused(
      pool.query("UPDATE directory_business SET status = 'published' WHERE id = $1", [shop]),
      /directory_business_suspended_hidden/,
    );
    await sqlRefused(
      pool.query("UPDATE business_warning SET finding = 'Promijenjeno naknadno.' WHERE id = $1", [
        one.id,
      ]),
      /business_warning_immutable/,
    );
    assert.deepEqual(
      (
        await pool.query(
          `SELECT kind, count(*)::int AS n FROM moderation_mail WHERE recipient_user_id = $1
           GROUP BY kind ORDER BY kind`,
          [holder],
        )
      ).rows,
      [
        { kind: "business-suspension", n: 1 },
        { kind: "warning", n: 2 },
      ],
    );
    // The administration's own business takes no warning.
    const administration = await business(owner.user.id, "Opomene QA administracija");
    sharedBusinesses.push([administration, owner.user.id]);
    await refused(moderation.warn(admin, warning(administration)), 403, "ADMINISTRATION_BUSINESS");
  });

  await t.test(
    "a suspended business is hidden from every public read; the other stays",
    async () => {
      const titles = (items) => items.map((item) => item.id);
      assert.ok(
        !titles((await publicDirectory.listPublic({ q: "Opomene QA" })).items).includes(shop),
      );
      assert.ok(
        titles((await publicDirectory.listPublic({ q: "Opomene QA" })).items).includes(second),
      );
      await refused(publicDirectory.readPublic(shop), 404, "BUSINESS_NOT_FOUND");
      assert.equal((await publicDirectory.readPublic(second)).id, second);
      const mapRows = await publicDirectory.mapPins();
      const pins = mapRows.map((pin) => pin.id);
      assert.ok(!pins.includes(shop));
      assert.ok(pins.includes(second));
      // Every pin carries the public mark "Usluga samo za žene" for the map's filter.
      assert.ok(mapRows.every((pin) => typeof pin.womenOnly === "boolean"));
      assert.ok(!(await publicDirectory.homeNewest()).some((item) => item.id === shop));
      assert.deepEqual(await listPublicReels(shop, 20, 0, null, pool), []);
      assert.deepEqual(reelIds(await listPublicReels(second, 20, 0, null, pool)), [reels.second]);
      const feed = reelIds(await listPublicReels(null, 100, 0, null, pool));
      assert.ok(!feed.includes(reels.shop));
      assert.ok(feed.includes(reels.second));
      assert.equal(await readPublicReel(reels.shop, null, pool), null);
      assert.equal((await readPublicReel(reels.second, null, pool))?.id, reels.second);
      const scrolled = await readReelFeed(reels.second, null, null, reels.second, pool);
      assert.ok(!reelIds(scrolled.items).includes(reels.shop));
      assert.deepEqual((await readReelFeed(reels.shop, shop, null, reels.shop, pool)).items, []);
      const kept = await saved();
      assert.ok(!kept.includes(shop));
      assert.ok(kept.includes(second));
      assert.deepEqual(
        (await favorites.states(bound(member), [shop, second])).items.map(
          (item) => item.businessId,
        ),
        [second],
      );
      // The member's fixture favorites end here so later cases see his list as before.
      await pool.query(
        `UPDATE business_favorite SET saved = false, version = version + 1, updated_at = now()
         WHERE user_id = $1 AND business_id = ANY($2::uuid[])`,
        [member.user.id, [shop, second]],
      );
      await refused(reviews.list(shop), 404, "BUSINESS_NOT_FOUND");
      await assert.rejects(booking.publicConfig(shop), (error) => error.status === 404);
      // The sitemap lists only the indexable public pages (lib/seo.ts): no business at all, so a
      // suspended one can never reach it.
      const sitemapSource = await readFile(
        new URL("../../src/app/sitemap.ts", import.meta.url),
        "utf8",
      );
      assert.doesNotMatch(sitemapSource, /directory_business|database\.query/);
      const listed = (await people.list(holder)).items.map((item) => item.id);
      assert.ok(!listed.includes(shop));
      assert.ok(listed.includes(second));
      // The other public reads of one business: answers, menu, photos, units and guest reviews.
      assert.deepEqual(await listReviewReplies(pool, shop), []);
      assert.deepEqual((await readPublicMenu(pool, shop)).items, []);
      await refused(media.readPublic(shop), 404, "BUSINESS_NOT_FOUND");
      assert.equal((await media.readPublic(second)).businessId, second);
      await refused(rentals.publicCatalog(shop), 404, "BUSINESS_NOT_FOUND");
      assert.ok(Array.isArray((await rentals.publicCatalog(second)).vehicles));
      await refused(stays.publicCatalog(shop), 404, "BUSINESS_NOT_FOUND");
      assert.ok(Array.isArray((await stays.publicCatalog(second)).units));
      await refused(
        guests.submit(shop, {
          name: "Gost Opomene",
          email: "gost@moderation-fixture.invalid",
          rating: 4,
          text: "Gost piše recenziju radnje koja je suspendovana nakon opomena.",
          visitDate: "2025-06-15",
        }),
        404,
        "BUSINESS_NOT_FOUND",
      );
    },
  );

  await t.test("concurrent warnings cannot both take the same sequence", async () => {
    const target = await business(holder, "Opomene QA istovremeno");
    await insertWarning(target, holder, 1);
    const left = await pool.connect();
    const right = await pool.connect();
    try {
      await left.query("BEGIN");
      await right.query("BEGIN");
      await left.query(
        `INSERT INTO business_warning (id, request_id, business_id, owner_user_id, sequence, rule,
           finding, source, issued_by)
         VALUES ($1, $2, $3, $4, 2, 'other', 'Prvi upis druge opomene.', 'administration', $5)`,
        [randomUUID(), randomUUID(), target, holder, owner.user.id],
      );
      const waiting = right.query(
        `INSERT INTO business_warning (id, request_id, business_id, owner_user_id, sequence, rule,
           finding, source, issued_by)
         VALUES ($1, $2, $3, $4, 2, 'other', 'Drugi upis druge opomene.', 'administration', $5)`,
        [randomUUID(), randomUUID(), target, holder, owner.user.id],
      );
      const outcome = waiting.then(
        () => "inserted",
        (error) => error.message,
      );
      await new Promise((resolve) => setTimeout(resolve, 150));
      await left.query("COMMIT");
      assert.match(await outcome, /business_warning_invalid|unique/);
      await right.query("ROLLBACK");
    } finally {
      left.release();
      right.release();
    }
    assert.deepEqual(
      (
        await pool.query(
          "SELECT sequence FROM business_warning WHERE business_id = $1 ORDER BY sequence",
          [target],
        )
      ).rows,
      [{ sequence: 1 }, { sequence: 2 }],
    );
  });

  await t.test("a removed business takes no warning", async () => {
    const removed = await business(holder, "Opomene QA uklonjena");
    await pool.query(
      `UPDATE directory_business SET deleted_at = now(), deleted_by = $2, status = 'archived',
         archived_at = now() WHERE id = $1`,
      [removed, holder],
    );
    await refused(moderation.warn(admin, warning(removed)), 404, "BUSINESS_NOT_FOUND");
    await sqlRefused(insertWarning(removed, holder, 1), /business_warning_invalid/);
  });

  let memberWarning;
  const memberShop = await business(member.user.id, "Opomene QA člana", "draft");
  sharedBusinesses.push([memberShop, member.user.id]);
  await t.test(
    "publish and moderation refuse a suspended business; its owner sees why",
    async () => {
      for (const sequence of [1, 2, 3]) await insertWarning(memberShop, member.user.id, sequence);
      const suspended = await row(memberShop);
      assert.ok(suspended.suspended_at);
      const read = await directory.readOwn(member.headers, memberShop);
      assert.equal(read.suspended, true);
      await refused(
        directory.publish(member.headers, memberShop, { expectedVersion: suspended.version }),
        409,
        "BUSINESS_SUSPENDED",
      );
      await refused(
        directory.moderate(owner.headers, memberShop, {
          status: "published",
          expectedVersion: suspended.version,
        }),
        409,
        "BUSINESS_SUSPENDED",
      );
      // The public answer never carries the mark.
      assert.equal(Object.hasOwn(await publicDirectory.readPublic(second), "suspended"), false);
      const mine = (await own.own(member.headers)).find((item) => item.businessId === memberShop);
      assert.equal(mine.suspended, true);
      assert.equal(mine.count, 3);
      assert.deepEqual(
        mine.warnings.map((item) => [item.sequence, item.checkedOn]),
        [
          [1, null],
          [2, null],
          [3, null],
        ],
      );
      memberWarning = mine.warnings[0].id;
      // "Piši podršci" on his own warning; nobody else can.
      await support.submit(member.headers, "warning", memberWarning, "Opomena nije tačna.");
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM support_request WHERE subject = 'warning' AND reference = $1",
            [memberWarning],
          )
        ).rows[0].n,
        1,
      );
      await refused(
        support.submit(other.headers, "warning", memberWarning, "Nije moja opomena."),
        404,
        "REPORT_TARGET_UNAVAILABLE",
      );
    },
  );

  await t.test("inspectors, reports and inspections keep their rules", async () => {
    const watched = await user("Vlasnik Inspekcija QA");
    const place = await business(watched, "Inspekcija QA radnja");
    const calm = await business(watched, "Inspekcija QA mirna radnja");
    await refused(
      moderation.markInspector(admin, owner.user.id, ["Tuzla"]),
      409,
      "INSPECTOR_ACCOUNT_INVALID",
    );
    await refused(inspection.tasks(other.headers), 403, "INSPECTOR_REQUIRED");
    // The menus learn the mark with the account, by the rule that just refused the list.
    assert.equal((await accounts.readNavigation(other.headers)).inspector, false);
    assert.deepEqual(await moderation.markInspector(admin, other.user.id, ["Tuzla", "tuzla"]), {
      id: other.user.id,
      areas: ["Tuzla"],
    });
    const choices = await moderation.inspectors(admin, "TUZLA");
    assert.deepEqual(
      choices.find((item) => item.id === other.user.id),
      { id: other.user.id, name: other.user.name, areas: ["Tuzla"], matches: true },
    );

    // The database guard, apart from the service.
    const assign = (businessId, inspectorId, reportId = null) =>
      pool.query(
        `INSERT INTO inspection (id, request_id, business_id, report_id, inspector_user_id, rule,
           brief, assigned_by) VALUES ($1, $2, $3, $4, $5, 'other', 'Provjeri ponudu na licu mjesta.', $6)`,
        [randomUUID(), randomUUID(), businessId, reportId, inspectorId, owner.user.id],
      );
    // The owner of a business never inspects it; an unmarked account inspects nothing.
    const inspectorsOwn = await business(other.user.id, "Inspekcija QA inspektorova radnja");
    sharedBusinesses.push([inspectorsOwn, other.user.id]);
    await sqlRefused(assign(inspectorsOwn, other.user.id), /inspection_invalid/);
    await sqlRefused(assign(place, member.user.id), /inspection_invalid/);
    const gone = await business(watched, "Inspekcija QA uklonjena");
    await pool.query(
      `UPDATE directory_business SET deleted_at = now(), deleted_by = $2, status = 'archived',
         archived_at = now() WHERE id = $1`,
      [gone, watched],
    );
    await sqlRefused(assign(gone, other.user.id), /inspection_invalid/);

    // Anyone reports: a guest stores nothing about himself, a member once per business.
    assert.deepEqual(
      await reports.submit(
        new Headers(),
        {
          businessId: place,
          rule: "meat_standard",
          details: "Meso bez oznake porijekla u vitrini.",
        },
        null,
      ),
      { sent: true },
    );
    const memberReport = {
      businessId: place,
      rule: "forbidden_offer",
      details: "U ponudi je bilo pića koje je zabranjeno.",
    };
    assert.deepEqual(await reports.submit(member.headers, memberReport), { sent: true });
    assert.deepEqual(await reports.submit(member.headers, memberReport), { sent: true });
    const stored = (
      await pool.query(
        `SELECT id, from_guest, reporter_user_id, status FROM business_report
         WHERE business_id = $1 ORDER BY from_guest`,
        [place],
      )
    ).rows;
    assert.deepEqual(
      stored.map((item) => [item.from_guest, item.reporter_user_id]),
      [
        [false, member.user.id],
        [true, null],
      ],
    );
    await refused(
      reports.submit(new Headers(), { ...memberReport, businessId: memberShop }),
      404,
      "REPORT_TARGET_UNAVAILABLE",
    );
    const reportId = stored[0].id;
    const queue = await moderation.queue(admin, "open", 0);
    const listed = queue.items.find((item) => item.id === reportId);
    assert.equal(listed.reporterName, member.user.name);

    const sent = {
      businessId: place,
      reportId,
      rule: "forbidden_offer",
      brief: "Provjeri ponudu pića u lokalu.",
      inspectorId: other.user.id,
      idempotencyKey: randomUUID(),
    };
    await refused(
      moderation.sendInspector(admin, { ...sent, inspectorId: member.user.id }),
      409,
      "INSPECTOR_UNAVAILABLE",
    );
    const task = await moderation.sendInspector(admin, sent);
    assert.deepEqual(await moderation.sendInspector(admin, sent), task);
    await refused(
      moderation.sendInspector(admin, { ...sent, idempotencyKey: randomUUID() }),
      409,
      "REPORT_CHANGED",
    );
    assert.equal(
      (await pool.query("SELECT status FROM business_report WHERE id = $1", [reportId])).rows[0]
        .status,
      "inspecting",
    );
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM moderation_mail WHERE kind = 'inspection-task' AND inspection_id = $1",
          [task.id],
        )
      ).rows[0].n,
      1,
    );

    // The inspector sees his task, never the report or who sent it.
    const tasks = await inspection.tasks(other.headers);
    assert.equal((await accounts.readNavigation(other.headers)).inspector, true);
    assert.equal((await accounts.readNavigation(member.headers)).inspector, false);
    const mine = tasks.items.find((item) => item.id === task.id);
    assert.deepEqual(Object.keys(mine).sort(), [
      "addressLine",
      "assignedAt",
      "brief",
      "businessTitle",
      "city",
      "finding",
      "id",
      "images",
      "observed",
      "rule",
      "status",
      "visitedOn",
    ]);
    await refused(inspection.task(member.headers, task.id), 403, "INSPECTOR_REQUIRED");
    await inspection.putImage(bound(other), task.id, 1, photo);
    await inspection.putImage(bound(other), task.id, 2, photo);
    await inspection.deleteImage(bound(other), task.id, 2);
    assert.deepEqual((await inspection.task(other.headers, task.id)).images, [1]);
    const finding = {
      finding: "confirmed",
      observed: "U frižideru je bilo piva na prodaju.",
      visitedOn: await today(),
    };
    await refused(
      inspection.finding(bound(other), task.id, { ...finding, visitedOn: await today(1) }),
      400,
      "VISIT_DATE_INVALID",
    );
    await refused(
      inspection.finding(bound(other), task.id, { ...finding, visitedOn: await today(-3) }),
      400,
      "VISIT_DATE_INVALID",
    );
    assert.deepEqual(await inspection.finding(bound(other), task.id, finding), {
      status: "reported",
    });
    assert.deepEqual(await inspection.finding(bound(other), task.id, finding), {
      status: "reported",
    });
    await refused(
      inspection.finding(bound(other), task.id, { ...finding, finding: "all_fine" }),
      409,
      "TASK_CHANGED",
    );
    await refused(inspection.putImage(bound(other), task.id, 3, photo), 409, "TASK_CHANGED");
    await sqlRefused(
      pool.query("DELETE FROM inspection_image WHERE inspection_id = $1", [task.id]),
      /inspection_image_frozen/,
    );

    // An "all fine" finding gives no warning; it is closed.
    const quiet = await moderation.sendInspector(admin, {
      businessId: calm,
      rule: "other",
      brief: "Provjeri higijenu u kuhinji.",
      inspectorId: other.user.id,
      idempotencyKey: randomUUID(),
    });
    await inspection.finding(bound(other), quiet.id, {
      finding: "all_fine",
      observed: "Kuhinja je bila čista i uredna.",
      visitedOn: await today(),
    });
    await refused(
      moderation.warn(admin, warning(calm, { source: "inspector", inspectionId: quiet.id })),
      409,
      "TASK_CHANGED",
    );
    await sqlRefused(
      pool.query(
        `INSERT INTO business_warning (id, request_id, business_id, owner_user_id, sequence, rule,
           finding, source, inspection_id, issued_by)
         VALUES ($1, $2, $3, $4, 1, 'other', 'Nalaz je bio uredan.', 'inspector', $5, $6)`,
        [randomUUID(), randomUUID(), calm, watched, quiet.id, owner.user.id],
      ),
      /business_warning_invalid/,
    );
    assert.deepEqual(await moderation.closeInspection(admin, quiet.id), { status: "closed" });

    // A confirmed finding becomes a warning from the inspector; task and report are decided.
    const given = await moderation.warn(
      admin,
      warning(place, {
        rule: "forbidden_offer",
        finding: finding.observed,
        source: "inspector",
        inspectionId: task.id,
      }),
    );
    assert.equal(given.sequence, 1);
    assert.deepEqual(
      (
        await pool.query(
          `SELECT i.status AS inspection, r.status AS report, w.report_id = r.id AS linked
           FROM inspection i JOIN business_report r ON r.id = i.report_id
           JOIN business_warning w ON w.inspection_id = i.id WHERE i.id = $1`,
          [task.id],
        )
      ).rows,
      [{ inspection: "warned", report: "warned", linked: true }],
    );
    const image = await moderation.image(admin, "inspection", task.id, 1);
    assert.equal(image.mime, "image/webp");
    await moderation.putWarningImage(admin, given.id, 1, photo);
    await refused(moderation.putWarningImage(admin, given.id, 1, photo), 409, "IMAGE_EXISTS");
    const account = await moderation.account(admin, watched);
    assert.deepEqual(
      account.businesses.find((item) => item.id === place).warnings.map((item) => item.source),
      ["inspector"],
    );
    // Owner, 2026-12-11 ("DA"): the administration also reads the owner's e-mail, membership and
    // the warning's evidence photos; a member and a signed-out visitor do not.
    assert.equal(account.email, `${watched}@moderation-fixture.invalid`);
    assert.equal(account.membership, "basic");
    assert.deepEqual(
      account.businesses.find((item) => item.id === place).warnings.map((item) => item.images),
      [[1]],
    );
    await refused(moderation.account(bound(member), watched), 403, "OWNER_REQUIRED");
    await refused(moderation.account(new Headers(), watched), 401, "AUTHENTICATION_REQUIRED");
    const draft = await moderation.warningDraft(admin, { business: calm });
    assert.equal(draft.business.ownerName, "Vlasnik Inspekcija QA");
    // The picker for "Nova opomena": found by the owner's name, with the count to three.
    const picked = await moderation.warningBusinesses(admin, 0, "Vlasnik Inspekcija QA");
    assert.deepEqual(
      picked.items
        .filter((item) => item.ownerId === watched)
        .map((item) => [item.id, item.ownerName, item.count])
        .sort(),
      [
        [calm, "Vlasnik Inspekcija QA", 0],
        [place, "Vlasnik Inspekcija QA", 1],
      ].sort(),
    );
    assert.ok(picked.items.length <= 30);
    assert.ok(
      (await moderation.warningBusinesses(admin, 0, null)).items.every(
        (item) => item.ownerId !== owner.user.id,
      ),
    );
    await refused(moderation.warningBusinesses(bound(member), 0, null), 403, "OWNER_REQUIRED");
    await refused(
      moderation.warningBusinesses(new Headers(), 0, null),
      401,
      "AUTHENTICATION_REQUIRED",
    );

    // Cancelling a task, and removing the mark, send its report back to the queue.
    const guestReport = stored[1].id;
    const pending = await moderation.sendInspector(admin, {
      businessId: place,
      reportId: guestReport,
      rule: "meat_standard",
      brief: "Provjeri porijeklo mesa.",
      inspectorId: other.user.id,
      idempotencyKey: randomUUID(),
    });
    assert.deepEqual(await moderation.cancelInspection(admin, pending.id), {
      status: "cancelled",
    });
    assert.equal(
      (await pool.query("SELECT status FROM business_report WHERE id = $1", [guestReport])).rows[0]
        .status,
      "open",
    );
    const left = await moderation.sendInspector(admin, {
      businessId: place,
      reportId: guestReport,
      rule: "meat_standard",
      brief: "Provjeri porijeklo mesa.",
      inspectorId: other.user.id,
      idempotencyKey: randomUUID(),
    });
    await moderation.unmarkInspector(admin, other.user.id);
    assert.deepEqual(
      (
        await pool.query(
          `SELECT i.status, r.status AS report FROM inspection i JOIN business_report r
           ON r.id = i.report_id WHERE i.id = $1`,
          [left.id],
        )
      ).rows,
      [{ status: "cancelled", report: "open" }],
    );
    await refused(inspection.tasks(other.headers), 403, "INSPECTOR_REQUIRED");
    assert.equal((await accounts.readNavigation(other.headers)).inspector, false);
    assert.deepEqual(await moderation.dismissReport(admin, guestReport), { dismissed: true });
    assert.deepEqual(await moderation.dismissReport(admin, guestReport), { dismissed: true });
  });

  await t.test("the whole account is suspended only by its own action, with a reason", async () => {
    const target = await user("Nalog Suspenzija QA");
    const request = {
      reason: "Prekršaji su se nastavili i nakon opomena.",
      idempotencyKey: randomUUID(),
    };
    assert.deepEqual(await moderation.suspendAccount(admin, target, request), { suspended: true });
    assert.deepEqual(await moderation.suspendAccount(admin, target, request), { suspended: true });
    await refused(
      moderation.suspendAccount(admin, target, { ...request, idempotencyKey: randomUUID() }),
      409,
      "APPROVAL_CONFLICT",
    );
    await refused(
      moderation.suspendAccount(admin, owner.user.id, { ...request, idempotencyKey: randomUUID() }),
      403,
      "OWNER_TARGET_FORBIDDEN",
    );
    assert.deepEqual(
      (
        await pool.query(
          `SELECT u.approval,
             (SELECT count(*)::int FROM account_suspension s WHERE s.user_id = u.id) AS records,
             (SELECT count(*)::int FROM auth_account_audit a WHERE a.target_user_id = u.id
                AND a.next_approval = 'suspended') AS audits,
             (SELECT count(*)::int FROM moderation_mail m WHERE m.recipient_user_id = u.id
                AND m.kind = 'account-suspension') AS mails
           FROM auth_user u WHERE u.id = $1`,
          [target],
        )
      ).rows,
      [{ approval: "suspended", records: 1, audits: 1, mails: 1 }],
    );
  });

  await t.test(
    "the mail queue holds members' decisions until opening and sends each once",
    async () => {
      const sent = [];
      const collect = async (message) => {
        sent.push(message);
      };
      const drain = async (closed) => {
        for (let round = 0; round < 200; round++) {
          if ((await deliverNextModerationMail(pool, baseURL, collect, closed)) === "idle") return;
        }
        assert.fail("Moderation mail queue did not drain");
      };
      const holderEmail = `${holder}@moderation-fixture.invalid`;
      const waiting = async () =>
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM moderation_mail WHERE recipient_user_id=$1 AND accepted_at IS NULL AND claim_id IS NULL AND failures=0",
            [holder],
          )
        ).rows[0].n;
      await drain(true);
      assert.equal(await waiting(), 3);
      assert.ok(sent.every((message) => message.to === owner.user.email));
      // When the recipient qualifies as the founder, the very same queue can release her row.
      await pool.query("UPDATE auth_user SET founder=true WHERE id=$1", [holder]);
      try {
        assert.equal(await deliverNextModerationMail(pool, baseURL, collect, true), "accepted");
        assert.equal(sent.at(-1).to, holderEmail);
        assert.equal(await waiting(), 2);
      } finally {
        await pool.query("UPDATE auth_user SET founder=false WHERE id=$1", [holder]);
      }
      await drain(false);
      const kinds = sent
        .filter((message) => message.to === holderEmail)
        .map((message) => message.kind)
        .sort();
      assert.deepEqual(kinds, ["business-suspension", "warning", "warning"]);
      const suspension = sent.find(
        (message) => message.to === holderEmail && message.kind === "business-suspension",
      );
      assert.equal(suspension.business, "Opomene QA radnja");
      assert.equal(new URL(suspension.url).origin, new URL(baseURL).origin);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM moderation_mail WHERE accepted_at IS NULL AND failures = 0",
          )
        ).rows[0].n,
        0,
      );
    },
  );

  await t.test("erasure keeps decisions and removes the person's mark, mail and name", async () => {
    const erasedOwner = await user("Brisanje Vlasnik QA");
    const erasedInspector = await user("Brisanje Inspektor QA");
    const erasedReporter = await user("Brisanje Prijavitelj QA");
    const place = await business(erasedOwner, "Brisanje QA radnja");
    await insertWarning(place, erasedOwner, 1);
    await pool.query("INSERT INTO inspector (user_id, marked_by) VALUES ($1, $2)", [
      erasedInspector,
      owner.user.id,
    ]);
    await pool.query("INSERT INTO inspector_area (user_id, area) VALUES ($1, 'Zenica')", [
      erasedInspector,
    ]);
    const reportId = randomUUID();
    await pool.query(
      `INSERT INTO business_report (id, business_id, rule, details, reporter_user_id, from_guest)
       VALUES ($1, $2, 'other', 'Nešto nije u redu s ovim mjestom.', $3, false)`,
      [reportId, place, erasedReporter],
    );
    const taskId = randomUUID();
    await pool.query(
      `INSERT INTO inspection (id, request_id, business_id, report_id, inspector_user_id, rule,
         brief, assigned_by) VALUES ($1, $2, $3, $4, $5, 'other', 'Provjeri mjesto.', $6)`,
      [taskId, randomUUID(), place, reportId, erasedInspector, owner.user.id],
    );
    await pool.query(
      `INSERT INTO moderation_mail (id, kind, recipient_user_id, inspection_id)
       VALUES ($1, 'inspection-task', $2, $3)`,
      [randomUUID(), erasedInspector, taskId],
    );
    for (const id of [erasedOwner, erasedInspector, erasedReporter]) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          `UPDATE auth_user SET erased_at = now(), role = 'member', approval = 'suspended',
             "emailVerified" = false, profile_verified = false, image = NULL,
             name = 'Obrisan nalog', email = $2 WHERE id = $1`,
          [id, `erased-${randomUUID()}@ahibizz.invalid`],
        );
        await client.query("SELECT erase_account_content($1, $2)", [
          id,
          `${id}@moderation-fixture.invalid`,
        ]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
    assert.deepEqual(
      (
        await pool.query(
          `SELECT
             (SELECT count(*)::int FROM business_warning WHERE owner_user_id = $1) AS warnings,
             (SELECT count(*)::int FROM inspector WHERE user_id = $2) AS inspectors,
             (SELECT count(*)::int FROM inspector_area WHERE user_id = $2) AS areas,
             (SELECT count(*)::int FROM inspection WHERE inspector_user_id = $2) AS inspections,
             (SELECT count(*)::int FROM moderation_mail WHERE recipient_user_id = $2) AS mails,
             (SELECT reporter_user_id FROM business_report WHERE id = $3) AS reporter`,
          [erasedOwner, erasedInspector, reportId],
        )
      ).rows,
      [{ warnings: 1, inspectors: 0, areas: 0, inspections: 1, mails: 0, reporter: null }],
    );
  });

  // The shared accounts' fixture businesses go again, so later cases see what they made.
  for (const [id, ownerId] of sharedBusinesses)
    await pool.query(
      `UPDATE directory_business SET deleted_at = now(), deleted_by = $2, status = 'archived',
         archived_at = now() WHERE id = $1 AND deleted_at IS NULL`,
      [id, ownerId],
    );
  await pool.query("DELETE FROM support_request WHERE subject = 'warning' AND reference = $1", [
    memberWarning ?? "",
  ]);
}
