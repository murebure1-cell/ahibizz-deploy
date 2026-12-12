import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { readAdminAlertItems } from "../../src/server/admin-alerts.ts";
import { readAdminDecisionRows } from "../../src/server/admin-decisions.ts";
import { membershipsCsv, readAdminMembershipRows } from "../../src/server/admin-memberships.ts";
import { readAdminOverviewFacts } from "../../src/server/admin-overview.ts";
import { readAdminStatisticsRows, statisticsCsv } from "../../src/server/admin-statistics.ts";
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
  test("administration overview, board, članarine, statistics and alerts on real rows", {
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
        const overview = await readAdminOverviewFacts(client);
        assert.equal(overview.accounts.total, 4);
        assert.ok(overview.accounts.thisWeek >= 4 && overview.accounts.thisWeek <= 6);
        assert.deepEqual(overview.businesses, { active: 2, thisMonth: 2 });
        assert.deepEqual(overview.views, { today: 40, yesterday: 10 });
        assert.deepEqual(overview.bookings, { week: 1, requested: 1 });
        assert.deepEqual(overview.promotions, []);
        assert.deepEqual(
          overview.positive.map((item) => [item.kind, item.businessId, item.value]),
          [["najposjeceniji", b1, 40]],
        );

        const decisions = await readAdminDecisionRows(client);
        const open = decisions.rows.filter((row) => row.column === "novo");
        assert.deepEqual(open.map((row) => row.kind).sort(), [
          "djelatnost",
          "investitor",
          "nalog",
          "nalog",
          "prijava",
        ]);
        assert.equal(decisions.open, 5);
        assert.equal(open.find((row) => row.kind === "djelatnost")?.id, b5);
        assert.equal(open.find((row) => row.kind === "djelatnost")?.business?.package, "basic");
        assert.equal(open.find((row) => row.kind === "nalog" && !row.readOnly)?.id, "m2");
        const unconfirmed = open.filter((row) => row.kind === "nalog" && row.readOnly);
        assert.deepEqual(
          unconfirmed.map((row) => [row.id, row.detail]),
          [["m6", "Nije potvrdio e-mail · m6@fixture.invalid"]],
        );
        const waiting = decisions.rows.filter((row) => row.column === "dopuna");
        assert.deepEqual(
          waiting.map((row) => [row.id, row.readOnly]),
          [["m3", true]],
        );
        assert.equal(decisions.rows.filter((row) => row.column === "rijeseno").length, 0);
        // A request sent two days ago and changed since (hours, a mark) waits two days, not
        // "upravo": its age is the move into review, not the last change.
        await client.query(
          `INSERT INTO directory_moderation_audit(id,actor_user_id,business_id,action,previous_status,next_status,previous_version,next_version,created_at)
           SELECT $2,owner_user_id,id,'owner-update','draft','pending',version,version+1,clock_timestamp()-interval '2 days'
           FROM directory_business WHERE id=$1`,
          [b5, randomUUID()],
        );
        await client.query(
          "UPDATE directory_business SET updated_at=clock_timestamp() WHERE id=$1",
          [b5],
        );
        const sent = (await readAdminDecisionRows(client)).rows.find(
          (row) => row.kind === "djelatnost" && row.column === "novo",
        );
        const waited = Date.now() - new Date(sent?.at ?? Number.NaN).getTime();
        assert.ok(waited > 47 * 3600_000 && waited < 49 * 3600_000, `waited ${waited} ms`);

        const memberships = await readAdminMembershipRows(client);
        assert.deepEqual(memberships.counts, { basic: 3, startup: 0, business: 0 });
        assert.deepEqual(
          memberships.rows.map((row) => [row.userId, row.package, row.businesses, row.limit]),
          [
            ["m1", "basic", 1, 1],
            ["m4", "basic", 1, 1],
            ["m5", "basic", 1, 1],
          ],
        );
        assert.doesNotMatch(membershipsCsv(memberships), /kraj|isti[cč]e|uplat/i);

        const statistics = await readAdminStatisticsRows(client, 7);
        assert.equal(statistics.registrations.length, 7);
        assert.equal(statistics.registrations.reduce((sum, row) => sum + row.count, 0) >= 5, true);
        assert.deepEqual(statistics.funnel, { views: 45, messageTouches: 4, bookings: 1 });
        assert.deepEqual(statistics.searchByCity, [{ city: "Zenica", views: 9 }]);
        assert.deepEqual(statistics.categories, [{ name: "Auto", views: 45 }]);
        assert.equal(statistics.hours.length, 1);
        assert.equal(statistics.hours[0].hour, 19);
        assert.match(statisticsCsv(statistics), /pregledi_iz_pretrage_po_gradu/);

        const alerts = await readAdminAlertItems(client);
        const ids = alerts.map((item) => item.id);
        assert.ok(ids.includes(`podaci:${b4}`));
        assert.equal(alerts.find((item) => item.id === `podaci:${b4}`)?.template, "mapa");
        assert.ok(ids.some((item) => item.startsWith("ceka:prijava:")));
        assert.ok(ids.includes("email:m3"));
        assert.ok(ids.includes(`pozitivno:najposjeceniji:${b1}`));
        assert.equal(ids.includes(`podaci:${b1}`), false);
        for (const item of alerts)
          assert.doesNotMatch(`${item.title} ${item.detail}`, /uplat|naplat|članarina ističe/i);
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
