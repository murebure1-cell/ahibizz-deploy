import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { readAdminStatistics } from "../../src/lib/admin-overview.ts";
import { readAnalytics } from "../../src/server/account-analytics.ts";
import { readAdminHome } from "../../src/server/admin/home.ts";
import { readAdminMembershipRows } from "../../src/server/admin-memberships.ts";
import { readPositive } from "../../src/server/admin-overview.ts";
import { readAdminStatisticsRows, statisticsCsv } from "../../src/server/admin-statistics.ts";
import { readAdminTodayQueues } from "../../src/server/admin-today.ts";
import { recordPart, recordTouch, recordView } from "../../src/server/views.ts";
import { aidCases } from "./admin-aid-cases.mjs";
import { contentCases } from "./admin-content-cases.mjs";
import { decisionCases } from "./admin-decision-cases.mjs";
import { memberCases } from "./admin-member-cases.mjs";
import { numberCases } from "./admin-numbers-cases.mjs";
import { systemCases } from "./admin-system-cases.mjs";
import { mailboxCases } from "./mailbox-cases.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";

/**
 * The web administration's reads on a real, isolated PostgreSQL schema with made-up rows: every
 * figure on the screens comes from these queries, and a figure without a row stays out.
 */
async function seed(pool) {
  const q = (sql, values = []) => pool.query(sql, values);
  const user = async (
    id,
    { role = "member", approval = "approved", verified = true, hoursAgo = 0, founder = false } = {},
  ) =>
    q(
      `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval,founder,"createdAt")
       VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp() - make_interval(hours => $8))`,
      [id, `Osoba ${id}`, `${id}@fixture.invalid`, verified, role, approval, founder, hoursAgo],
    );
  await user("owner", { role: "owner" });
  await user("m1");
  await user("m2", { approval: "pending", hoursAgo: 3 });
  await user("m3", { approval: "pending", verified: false, hoursAgo: 90 });
  await user("m4");
  await user("m5");
  // Approved at once since the opening, address not confirmed: Danas offers a new link.
  await user("m6", { verified: false, hoursAgo: 20 });
  await user("m7", { verified: false, hoursAgo: 24 * 40 });
  const category = randomUUID();
  await q("INSERT INTO directory_category(id,name,slug) VALUES($1,'Auto','auto-fixture')", [
    category,
  ]);
  const business = async (
    owner,
    status,
    { pin = true, description = "x".repeat(120), city = "Zenica" } = {},
  ) => {
    const id = randomUUID();
    await q(
      `INSERT INTO directory_business(id,owner_user_id,title,category_id,description,city,latitude,longitude,status,published_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $9='published' THEN clock_timestamp() END)`,
      [
        id,
        owner,
        `Djelatnost ${owner}`,
        category,
        description,
        city,
        pin ? 44.2 : null,
        pin ? 17.9 : null,
        status,
      ],
    );
    return id;
  };
  const b1 = await business("m1", "published");
  const b4 = await business("m4", "published", { pin: false, description: "kratko" });
  const b5 = await business("m5", "pending");
  await q(
    `INSERT INTO directory_business_image(business_id,kind,slot,bytes,mime,width,height,version)
     VALUES($1,'gallery',1,'\\x00'::bytea,'image/webp',100,100,1)`,
    [b1],
  );
  const today = "(clock_timestamp() AT TIME ZONE 'Europe/Sarajevo')::date";
  await q(
    `INSERT INTO business_view_day(business_id,day,views) VALUES($1,${today},30),($1,${today}-1,10),($2,${today},5)`,
    [b1, b4],
  );
  await q(`INSERT INTO profile_view_day(user_id,day,views) VALUES('m1',${today},5)`);
  await q(`INSERT INTO business_view_hour(business_id,day,hour,views) VALUES($1,${today},19,12)`, [
    b1,
  ]);
  await q(
    `INSERT INTO business_source_day(business_id,day,source,views) VALUES($1,${today},'search',9)`,
    [b1],
  );
  await q(
    `INSERT INTO business_touch_day(business_id,day,kind,touches) VALUES($1,${today},'message',4)`,
    [b1],
  );
  await q(
    `INSERT INTO support_request(id,actor_id,subject,reference,details,created_at)
     VALUES($1,'m1','business',$2,'Pogrešna adresa',clock_timestamp() - interval '30 hours')`,
    [randomUUID(), b4],
  );
  await q(
    `INSERT INTO investor_application(id,name,email,phone,town,amount_range,models,consent_at)
     VALUES($1,'Investitor','investitor@fixture.invalid','+38761000000','Zenica','undecided',ARRAY['mudaraba'],now())`,
    [randomUUID()],
  );
  const service = randomUUID();
  await q(
    "INSERT INTO booking_service(id,business_id,name,duration_minutes,price_minor) VALUES($1,$2,'Šišanje',30,1000)",
    [service, b1],
  );
  // One request starting within the hour: this week on any day but the last hour of Sunday.
  await q(
    `INSERT INTO booking_entry(id,business_id,business_owner_user_id,business_title,customer_user_id,created_by_user_id,
       kind,status,service_id,service_name,duration_minutes,price_minor,timezone,starts_at,ends_at,client_name)
     VALUES($1,$2,'m1','Djelatnost m1','m4','m4','customer','requested',$3,'Šišanje',30,1000,'Europe/Sarajevo',
       date_trunc('minute', clock_timestamp()) + interval '30 minutes', date_trunc('minute', clock_timestamp()) + interval '60 minutes', 'Osoba m4')`,
    [randomUUID(), b1, service],
  );
  return { b1, b4, b5 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("Danas, members, članarine and statistics of the administration on real rows", {
    timeout: 120000,
  }, async () => {
    const configuration = integrationConfiguration(process.env);
    const schema = `ci_admin_${randomBytes(10).toString("hex")}`;
    const { Pool } = await import("pg");
    const administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool;
    try {
      await administration.query(`CREATE SCHEMA "${schema}"`);
      pool = new Pool({ ...configuration, max: 2, options: `-c search_path=${schema}` });
      pool.on("error", () => {});
      await runMigrations({ pool, migrations: await loadMigrations() });
      const { b1, b4, b5 } = await seed(pool);
      const client = await pool.connect();
      try {
        const home = await readAdminHome(client);
        assert.equal(home.figures.members, 8);
        assert.ok(home.figures.membersWeek >= 4 && home.figures.membersWeek <= 7);
        assert.equal(home.figures.businesses, 2);
        assert.equal(home.figures.viewsToday, 40);
        assert.equal(home.figures.viewsYesterday, 10);
        assert.equal(home.figures.bookingsWeek, 1);
        assert.equal(home.figures.paidMonth, null);
        // b4 has no pin, no picture and one word for a description; m3 and m7 have not confirmed
        // for over three days.
        assert.deepEqual(home.attention, {
          noPhoto: 1,
          noPin: 1,
          noDescription: 1,
          unconfirmed: 2,
          ending: 0,
        });
        assert.deepEqual(home.reminders, []);
        assert.deepEqual(home.cases.map((item) => item.kind).sort(), [
          "accounts",
          "businesses",
          "investors",
          "report",
        ]);
        const waiting = (list) => list.find((item) => item.kind === "businesses");
        assert.equal(waiting(home.cases).id, b5);
        assert.equal(waiting(home.cases).detail, "Nova djelatnost · Zenica");
        assert.equal(home.cases.find((item) => item.kind === "accounts").id, "m2");
        assert.deepEqual(
          (await readPositive(client)).map((item) => [item.kind, item.businessId, item.value]),
          [["najposjeceniji", b1, 40]],
        );
        // A request sent two days ago and changed since (hours, a mark) waits two days, not
        // "upravo": its age is the move into review, not the last change.
        await client.query(
          `INSERT INTO directory_moderation_audit(id,actor_user_id,business_id,action,previous_status,next_status,previous_version,next_version,created_at)
           SELECT $2,owner_user_id,id,'publish','draft','pending',version,version+1,clock_timestamp()-interval '2 days'
           FROM directory_business WHERE id=$1`,
          [b5, randomUUID()],
        );
        await client.query(
          "UPDATE directory_business SET updated_at=clock_timestamp() WHERE id=$1",
          [b5],
        );
        const waited =
          Date.now() - new Date(waiting((await readAdminHome(client)).cases).at).getTime();
        assert.ok(waited > 47 * 3600_000 && waited < 49 * 3600_000, `waited ${waited} ms`);

        await memberCases(client, { b1, b4 });
        await numberCases(client, { b1, b4, b5 });
        await aidCases(client);
        await decisionCases(client, { b1, b4, b5 });
        await contentCases(client, { b1, b4 });
        await systemCases(client);
        await mailboxCases(client);

        // Billing off, nobody chose a membership: everyone holds Basic, the administration none.
        const memberships = await readAdminMembershipRows(client);
        assert.deepEqual(memberships.members, { basic: 7, startup: 0, business: 0 });
        assert.equal(memberships.counts.svi, 8);
        assert.equal(memberships.paidMonth, null);
        assert.deepEqual(
          memberships.rows
            .filter((row) => row.businesses)
            .map((row) => [row.userId, row.package, row.businesses, row.limit]),
          [
            ["m1", "basic", 1, 1],
            ["m4", "basic", 1, 1],
            ["m5", "basic", 1, 1],
          ],
        );

        const statistics = await readAdminStatisticsRows(client, 7);
        assert.deepEqual(readAdminStatistics(JSON.parse(JSON.stringify(statistics))), statistics);
        assert.deepEqual(statistics.packages, memberships.members);
        assert.deepEqual(statistics.positive, await readPositive(client));
        assert.equal(statistics.registrations.length, 7);
        assert.equal(statistics.registrations.reduce((sum, row) => sum + row.count, 0) >= 5, true);
        assert.deepEqual(statistics.funnel, { views: 45, messageTouches: 4, bookings: 1 });
        assert.deepEqual(statistics.searchByCity, [{ city: "Zenica", views: 9 }]);
        assert.deepEqual(statistics.categories, [{ name: "Auto", views: 45 }]);
        assert.equal(statistics.hours.length, 1);
        assert.equal(statistics.hours[0].hour, 19);
        assert.match(statisticsCsv(statistics), /pregledi_iz_pretrage_po_gradu/);

        // "Danas" (0123): reels that wait for review are a queue; a reel still uploading is not.
        const reel = (status, hours) =>
          client.query(
            `INSERT INTO business_reel(id,business_id,submitted_by,title,status,source_size,duration_ms,has_poster,created_at)
             VALUES($1,$2,'m1','Reel',$3,32,3000,false,clock_timestamp() - make_interval(hours => $4))`,
            [randomUUID(), b1, status, hours],
          );
        const reelsQueue = async () =>
          (await readAdminTodayQueues(client)).find((row) => row.id === "reels");
        assert.deepEqual(await reelsQueue(), { id: "reels", count: 0, oldestAt: null });
        await reel("pending", 5);
        await reel("pending", 1);
        await reel("uploading", 9);
        const queue = await reelsQueue();
        assert.equal(queue.count, 2);
        const age = Date.now() - new Date(queue.oldestAt).getTime();
        assert.ok(age > 4.9 * 3600_000 && age < 5.1 * 3600_000, `oldest ${age} ms`);

        // "Statistika" (0123): opens from a reel are a source, and towns come from the profile a
        // signed-in visitor shows. Each line: visitor, town, public profile, shows town, opens.
        const visitors = [
          ["v1", "Tuzla", true, true, 1],
          ["v2", "Tuzla", true, true, 1],
          ["v3", "Tuzla", true, true, 4],
          ["v4", "Sarajevo", true, true, 5],
          ["v5", "Zenica", true, true, 4],
          ["v6", "Mostar", true, false, 5],
          ["v7", "Bihać", false, true, 5],
        ];
        for (const [id, city, open, shows, opens] of visitors) {
          await client.query(
            `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval) VALUES($1,$1,$2,true,'member','approved')`,
            [id, `${id}@fixture.invalid`],
          );
          await client.query(
            "INSERT INTO personal_profile(user_id,city,is_public,version) VALUES($1,$2,$3,1)",
            [id, city, open],
          );
          await client.query(
            "INSERT INTO auth_account_preferences(user_id,locale,appearance,show_city) VALUES($1,'bs','dark',$2)",
            [id, shows],
          );
          for (let n = 0; n < opens; n += 1)
            assert.equal(await recordView(client, { kind: "business", id: b1 }, id, "reels"), true);
        }
        const today = "(clock_timestamp() AT TIME ZONE 'Europe/Sarajevo')::date";
        // A guest and the owner herself leave no town.
        assert.equal(await recordView(client, { kind: "business", id: b1 }, null, "reels"), true);
        assert.equal(await recordView(client, { kind: "business", id: b1 }, "m1", "reels"), false);
        assert.equal(await recordView(client, { kind: "business", id: b4 }, "v1", "reels"), true);
        await client.query(
          `INSERT INTO business_city_day(business_id,day,city,views) VALUES($1,${today}-200,'Sarajevo',3)`,
          [b1],
        );
        await client.query(
          "INSERT INTO account_package(user_id,package,version) VALUES('m1','business',1),('m4','startup',1)",
        );
        const read = (user, days) =>
          readAnalytics(client, user, { business: null, days, csv: false });
        const month = await read("m1", 30);
        assert.deepEqual(month.sources, {
          search: 9,
          category: 0,
          map: 0,
          reels: 26,
          sponsored: 0,
          other: 0,
        });
        // Zenica has four opens and stays out; Mostar and Bihać were never written.
        assert.deepEqual(month.cities, [
          { city: "Tuzla", views: 6 },
          { city: "Sarajevo", views: 5 },
        ]);
        const year = await read("m1", 365);
        assert.equal(year.days, 365);
        assert.equal(year.daily.length, 14);
        assert.deepEqual(year.cities, [
          { city: "Sarajevo", views: 8 },
          { city: "Tuzla", views: 6 },
        ]);
        const startup = await read("m4", 365);
        assert.equal(startup.sources.reels, 1);
        assert.equal(startup.cities, null);
        const basic = await read("m5", 365);
        assert.equal(basic.sources, null);
        // Taps, parts and the period's bars (migration 0138), as far as each membership goes.
        await recordTouch(client, b1, "web", "m5");
        await recordTouch(client, b1, "web", "m1");
        await recordPart(client, b1, "gallery", null);
        await recordPart(client, b1, "gallery", "m1");
        const now = await read("m1", 30);
        assert.deepEqual(now.touches, { call: 0, message: 4, map: 0, web: 1 });
        assert.deepEqual(now.parts, [{ part: "gallery", views: 1, previous: 0 }]);
        assert.equal(now.chart.unit, "day");
        assert.equal(now.chart.view.length, 30);
        for (const facts of [now, await read("m1", 365)])
          assert.equal(
            facts.chart.view.reduce((sum, value) => sum + value, 0),
            facts.businessViews,
          );
        assert.equal(
          now.trend.view.reduce((sum, value) => sum + value, 0),
          now.businessViews,
        );
        assert.equal(now.week.now, now.businessViews);
        assert.equal(now.record.views, Math.max(...now.chart.view));
        assert.equal(startup.chart.unit, "month");
        for (const part of ["previous", "week", "hours", "parts", "waiting"])
          assert.equal(startup[part], null, part);
        assert.deepEqual(basic.touches, { call: 0, message: 0, map: 0 });
        assert.equal(basic.trend.web, undefined);
        for (const part of ["chart", "daily", "record", "previous", "week", "hours", "parts"])
          assert.equal(basic[part], null, part);
        assert.deepEqual(
          (await client.query("SELECT DISTINCT city FROM business_city_day ORDER BY 1")).rows.map(
            (row) => row.city,
          ),
          ["Sarajevo", "Tuzla", "Zenica"],
        );
        // The counts of a removed business go with it.
        await client.query(
          "UPDATE directory_business SET deleted_at=now(),deleted_by='owner',status='archived',archived_at=now() WHERE id=$1",
          [b1],
        );
        assert.equal(
          (await client.query("SELECT 1 FROM business_city_day WHERE business_id=$1", [b1]))
            .rowCount,
          0,
        );
        assert.equal((await reelsQueue()).count, 0);
      } finally {
        client.release();
      }
    } finally {
      await pool?.end();
      await administration.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
      await administration.end();
    }
  });
}
