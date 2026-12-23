import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";

const baseURL = "https://business-details-ci.ahibizz.invalid";
const password = "Directory-only-fixture-password-713!";
const emails = [
  "owner@business-details-fixture.invalid",
  "member@business-details-fixture.invalid",
  "other@business-details-fixture.invalid",
];

async function outsideTables(pool, schema) {
  return (
    await pool.query(
      "SELECT schemaname, tablename FROM pg_catalog.pg_tables WHERE schemaname !~ '^pg_' AND schemaname <> 'information_schema' AND schemaname <> $1 ORDER BY schemaname, tablename",
      [schema],
    )
  ).rows;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated business details, visibility, CAS, authority and rollback", {
    timeout: 120000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env);
    const suffix = randomBytes(10).toString("hex");
    const schema = `ci_business_details_${suffix}`;
    assert.match(schema, /^ci_business_details_[a-f0-9]{20}$/);
    const applicationName = `business-details-ci-${suffix}`;
    const { Pool } = await import("pg");
    const administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool;
    let created = false;
    const originalFetch = globalThis.fetch;
    let outboundAttempts = 0;
    try {
      assert.deepEqual(
        (await administration.query("SELECT current_database() AS db, current_user AS role")).rows,
        [{ db: "ahibizz_ci", role: "ahibizz_ci" }],
      );
      assert.equal(
        (
          await administration.query(
            "SELECT count(*)::integer AS n FROM pg_namespace WHERE nspname = $1",
            [schema],
          )
        ).rows[0].n,
        0,
      );
      const outside = await outsideTables(administration, schema);
      await administration.query(`CREATE SCHEMA "${schema}"`);
      created = true;
      pool = new Pool({
        ...configuration,
        options: `-c search_path=${schema}`,
        application_name: applicationName,
      });
      pool.on("error", () => {});
      assert.equal((await pool.query("SELECT current_schema() AS name")).rows[0].name, schema);
      const migrations = await loadMigrations();
      assert.ok(migrations.some((row) => row.version === "0011_business_details.sql"));
      // The live database holds add-ons (0108) when 0121 adds its check on quantity, and mail that
      // gave up after twelve tries when 0132 allows forty: they are written before 0121 runs, as an
      // empty database would show neither a check that refuses them nor old mail that sets off.
      const before = migrations.findIndex((row) => row.version.startsWith("0121_"));
      assert.ok(before > 0);
      await runMigrations({ pool, migrations: migrations.slice(0, before) });
      const earlier = await pool.connect();
      try {
        await earlier.query("BEGIN");
        // No business exists yet; the row only has to stand in the table.
        await earlier.query("SET LOCAL session_replication_role=replica");
        await earlier.query(
          `INSERT INTO business_offer_item(id,business_id,kind,name,description,price_minor,price_unit)
           VALUES(gen_random_uuid(),gen_random_uuid(),'addon','Dječija sjedalica',
             'Sjedalica za dijete do četiri godine.',500,'day')`,
        );
        await earlier.query(
          `INSERT INTO account_approval_email(user_id,decision_id,failures)
             VALUES('gave-up',gen_random_uuid(),12),('trying',gen_random_uuid(),3);
           INSERT INTO moderation_mail(id,kind,recipient_user_id,warning_id,failures)
             VALUES(gen_random_uuid(),'warning','gave-up',gen_random_uuid(),12)`,
        );
        await earlier.query("COMMIT");
      } finally {
        earlier.release();
      }
      assert.deepEqual(await runMigrations({ pool, migrations }), {
        applied: migrations.slice(before).map((row) => row.version),
      });
      assert.equal((await pool.query("DELETE FROM business_offer_item")).rowCount, 1);
      assert.deepEqual(
        (
          await pool.query(
            `SELECT user_id, failures FROM account_approval_email
             UNION ALL SELECT kind, failures FROM moderation_mail ORDER BY 1`,
          )
        ).rows,
        [
          { user_id: "gave-up", failures: 40 },
          { user_id: "trying", failures: 3 },
          { user_id: "warning", failures: 40 },
        ],
      );
      await pool.query("DELETE FROM account_approval_email; DELETE FROM moderation_mail");
      assert.deepEqual(await runMigrations({ pool, migrations }), { applied: [] });
      for (const table of [
        "auth_user",
        "directory_business",
        "directory_moderation_audit",
        "directory_create_commands",
        "directory_business_details",
      ]) {
        assert.equal(
          (await pool.query(`SELECT count(*)::integer AS n FROM ${table}`)).rows[0].n,
          0,
        );
      }
      globalThis.fetch = async () => {
        outboundAttempts++;
        throw new Error("External HTTP is forbidden in business-details acceptance.");
      };
      const {
        createAuthService,
        createAccountService,
        bootstrapInitialOwner,
        readCurrentAuthUser,
      } = await import("../../src/server/auth/index.ts");
      const { createAuthHttpHandler } = await import("../../src/server/auth-http.ts");
      const captured = new Map();
      const auth = createAuthService({
        pool,
        baseURL,
        production: true,
        secret: `business-details-fixture-${randomBytes(32).toString("hex")}`,
        sendEmail: async (message) => {
          assert.ok(emails.includes(message.to));
          assert.equal(message.kind, "verification");
          assert.equal(new URL(message.url).origin, baseURL);
          assert.equal(captured.has(message.to), false);
          captured.set(message.to, message);
        },
      });
      const authHttp = createAuthHttpHandler({
        auth,
        baseURL,
        readUser: (id) => readCurrentAuthUser(pool, id),
      });
      async function authRequest(method, route, body) {
        const headers = new Headers({
          origin: baseURL,
          "user-agent": "Isolated business-details acceptance",
        });
        if (body !== undefined) headers.set("content-type", "application/json");
        return authHttp(
          new Request(new URL(route, baseURL), {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
          }),
        );
      }
      const actors = [];
      for (const [index, email] of emails.entries()) {
        assert.equal(
          (
            await authRequest("POST", "/api/auth/sign-up/email", {
              name: `Fixture ${index}`,
              email,
              password,
            })
          ).status,
          200,
        );
        const verify = await authRequest("GET", captured.get(email).url);
        assert.ok([200, 302].includes(verify.status));
        if (index === 0) await bootstrapInitialOwner(pool, email);
        else
          assert.equal(
            (
              await pool.query("UPDATE auth_user SET approval = 'approved' WHERE email = $1", [
                email,
              ])
            ).rowCount,
            1,
          );
        const signed = await authRequest("POST", "/api/auth/sign-in/email", { email, password });
        assert.equal(signed.status, 200);
        const cookie = signed.headers
          .getSetCookie()
          .map((line) => line.split(";", 1)[0])
          .join("; ");
        assert.ok(cookie);
        const headers = new Headers({ origin: baseURL, cookie });
        const session = await auth.api.getSession({ headers });
        assert.equal(session.user.email, email);
        actors.push({ headers, user: session.user });
      }
      assert.equal(captured.size, 3);
      assert.equal(
        (await pool.query("SELECT count(*)::integer AS n FROM auth_session")).rows[0].n,
        3,
      );
      const [owner, member, other] = actors;
      const { createDirectoryService, createPublicDirectoryService, DirectoryAccessError } =
        await import("../../src/server/directory/index.ts");
      const { hoursNow } = await import("../../src/lib/business-hours.ts");
      const accounts = createAccountService({ auth, pool });
      const directory = createDirectoryService({
        accounts,
        auth,
        pool,
      });
      const denied = (operation, status, code) =>
        assert.rejects(
          operation,
          (error) =>
            error instanceof DirectoryAccessError &&
            error.status === status &&
            (!code || error.code === code),
        );
      const category = await directory.createCategory(owner.headers, {
        name: "Izolirana usluga",
        slug: "isolated-service",
      });
      const fields = {
        title: "Izolirana djelatnost",
        categoryId: category.id,
        subcategoryId: null,
        description: null,
        contactEmail: null,
        contactPhone: null,
        websiteUrl: null,
        addressLine: null,
        city: null,
        countryCode: null,
        latitude: 44.5384,
        longitude: 18.6671,
      };
      let business = await directory.create(member.headers, fields, randomUUID());
      const publicDirectory = createPublicDirectoryService({ database: pool });
      const value = () => ({
        timezone: "Europe/Sarajevo",
        amenities: ["wifi", "parking"],
        hours: Array.from({ length: 7 }, (_, index) => ({
          weekday: index + 1,
          windows:
            index < 5
              ? [
                  { startMinute: 540, endMinute: 720 },
                  { startMinute: 780, endMinute: 1020 },
                ]
              : [],
        })),
      });
      // What the server stores and shows since 0117: the two lists are always there.
      const full = (details) => ({ breaks: [], closures: [], ...details });
      const snapshot = async () => ({
        business: (
          await pool.query("SELECT to_jsonb(b) AS value FROM directory_business b WHERE id=$1", [
            business.id,
          ])
        ).rows[0].value,
        details: (
          await pool.query(
            "SELECT to_jsonb(d) AS value FROM directory_business_details d WHERE business_id=$1",
            [business.id],
          )
        ).rows,
      });

      await t.test(
        "first-time timezone checks use the exact PostgreSQL catalogue within the interactive deadline",
        async () => {
          const differences = await pool.query(
            `WITH valid AS MATERIALIZED (SELECT DISTINCT name FROM pg_catalog.pg_timezone_names)
           SELECT name FROM ((SELECT name FROM valid EXCEPT SELECT name FROM directory_timezone_names)
               UNION ALL (SELECT name FROM directory_timezone_names EXCEPT SELECT name FROM valid)) missing`,
          );
          assert.deepEqual(differences.rows, []);
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            await client.query("SET LOCAL statement_timeout='200ms'");
            await client.query("UPDATE directory_business SET version=version+1 WHERE id=$1", [
              business.id,
            ]);
            await client.query(
              "INSERT INTO directory_business_details (business_id,timezone,hours,business_version) VALUES($1,'Pacific/Chatham',$2::jsonb,$3)",
              [business.id, JSON.stringify(value().hours), business.version + 1],
            );
          } finally {
            await client.query("ROLLBACK");
            client.release();
          }
        },
      );
      await t.test(
        "new business has unknown hours, no amenities or seeded operational rows",
        async () => {
          assert.equal(business.details, null);
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM directory_business_details"))
              .rows[0].n,
            0,
          );
          business = await directory.publish(member.headers, business.id, {
            expectedVersion: business.version,
          });
          assert.equal(business.status, "pending");
          business = await directory.moderate(owner.headers, business.id, {
            expectedVersion: business.version,
            status: "published",
          });
          assert.equal((await publicDirectory.readPublic(business.id)).details, null);
        },
      );
      await t.test(
        "member detail edits retain the approved public hours and amenities until review",
        async () => {
          const before = business;
          business = await directory.updateDetails(member.headers, business.id, {
            expectedVersion: business.version,
            details: value(),
          });
          assert.equal(business.version, before.version + 1);
          assert.equal(business.status, "published");
          assert.deepEqual(business.editorialRevision.details, full(value()));
          assert.equal((await publicDirectory.readPublic(business.id)).details, null);
          assert.equal((await publicDirectory.listPublic()).items.length, 1);
          assert.equal(
            (
              await directory.updateDetails(member.headers, business.id, {
                expectedVersion: business.version,
                details: value(),
              })
            ).version,
            business.version,
          );
          business = await directory.moderate(owner.headers, business.id, {
            expectedVersion: business.version,
            status: "approve-changes",
          });
          const publicRow = await publicDirectory.readPublic(business.id);
          assert.deepEqual(publicRow.details, full(value()));
          for (const field of [
            "ownerId",
            "status",
            "version",
            "moderationReturn",
            "editorialRevision",
            "pendingMedia",
            "revisionDecision",
            "revisionRejection",
          ])
            assert.equal(field in publicRow, false);
          assert.deepEqual((await publicDirectory.listPublic()).items[0].details, full(value()));
        },
      );
      await t.test(
        "admin details stay live and audit the same global business version",
        async () => {
          const before = business;
          const details = { ...value(), amenities: ["accessible", "card-payment"] };
          business = await directory.updateDetails(owner.headers, business.id, {
            expectedVersion: business.version,
            details,
          });
          assert.equal(business.status, "published");
          assert.equal(business.version, before.version + 1);
          assert.deepEqual((await publicDirectory.readPublic(business.id)).details, full(details));
          assert.equal(
            (
              await pool.query(
                "SELECT count(*)::integer AS n FROM directory_moderation_audit WHERE business_id=$1 AND action='owner-update' AND next_version=$2",
                [business.id, business.version],
              )
            ).rows[0].n,
            1,
          );
        },
      );
      await t.test(
        "open-now uses each public schedule before counting and paging, including midnight and daylight saving",
        async () => {
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            let instant = "2026-11-22T23:00:00Z"; // Monday 00:00 in Sarajevo, Sunday 18:00 in New York.
            const service = createPublicDirectoryService({
              database: client,
              now: () => new Date(instant),
            });
            const schedule = (windows) =>
              Array.from({ length: 7 }, (_, index) => ({
                weekday: index + 1,
                windows: (windows[index + 1] ?? []).map(([startMinute, endMinute]) => ({
                  startMinute,
                  endMinute,
                })),
              }));
            const weekendNight = schedule({ 7: [[1320, 1440]], 1: [[0, 120]] });
            async function seed(label, timezone, hours, status = "published") {
              const id = randomUUID();
              await client.query(
                `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,version,published_at)
              VALUES ($1,$2,$3,$4,'Tuzla',$5,2,CASE WHEN $5='published' THEN now() END)`,
                [id, owner.user.id, `hoursqa ${label}`, category.id, status],
              );
              if (timezone)
                await client.query(
                  `INSERT INTO directory_business_details (business_id,timezone,hours,business_version)
              VALUES($1,$2,$3::jsonb,2)`,
                  [id, timezone, JSON.stringify(hours)],
                );
              return id;
            }
            const ids = [];
            for (let i = 0; i < 21; i++)
              ids.push(await seed("night", "Europe/Sarajevo", weekendNight));
            await seed("night", "America/New_York", weekendNight);
            await seed("closed", "Europe/Sarajevo", schedule({}));
            await seed("unknown", null, null);
            await seed("private", "Europe/Sarajevo", weekendNight, "draft");
            const read = (extra = {}) =>
              service.listPublic({
                city: "Tuzla",
                q: "hoursqa",
                categoryId: category.id,
                openNow: true,
                ...extra,
              });
            const first = await read(),
              second = await read({ page: 2 }),
              absent = await read({ page: 3 });
            assert.equal(first.items.length, 20);
            assert.equal(first.hasMore, true);
            assert.equal(second.items.length, 1);
            assert.equal(second.hasMore, false);
            assert.deepEqual(absent.items, []);
            for (const page of [first, second, absent]) assert.equal(page.total, 21);
            assert.deepEqual(
              [...first.items, ...second.items].map((item) => item.id).sort(),
              ids.sort(),
            );
            assert.equal(first.checkedAt, new Date(instant).toISOString());
            assert.ok(first.items.every((item) => !("openCount" in item) && !("ownerId" in item)));
            assert.equal(
              (await read({ q: "hoursqa unknown", openNow: false })).items[0].details,
              null,
            );
            instant = "2026-11-23T01:00:00Z"; // 02:00 is the exclusive upper boundary.
            assert.equal((await read()).total, 0);
            const folded = await seed("fold", "Europe/Sarajevo", schedule({ 7: [[120, 150]] }));
            for (instant of ["2026-10-25T00:00:00Z", "2026-10-25T01:00:00Z"]) {
              assert.deepEqual(
                (await read({ q: "hoursqa fold" })).items.map((item) => item.id),
                [folded],
              );
            }
            for (instant of ["2026-10-25T01:30:00Z", "2026-03-29T01:00:00Z"]) {
              assert.equal((await read({ q: "hoursqa fold" })).total, 0);
            }
          } finally {
            await client.query("ROLLBACK");
            client.release();
          }
        },
      );
      await t.test(
        "the open-now filter and hoursNow agree on breaks, days off and nights past midnight",
        async () => {
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            let instant;
            const service = createPublicDirectoryService({ database: client, now: () => instant });
            const week = (windows) =>
              Array.from({ length: 7 }, (_, index) => ({
                weekday: index + 1,
                windows: windows(index + 1).map(([startMinute, endMinute]) => ({
                  startMinute,
                  endMinute,
                })),
              }));
            const pause = (weekdays, startMinute, endMinute) => ({
              name: "Pauza",
              weekdays,
              startMinute,
              endMinute,
            });
            const weekend = [{ name: "Praznik", from: "2026-11-21", to: "2026-11-22" }];
            const night = () => [
              [0, 120],
              [1080, 1440],
            ];
            const kept = {
              shop: { hours: week(() => [[480, 1200]]), breaks: [pause([5], 720, 810)] },
              bar: { hours: week(night), closures: weekend },
              // Breaks on both sides of midnight, and two days off that touch.
              late: {
                timezone: "America/New_York",
                hours: week(night),
                breaks: [pause([1, 2, 6, 7], 30, 60), pause([5, 7], 1380, 1440)],
                closures: [
                  { name: "Praznik", from: "2026-11-20", to: "2026-11-20" },
                  { name: "Godišnji", from: "2026-11-21", to: "2026-11-21" },
                ],
              },
              always: { hours: week(() => [[0, 1440]]), closures: weekend },
              // A long morning after an evening to midnight is a day of its own, not its night.
              market: {
                hours: week((day) => (day % 2 ? [[600, 1440]] : [[0, 700]])),
                closures: [{ name: "Praznik", from: "2026-11-20", to: "2026-11-20" }],
              },
            };
            const read = new Map();
            for (const [name, details] of Object.entries(kept)) {
              const id = randomUUID();
              await client.query(
                `INSERT INTO directory_business(id,owner_user_id,title,category_id,city,status,version,published_at,latitude,longitude)
                 VALUES ($1,$2,$3,$4,'Tuzla','published',2,now(),44.5,18.6)`,
                [id, owner.user.id, `agreeqa ${name}`, category.id],
              );
              await client.query(
                `INSERT INTO directory_business_details(business_id,timezone,hours,business_version,breaks,closures)
                 VALUES($1,$2,$3::jsonb,2,$4::jsonb,$5::jsonb)`,
                [
                  id,
                  details.timezone ?? "Europe/Sarajevo",
                  JSON.stringify(details.hours),
                  JSON.stringify(details.breaks ?? []),
                  JSON.stringify(details.closures ?? []),
                ],
              );
              // What a client gets is enough to say the same as the server.
              read.set(name, (await service.readPublic(id)).details);
              const pin = (await service.mapPins()).find((item) => item.id === id);
              assert.deepEqual(pin.details, read.get(name));
            }
            const filtered = async (at) => {
              instant = new Date(at);
              const { items } = await service.listPublic({ q: "agreeqa", openNow: true });
              return items.map((item) => item.title.split(" ")[1]).sort();
            };
            const shown = (at) =>
              [...read.keys()].filter((name) => hoursNow(read.get(name), new Date(at)).open).sort();
            for (const [at, expected] of [
              ["2026-11-20T11:59+01:00", ["always", "shop"]],
              ["2026-11-20T12:00+01:00", ["always"]],
              ["2026-11-20T13:30+01:00", ["always", "shop"]],
              ["2026-11-20T23:59+01:00", ["always", "bar"]],
              // Saturday is a day off, also for what is left of Friday's night.
              ["2026-11-21T00:30+01:00", ["market"]],
              ["2026-11-22T23:30+01:00", ["market"]],
              // Sunday's night would have begun on a day off; New York still has its Sunday.
              ["2026-11-23T00:30+01:00", ["always", "late"]],
              ["2026-11-30T00:30+01:00", ["always", "bar", "late"]],
            ]) {
              assert.deepEqual(await filtered(at), expected, at);
              assert.deepEqual(shown(at), expected, at);
            }
            const from = Date.parse("2026-11-19T00:00Z");
            for (let at = from; at < from + 6 * 86_400_000; at += 1_800_000)
              assert.deepEqual(await filtered(at), shown(at), new Date(at).toISOString());
          } finally {
            await client.query("ROLLBACK");
            client.release();
          }
        },
      );
      await t.test(
        "unrelated user, changed actor, suspended owner and revoked session cannot access details",
        async () => {
          await denied(() => directory.readDetails(other.headers, business.id), 404);
          await denied(
            () =>
              directory.updateDetails(other.headers, business.id, {
                expectedVersion: business.version,
                details: value(),
              }),
            404,
          );
          const mismatched = new Headers(member.headers);
          mismatched.set("X-AhiBizz-Account-ID", other.user.id);
          await denied(
            () => directory.readDetails(mismatched, business.id),
            401,
            "ACCOUNT_IDENTITY_CHANGED",
          );
          await pool.query("UPDATE auth_user SET approval='suspended' WHERE id=$1", [
            member.user.id,
          ]);
          await denied(() => directory.readDetails(member.headers, business.id), 403);
          await denied(() => publicDirectory.readPublic(business.id), 404);
          await pool.query("UPDATE auth_user SET approval='approved' WHERE id=$1", [
            member.user.id,
          ]);
        },
      );
      await t.test(
        "two concurrent writes have one CAS winner and base edit cannot overwrite it",
        async () => {
          const before = business;
          const results = await Promise.allSettled(
            [value(), { ...value(), amenities: [] }].map((details) =>
              directory.updateDetails(owner.headers, business.id, {
                expectedVersion: before.version,
                details,
              }),
            ),
          );
          assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
          const failure = results.find((result) => result.status === "rejected");
          assert.equal(failure.reason.code, "VERSION_CONFLICT");
          business = results.find((result) => result.status === "fulfilled").value;
          await denied(
            () =>
              directory.update(owner.headers, business.id, {
                expectedVersion: before.version,
                title: "Stale base update",
              }),
            409,
            "VERSION_CONFLICT",
          );
          assert.equal(
            (await directory.readDetails(owner.headers, business.id)).title,
            fields.title,
          );
          assert.equal(
            (
              await pool.query(
                "SELECT business_version FROM directory_business_details WHERE business_id=$1",
                [business.id],
              )
            ).rows[0].business_version,
            business.version,
          );
        },
      );
      await t.test(
        "breaks and days off are optional, bounded, kept by an older client and reviewed like hours",
        async () => {
          const live = { ...value(), amenities: ["accessible", "card-payment"] };
          const pause = { name: "Džuma namaz", weekdays: [5], startMinute: 720, endMinute: 810 };
          const bajram = { name: "Ramazanski bajram", from: "2090-03-10", to: "2090-03-12" };
          const shown = async () => (await publicDirectory.readPublic(business.id)).details;
          const save = async (actor, details) => {
            business = await directory.updateDetails(actor.headers, business.id, {
              expectedVersion: business.version,
              details,
            });
          };
          const before = await snapshot();
          for (const details of [
            { ...live, breaks: Array.from({ length: 11 }, () => pause) },
            { ...live, breaks: [{ ...pause, weekdays: [] }] },
            { ...live, breaks: [{ ...pause, name: "x".repeat(41) }] },
            { ...live, breaks: [{ ...pause, startMinute: 810, endMinute: 720 }] },
            { ...live, closures: Array.from({ length: 31 }, () => bajram) },
            { ...live, closures: [{ ...bajram, to: "2090-03-09" }] },
            { ...live, closures: [{ ...bajram, from: "2090-02-30" }] },
            { ...live, closures: [{ ...bajram, reason: "x" }] },
          ])
            await denied(
              () =>
                directory.updateDetails(owner.headers, business.id, {
                  expectedVersion: business.version,
                  details,
                }),
              400,
              "INVALID_BUSINESS_DETAILS",
            );
          assert.deepEqual(await snapshot(), before);
          // The administration's save is live; a day off already past is not stored.
          await save(owner, {
            ...live,
            breaks: [pause],
            closures: [bajram, { name: "Prošli praznik", from: "2020-01-01", to: "2020-01-02" }],
          });
          assert.deepEqual(await shown(), { ...live, breaks: [pause], closures: [bajram] });
          // A client that knows only three keys changes them and keeps the rest.
          await save(owner, { ...live, amenities: ["wifi"] });
          assert.deepEqual(await shown(), {
            ...live,
            amenities: ["wifi"],
            breaks: [pause],
            closures: [bajram],
          });
          // The owner's own change waits for review, as her hours do.
          await save(member, { ...live, breaks: [], closures: [bajram] });
          assert.deepEqual(business.editorialRevision.details, {
            ...live,
            breaks: [],
            closures: [bajram],
          });
          assert.deepEqual((await shown()).breaks, [pause]);
          business = await directory.moderate(owner.headers, business.id, {
            expectedVersion: business.version,
            status: "approve-changes",
          });
          assert.deepEqual(await shown(), { ...live, breaks: [], closures: [bajram] });
          await save(owner, { ...live, closures: [] });
          assert.deepEqual(await shown(), full(live));
        },
      );
      await t.test("invalid details leave both core and sidecar unchanged", async () => {
        const before = await snapshot();
        for (const details of [
          { ...value(), amenities: ["fake"] },
          { ...value(), timezone: "Wrong/Zone" },
          { ...value(), hours: [] },
        ])
          await denied(
            () =>
              directory.updateDetails(owner.headers, business.id, {
                expectedVersion: business.version,
                details,
              }),
            400,
            "INVALID_BUSINESS_DETAILS",
          );
        assert.deepEqual(await snapshot(), before);
      });
      await t.test("sidecar database failure rolls the core status and version back", async () => {
        const before = await snapshot();
        await pool.query(
          "CREATE FUNCTION reject_details_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture_rejected'; END; $$",
        );
        await pool.query(
          "CREATE TRIGGER reject_details_fixture BEFORE INSERT OR UPDATE ON directory_business_details FOR EACH ROW EXECUTE FUNCTION reject_details_fixture()",
        );
        try {
          await denied(
            () =>
              directory.updateDetails(owner.headers, business.id, {
                expectedVersion: business.version,
                details: { ...value(), amenities: ["wifi", "family"] },
              }),
            503,
          );
          assert.deepEqual(await snapshot(), before);
        } finally {
          await pool.query("DROP TRIGGER reject_details_fixture ON directory_business_details");
          await pool.query("DROP FUNCTION reject_details_fixture()");
        }
      });
      await t.test(
        "database independently rejects invalid hours, amenities, timezone and stale sidecar version",
        async () => {
          const direct = async (timezone, hours, amenities, increment = true) => {
            const client = await pool.connect();
            try {
              await client.query("BEGIN");
              if (increment)
                await client.query("UPDATE directory_business SET version=version+1 WHERE id=$1", [
                  business.id,
                ]);
              await client.query(
                "UPDATE directory_business_details SET timezone=$2,hours=$3::jsonb,amenities=$4,business_version=$5 WHERE business_id=$1",
                [
                  business.id,
                  timezone,
                  JSON.stringify(hours),
                  amenities,
                  increment ? business.version + 1 : business.version,
                ],
              );
            } finally {
              await client.query("ROLLBACK");
              client.release();
            }
          };
          const before = await snapshot();
          for (const args of [
            ["Europe/Sarajevo", [], []],
            ["Wrong/Zone", value().hours, []],
            ["Europe/Sarajevo", value().hours, ["fake"]],
            ["Europe/Sarajevo", value().hours, ["wifi", "wifi"]],
            [null, value().hours, []],
            ["Europe/Sarajevo", value().hours, [], false],
          ])
            await assert.rejects(
              () => direct(...args),
              (error) => error.code === "23514",
            );
          const overlap = value();
          overlap.hours[0].windows = [
            { startMinute: 600, endMinute: 800 },
            { startMinute: 700, endMinute: 900 },
          ];
          await assert.rejects(
            () => direct(overlap.timezone, overlap.hours, []),
            (error) => error.code === "23514",
          );
          assert.deepEqual(await snapshot(), before);
        },
      );
      await t.test(
        "HTTP requires same-origin actor and hides unrelated business existence",
        async () => {
          const { createBusinessDetailsHttpHandler } = await import(
            "../../src/server/business-details-http.ts"
          );
          const handler = createBusinessDetailsHttpHandler({ service: directory, baseURL });
          const send = (actor, expected, origin = baseURL) =>
            handler(
              new Request(`${baseURL}/api/business-details/mine/${business.id}`, {
                headers: {
                  cookie: actor.headers.get("cookie"),
                  origin,
                  "X-AhiBizz-Account-ID": expected,
                },
              }),
            );
          assert.equal((await send(member, member.user.id)).status, 200);
          assert.equal((await send(member, other.user.id)).status, 401);
          assert.equal((await send(other, other.user.id)).status, 404);
          assert.equal((await send(member, member.user.id, "https://foreign.invalid")).status, 403);
        },
      );
      await t.test("authority is rechecked after waiting on the actor row lock", async () => {
        const before = await snapshot(),
          blocker = await pool.connect();
        let waiting;
        try {
          await blocker.query("BEGIN");
          await blocker.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [member.user.id]);
          waiting = directory.updateDetails(member.headers, business.id, {
            expectedVersion: business.version,
            details: value(),
          });
          const observed = waiting.catch(() => {});
          let blocked = false;
          for (let i = 0; i < 80; i++) {
            if (
              (
                await pool.query(
                  "SELECT count(*)::integer AS n FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'",
                  [applicationName],
                )
              ).rows[0].n > 0
            ) {
              blocked = true;
              break;
            }
            await delay(10);
          }
          assert.equal(blocked, true);
          await blocker.query("UPDATE auth_user SET approval='suspended' WHERE id=$1", [
            member.user.id,
          ]);
          await blocker.query("COMMIT");
          await denied(() => waiting, 403, "ACCOUNT_SUSPENDED");
          await observed;
          assert.deepEqual(await snapshot(), before);
        } finally {
          await blocker.query("ROLLBACK");
          blocker.release();
          await pool.query("UPDATE auth_user SET approval='approved' WHERE id=$1", [
            member.user.id,
          ]);
        }
      });
      await t.test(
        "clearing hours restores unknown; archive prevents edits and public access",
        async () => {
          business = await directory.updateDetails(owner.headers, business.id, {
            expectedVersion: business.version,
            details: { timezone: null, hours: null, amenities: ["family"] },
          });
          assert.deepEqual((await publicDirectory.readPublic(business.id)).details, {
            timezone: null,
            hours: null,
            amenities: ["family"],
            breaks: [],
            closures: [],
          });
          business = await directory.archive(owner.headers, business.id, {
            expectedVersion: business.version,
          });
          await denied(
            () =>
              directory.updateDetails(owner.headers, business.id, {
                expectedVersion: business.version,
                details: value(),
              }),
            409,
            "BUSINESS_ARCHIVED",
          );
          await denied(() => publicDirectory.readPublic(business.id), 404);
          const signed = await auth.api.getSession({ headers: member.headers });
          await pool.query("DELETE FROM auth_session WHERE id=$1", [signed.session.id]);
          await denied(() => directory.readDetails(member.headers, business.id), 401);
        },
      );
      assert.equal(outboundAttempts, 0);
      assert.deepEqual(await outsideTables(administration, schema), outside);
    } finally {
      globalThis.fetch = originalFetch;
      try {
        if (pool) await pool.end();
        if (created) {
          assert.equal(
            (
              await administration.query(
                "SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname=$1",
                [schema],
              )
            ).rows[0]?.owner,
            "ahibizz_ci",
          );
          await administration.query(`DROP SCHEMA "${schema}" CASCADE`);
          assert.equal(
            (
              await administration.query(
                "SELECT count(*)::integer AS n FROM pg_namespace WHERE nspname=$1",
                [schema],
              )
            ).rows[0].n,
            0,
          );
        }
      } finally {
        await administration.end();
      }
    }
  });
}
