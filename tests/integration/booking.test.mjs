import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { sendBookingMail } from "../../src/server/booking-mail.ts";
import { readNextAppointment } from "../../src/server/customer-next-appointment.ts";
import { migrationVersions } from "../migration-versions.mjs";
import { testAccountHome } from "./account-home-cases.mjs";
import { testBusinessToday } from "./business-today-cases.mjs";
import { integrationConfiguration } from "./postgres.test.mjs";
import { testVehicleRentals } from "./rental-cases.mjs";
import { testRequestLimits } from "./request-limit-cases.mjs";
import { testAccommodation } from "./stay-cases.mjs";

const baseURL = "https://booking-ci.ahibizz.invalid";
const password = "Booking-fixture-only-password-294!";
const emails = [
  "operator@booking-fixture.invalid",
  "professional@booking-fixture.invalid",
  "customer@booking-fixture.invalid",
  "other@booking-fixture.invalid",
  "pagination@booking-fixture.invalid",
];
const bookingTables = [
  "booking_settings",
  "booking_service",
  "booking_staff",
  "booking_entry",
  "booking_create_commands",
  "booking_completion_credit",
  "booking_entry_event",
];

async function outsideTables(pool, schema) {
  return (
    await pool.query(
      "SELECT schemaname, tablename FROM pg_catalog.pg_tables WHERE schemaname !~ '^pg_' AND schemaname <> 'information_schema' AND schemaname <> $1 ORDER BY schemaname, tablename",
      [schema],
    )
  ).rows;
}

async function waitForLockWaiters(pool, applicationName, minimum = 2) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const count = (
      await pool.query(
        "SELECT count(*)::integer AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name = $1 AND wait_event_type = 'Lock'",
        [applicationName],
      )
    ).rows[0].n;
    if (count >= minimum) return;
    await delay(10);
  }
  throw new Error("Booking requests must reach the held authority lock.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated booking, concurrent holds, cancellation and completion", {
    timeout: 120000,
  }, async (t) => {
    // No DATABASE_URL, PG* default or production host can enter this fixture.
    const configuration = integrationConfiguration(process.env);
    const suffix = randomBytes(10).toString("hex"),
      schema = `ci_booking_${suffix}`;
    const applicationName = `booking-ci-${suffix}`;
    assert.match(schema, /^ci_booking_[a-f0-9]{20}$/);
    const { Pool } = await import("pg");
    const administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool,
      created = false;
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
        max: 5,
        options: `-c search_path=${schema}`,
        application_name: applicationName,
      });
      pool.on("error", () => {});
      assert.equal((await pool.query("SELECT current_schema() AS name")).rows[0].name, schema);
      const migrations = await loadMigrations();
      assert.deepEqual(
        migrations.map((row) => row.version),
        migrationVersions,
      );
      assert.deepEqual(await runMigrations({ pool, migrations }), {
        applied: migrations.map((row) => row.version),
      });
      assert.deepEqual(await runMigrations({ pool, migrations }), { applied: [] });
      for (const table of ["auth_user", "directory_business", ...bookingTables])
        assert.equal(
          (await pool.query(`SELECT count(*)::integer AS n FROM ${table}`)).rows[0].n,
          0,
        );
      globalThis.fetch = async () => {
        outboundAttempts++;
        throw new Error("Outbound HTTP is forbidden in booking acceptance.");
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
        secret: `booking-fixture-${randomBytes(32).toString("hex")}`,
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
      const accounts = createAccountService({ auth, pool });
      async function authRequest(method, route, body) {
        const headers = new Headers({
          origin: baseURL,
          "user-agent": "Isolated booking acceptance",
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
      async function refreshSession(actor) {
        const signed = await authRequest("POST", "/api/auth/sign-in/email", {
          email: actor.user.email,
          password,
        });
        assert.equal(signed.status, 200);
        const cookie = signed.headers
          .getSetCookie()
          .map((line) => line.split(";", 1)[0])
          .join("; ");
        assert.ok(cookie);
        actor.headers = new Headers({ origin: baseURL, cookie });
        const session = await auth.api.getSession({
          headers: actor.headers,
          query: { disableCookieCache: true, disableRefresh: true },
        });
        assert.equal(session.user.id, actor.user.id);
      }
      const actors = [];
      for (const [index, email] of emails.entries()) {
        assert.equal(
          (
            await authRequest("POST", "/api/auth/sign-up/email", {
              name: `Booking fixture ${index}`,
              email,
              password,
            })
          ).status,
          200,
        );
        assert.ok([200, 302].includes((await authRequest("GET", captured.get(email).url)).status));
        // A sign-up is approved at once (2026-12-06). These fixtures stand for accounts that still
        // wait, so the administration's queue and its decision are exercised as before.
        if (index > 0)
          await pool.query("UPDATE auth_user SET approval='pending' WHERE email=$1", [email]);
        if (index === 0) await bootstrapInitialOwner(pool, email);
        else {
          const pending = (await accounts.listPending(actors[0].headers)).accounts.find(
            (row) => row.email === email,
          );
          assert.ok(pending);
          assert.equal(
            (
              await accounts.decide(actors[0].headers, pending.id, {
                approval: "approved",
                expected: "pending",
              })
            ).approval,
            "approved",
          );
        }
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
      assert.equal(captured.size, emails.length);
      const [operator, professional, customer, other, paginationCustomer] = actors;
      assert.equal(
        professional.user.role,
        "member",
        "An ordinary business owner must not require platform-owner privileges.",
      );
      const { createDirectoryService } = await import("../../src/server/directory/index.ts");
      const directory = createDirectoryService({ accounts, auth, pool });
      const category = await directory.createCategory(operator.headers, {
        name: "Booking fixture",
        slug: "booking-fixture",
        parentId: null,
      });
      let business = await directory.create(
        professional.headers,
        {
          title: "Booking acceptance fixture",
          categoryId: category.id,
          subcategoryId: null,
          description: "Synthetic business for isolated PostgreSQL booking tests only.",
          contactEmail: "business@booking-fixture.invalid",
          contactPhone: "+38761123456",
          websiteUrl: "https://booking-fixture.invalid",
          addressLine: "Fixture Street 12",
          city: "Tuzla",
          countryCode: "BA",
          latitude: 0,
          longitude: 0,
        },
        randomUUID(),
      );
      business = await directory.publish(professional.headers, business.id, {
        expectedVersion: business.version,
      });
      assert.equal(business.status, "pending");
      business = await directory.moderate(operator.headers, business.id, {
        expectedVersion: business.version,
        status: "published",
      });
      const { createBookingService } = await import("../../src/server/booking/index.ts");
      const { createBookingHttpHandler } = await import("../../src/server/booking-http.ts");
      let clock = new Date("2030-01-06T12:00:00.000Z");
      const service = createBookingService({ accounts, auth, pool, now: () => new Date(clock) });
      const http = createBookingHttpHandler({ service, baseURL });
      async function request(
        method,
        route,
        {
          actor,
          body,
          key,
          origin = baseURL,
          contentType = "application/json",
          handler = http,
          expectedAccountId,
        } = {},
      ) {
        const headers = new Headers(actor?.headers);
        headers.set("origin", origin);
        if (body !== undefined) headers.set("content-type", contentType);
        if (key) headers.set("idempotency-key", key);
        if (expectedAccountId !== undefined) headers.set("X-AhiBizz-Account-ID", expectedAccountId);
        const response = await handler(
          new Request(new URL(`/api/booking${route}`, baseURL), {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
          }),
        );
        assert.equal(response.headers.get("cache-control"), "no-store");
        return { status: response.status, data: await response.json() };
      }
      const publicPath = `/businesses/${business.id}`,
        ownerPath = `/mine/businesses/${business.id}`;
      const windows = Array.from({ length: 7 }, (_, index) => ({
        weekday: index + 1,
        startMinute: 540,
        endMinute: 1020,
      }));
      const settingsInput = (settings, patch = {}) => ({
        expectedVersion: settings.version,
        enabled: settings.enabled,
        timezone: settings.timezone,
        windows: settings.windows,
        services: settings.services.map((row) => ({
          id: row.id,
          name: row.name,
          durationMinutes: row.durationMinutes,
          priceMinor: row.priceMinor,
          active: row.active,
        })),
        ...patch,
      });
      const count = async (table) =>
        (await pool.query(`SELECT count(*)::integer AS n FROM ${table}`)).rows[0].n;
      const bookingSnapshot = async () => {
        const snapshot = {};
        for (const table of bookingTables) {
          snapshot[table] = (
            await pool.query(
              `SELECT to_jsonb(item) AS value FROM ${table} item ORDER BY to_jsonb(item)::text`,
            )
          ).rows;
        }
        return snapshot;
      };
      async function invalidateAfterPreflight(actor, run, invalidation = "revoke") {
        const session = await auth.api.getSession({
          headers: actor.headers,
          query: { disableCookieCache: true, disableRefresh: true },
        });
        assert.equal(session.user.id, actor.user.id);
        const before = await bookingSnapshot();
        // Freeze only the approved account projection in the session-row-lock case.
        // AuthService still checks the actual signed session with refresh disabled.
        const approved =
          invalidation === "expire-session-lock" ? await accounts.read(actor.headers) : null;
        const guardedHttp = approved
          ? createBookingHttpHandler({
              service: createBookingService({
                accounts: { ...accounts, read: async () => approved },
                auth,
                pool,
                now: () => new Date(clock),
              }),
              baseURL,
            })
          : http;
        const locker = await pool.connect();
        let pending;
        try {
          await locker.query("BEGIN");
          if (invalidation === "expire-session-lock") {
            await pool.query(
              `UPDATE auth_session SET "expiresAt"=clock_timestamp()+interval '500 milliseconds' WHERE id=$1`,
              [session.session.id],
            );
            await locker.query("SELECT id FROM auth_session WHERE id=$1 FOR UPDATE", [
              session.session.id,
            ]);
          } else {
            await locker.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [actor.user.id]);
          }
          pending = run(guardedHttp);
          // Reaching a transaction lock proves signed-session preflight has already succeeded.
          await waitForLockWaiters(pool, applicationName, 1);
          if (invalidation === "expire-session-lock") {
            const expiry = (
              await pool.query(
                `SELECT "expiresAt", "expiresAt">(SELECT xact_start FROM pg_stat_activity WHERE datname=current_database() AND application_name=$2 AND wait_event_type='Lock') AS after_transaction_start FROM auth_session WHERE id=$1`,
                [session.session.id, applicationName],
              )
            ).rows[0];
            assert.equal(expiry.after_transaction_start, true);
            // Keep the tuple unchanged; only actual clock expiry occurs during its row-lock wait.
            await pool.query(
              "SELECT pg_sleep(greatest(0,extract(epoch from ($1::timestamptz-clock_timestamp())))+0.03)",
              [expiry.expiresAt],
            );
          } else if (invalidation === "expire") {
            const waiting = (
              await pool.query(
                "SELECT xact_start FROM pg_stat_activity WHERE datname=current_database() AND application_name=$1 AND wait_event_type='Lock'",
                [applicationName],
              )
            ).rows;
            assert.equal(waiting.length, 1);
            const expired = await pool.query(
              'UPDATE auth_session SET "expiresAt"=clock_timestamp() WHERE id=$1 AND "userId"=$2 AND token=$3 RETURNING "expiresAt">$4::timestamptz AS after_transaction_start',
              [session.session.id, actor.user.id, session.session.token, waiting[0].xact_start],
            );
            assert.equal(expired.rowCount, 1);
            assert.equal(expired.rows[0].after_transaction_start, true);
          } else {
            const revoked = await pool.query(
              'DELETE FROM auth_session WHERE id=$1 AND "userId"=$2 AND token=$3',
              [session.session.id, actor.user.id, session.session.token],
            );
            assert.equal(revoked.rowCount, 1);
          }
        } finally {
          await locker.query("ROLLBACK");
          locker.release();
        }
        const denied = await pending;
        assert.equal(denied.status, 401);
        assert.equal(denied.data.code, "AUTHENTICATION_REQUIRED");
        assert.deepEqual(
          await bookingSnapshot(),
          before,
          "A session invalidated after preflight must not change entries, settings, services, commands, audit or credits.",
        );
      }
      const events = async (id) =>
        (
          await pool.query(
            "SELECT actor_user_id,action,previous_status,next_status,previous_version,next_version FROM booking_entry_event WHERE entry_id=$1 ORDER BY next_version",
            [id],
          )
        ).rows;
      const action = (actor, entry, next, expectedVersion = entry.version) =>
        request("POST", `/entries/${entry.id}/action`, {
          actor,
          body: { action: next, expectedVersion },
        });
      let settings, serviceId, otherServiceId, winner, winnerActor, winnerKey, winnerBody;
      const quote = (serviceId, startsAt, configurationVersion = settings.version) => ({
        serviceId,
        startsAt,
        configurationVersion,
      });

      await t.test(
        "booking defaults disabled and writes enforce authority, origin, closed input and settings CAS",
        async () => {
          assert.equal((await request("GET", `${ownerPath}/settings`)).status, 401);
          assert.ok(
            [403, 404].includes(
              (await request("GET", `${ownerPath}/settings`, { actor: customer })).status,
            ),
          );
          const disabled = await request("GET", publicPath);
          assert.equal(disabled.status, 200);
          assert.equal(disabled.data.booking.enabled, false);
          settings = (await request("GET", `${ownerPath}/settings`, { actor: professional })).data
            .settings;
          assert.equal(settings.version, 0);
          assert.equal(await count("booking_settings"), 0);
          const body = {
            expectedVersion: 0,
            enabled: true,
            timezone: "Europe/Sarajevo",
            windows,
            services: [
              { name: "Fixture service", durationMinutes: 30, priceMinor: 4250, active: true },
              {
                name: "Other fixture service",
                durationMinutes: 30,
                priceMinor: 2500,
                active: true,
              },
            ],
          };
          assert.equal(
            (
              await request("PATCH", `${ownerPath}/settings`, {
                actor: professional,
                body,
                origin: "https://other.invalid",
              })
            ).status,
            403,
          );
          assert.equal(
            (
              await request("PATCH", `${ownerPath}/settings`, {
                actor: professional,
                body,
                contentType: "text/plain",
              })
            ).status,
            415,
          );
          assert.equal(
            (
              await request("PATCH", `${ownerPath}/settings`, {
                actor: professional,
                body: { ...body, ownerId: customer.user.id },
              })
            ).status,
            400,
          );
          assert.equal(
            (
              await request("PATCH", `${ownerPath}/settings`, {
                actor: professional,
                body: { ...body, note: "x".repeat(17000) },
              })
            ).status,
            413,
          );
          assert.equal(
            (
              await request("PATCH", `${ownerPath}/settings`, {
                actor: professional,
                body: { ...body, timezone: "Not/AZone" },
              })
            ).status,
            400,
          );
          const saved = await request("PATCH", `${ownerPath}/settings`, {
            actor: professional,
            body,
          });
          assert.equal(saved.status, 200);
          settings = saved.data.settings;
          assert.equal(settings.version, 1);
          [serviceId, otherServiceId] = settings.services.map((row) => row.id);
          assert.equal(
            (await request("PATCH", `${ownerPath}/settings`, { actor: professional, body })).status,
            409,
          );
          assert.equal(
            (
              await request(
                "GET",
                `${publicPath}/slots?serviceId=${serviceId}&date=2030-01-07&customerId=x`,
              )
            ).status,
            400,
          );
          const failedSave = await request("PATCH", `${ownerPath}/settings`, {
            actor: professional,
            body: settingsInput(settings, {
              services: [
                { ...settings.services[0], priceMinor: 1 },
                { ...settings.services[1], id: randomUUID() },
              ],
            }),
          });
          assert.ok([400, 409].includes(failedSave.status));
          assert.deepEqual(
            (await request("GET", `${ownerPath}/settings`, { actor: professional })).data.settings,
            settings,
          );
        },
      );

      await t.test(
        "two concurrent customers and different services cannot hold the same business interval",
        async () => {
          const initial = await request(
            "GET",
            `${publicPath}/slots?serviceId=${serviceId}&date=2030-01-07`,
          );
          assert.equal(initial.status, 200);
          assert.equal(initial.data.timezone, "Europe/Sarajevo");
          assert.equal(initial.data.slots[0].startsAt, "2030-01-07T08:00:00.000Z");
          assert.equal(initial.data.configurationVersion, settings.version);
          const bodies = [serviceId, otherServiceId].map((id) =>
            quote(id, initial.data.slots[0].startsAt, initial.data.configurationVersion),
          );
          const keys = [randomUUID(), randomUUID()];
          const locker = await pool.connect();
          let pending;
          try {
            await locker.query("BEGIN");
            await locker.query("SELECT id FROM directory_business WHERE id = $1 FOR UPDATE", [
              business.id,
            ]);
            pending = Promise.all(
              [customer, other].map((actor, index) =>
                request("POST", `${publicPath}/requests`, {
                  actor,
                  body: bodies[index],
                  key: keys[index],
                }),
              ),
            );
            await waitForLockWaiters(pool, applicationName);
          } finally {
            await locker.query("ROLLBACK");
            locker.release();
          }
          const results = await pending;
          assert.deepEqual(results.map((row) => row.status).sort(), [201, 409]);
          const index = results.findIndex((row) => row.status === 201);
          winner = results[index].data.entry;
          winnerActor = [customer, other][index];
          winnerKey = keys[index];
          winnerBody = bodies[index];
          assert.equal(winner.status, "requested");
          assert.equal(winner.kind, "customer");
          const nextAppointment = await readNextAppointment(
            pool,
            winnerActor.user.id,
            new Date(winner.startsAt),
          );
          assert.equal(nextAppointment.id, winner.id);
          assert.equal(nextAppointment.kind, "service");
          assert.equal(nextAppointment.status, "requested");
          assert.equal(
            await readNextAppointment(pool, professional.user.id, new Date(winner.startsAt)),
            null,
          );
          assert.equal(winner.timezone, "Europe/Sarajevo");
          assert.equal(await count("booking_entry"), 1);
          assert.equal(await count("booking_create_commands"), 1);
          assert.deepEqual(await events(winner.id), [
            {
              actor_user_id: winnerActor.user.id,
              action: "create",
              previous_status: null,
              next_status: "requested",
              previous_version: 0,
              next_version: 1,
            },
          ]);
          assert.equal(await count("booking_completion_credit"), 0);
          const held = await request(
            "GET",
            `${publicPath}/slots?serviceId=${serviceId}&date=2030-01-07`,
          );
          assert.equal(
            held.data.slots.some((slot) => slot.startsAt === winner.startsAt),
            false,
            "Requested entries already occupy the slot.",
          );
          await assert.rejects(
            pool.query(
              `INSERT INTO booking_entry
          (id,business_id,business_owner_user_id,business_title,customer_user_id,created_by_user_id,kind,status,service_id,service_name,duration_minutes,price_minor,timezone,starts_at,ends_at)
          SELECT $1,business_id,business_owner_user_id,business_title,customer_user_id,created_by_user_id,kind,status,service_id,service_name,duration_minutes,price_minor,timezone,starts_at,ends_at FROM booking_entry WHERE id=$2`,
              [randomUUID(), winner.id],
            ),
            (error) => error.code === "23P01",
          );
          assert.equal(
            await count("booking_entry"),
            1,
            "The actual database guard must reject an overlapping direct insertion too.",
          );
        },
      );

      await t.test(
        "expected booking actor binds every private read, write and historical receipt to the signed account",
        async () => {
          const before = await bookingSnapshot();
          const expectedAccountId = operator.user.id;
          const commands = [
            ["GET", "/mine", { actor: winnerActor }],
            ["GET", `${ownerPath}/settings`, { actor: professional }],
            [
              "GET",
              `${ownerPath}/calendar?from=2030-01-07T00:00:00.000Z&to=2030-01-08T00:00:00.000Z`,
              { actor: professional },
            ],
            [
              "PATCH",
              `${ownerPath}/settings`,
              { actor: professional, body: settingsInput(settings) },
            ],
            [
              "POST",
              `${ownerPath}/entries`,
              {
                actor: professional,
                key: randomUUID(),
                body: {
                  kind: "block",
                  startsAt: "2030-01-20T08:00:00.000Z",
                  endsAt: "2030-01-20T09:00:00.000Z",
                  configurationVersion: settings.version,
                },
              },
            ],
            [
              "POST",
              `${publicPath}/requests`,
              {
                actor: customer,
                key: randomUUID(),
                body: quote(serviceId, "2030-01-20T10:00:00.000Z"),
              },
            ],
            [
              "POST",
              `/entries/${winner.id}/action`,
              { actor: professional, body: { action: "approve", expectedVersion: winner.version } },
            ],
            [
              "POST",
              `${publicPath}/requests`,
              { actor: winnerActor, body: winnerBody, key: winnerKey },
            ],
          ];
          for (const [method, route, options] of commands) {
            const response = await request(method, route, { ...options, expectedAccountId });
            assert.equal(response.status, 401, `${method} ${route}`);
            assert.equal(response.data.code, "ACCOUNT_IDENTITY_CHANGED");
          }
          assert.deepEqual(await bookingSnapshot(), before);
          const allowed = await request("GET", "/mine", {
            actor: winnerActor,
            expectedAccountId: winnerActor.user.id,
          });
          assert.equal(allowed.status, 200);
          assert.equal(
            allowed.data.entries.some((row) => row.id === winner.id),
            true,
          );
          assert.equal(
            (
              await request("GET", `${ownerPath}/settings`, {
                actor: professional,
                expectedAccountId: professional.user.id,
              })
            ).status,
            200,
          );
          const malformed = await request("GET", "/mine", {
            actor: customer,
            expectedAccountId: "invalid/actor",
          });
          assert.equal(malformed.status, 400);
          assert.equal(malformed.data.code, "INVALID_PROFILE");
          assert.equal((await request("GET", publicPath)).status, 200);
        },
      );

      await t.test(
        "expected booking identity is checked inside the current authority lock",
        async () => {
          const before = await bookingSnapshot();
          const approved = await accounts.read(professional.headers);
          const guardedHttp = createBookingHttpHandler({
            service: createBookingService({
              accounts: { ...accounts, read: async () => approved },
              auth,
              pool,
              now: () => new Date(clock),
            }),
            baseURL,
          });
          const locker = await pool.connect();
          let pending;
          try {
            await locker.query("BEGIN");
            await locker.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [
              professional.user.id,
            ]);
            pending = request("GET", `${ownerPath}/settings`, {
              actor: professional,
              expectedAccountId: operator.user.id,
              handler: guardedHttp,
            });
            await waitForLockWaiters(pool, applicationName, 1);
          } finally {
            await locker.query("ROLLBACK");
            locker.release();
          }
          const denied = await pending;
          assert.equal(denied.status, 401);
          assert.equal(denied.data.code, "ACCOUNT_IDENTITY_CHANGED");
          assert.deepEqual(await bookingSnapshot(), before);
        },
      );

      await t.test(
        "owner approval, private reads and stale customer actions preserve current versions",
        async () => {
          const stranger = winnerActor === customer ? other : customer;
          assert.ok([403, 404].includes((await action(stranger, winner, "approve")).status));
          assert.equal(
            (await action(winnerActor, winner, "complete")).status,
            409,
            "The customer cannot complete their own booking.",
          );
          const approved = await action(professional, winner, "approve");
          assert.equal(approved.status, 200);
          assert.equal(approved.data.entry.status, "confirmed");
          assert.equal(approved.data.entry.version, winner.version + 1);
          // The confirmation also stands as a card in her conversation with the business (0119),
          // written in the owner's name and telling nobody a second time.
          assert.deepEqual(
            (
              await pool.query(
                `SELECT m.kind,m.body,m.sender_user_id AS sender,t.left_user_id AS customer,
                   (SELECT count(*)::integer FROM account_activity a WHERE a.kind='message' AND a.subject_id=t.id) AS told
                 FROM message_message m JOIN message_thread t ON t.id=m.thread_id WHERE m.booking_entry_id=$1`,
                [winner.id],
              )
            ).rows,
            [
              {
                kind: "booking",
                body: "Termin potvrđen",
                sender: professional.user.id,
                customer: winnerActor.user.id,
                told: 0,
              },
            ],
          );
          assert.equal((await action(winnerActor, winner, "cancel")).status, 409);
          assert.deepEqual(await events(winner.id), [
            {
              actor_user_id: winnerActor.user.id,
              action: "create",
              previous_status: null,
              next_status: "requested",
              previous_version: 0,
              next_version: 1,
            },
            {
              actor_user_id: professional.user.id,
              action: "approve",
              previous_status: "requested",
              next_status: "confirmed",
              previous_version: 1,
              next_version: 2,
            },
          ]);
          winner = approved.data.entry;
          const mine = await request("GET", "/mine", { actor: winnerActor });
          assert.equal(mine.status, 200);
          assert.deepEqual(
            mine.data.entries.map((entry) => entry.id),
            [winner.id],
          );
          assert.equal((await request("GET", "/mine", { actor: stranger })).data.entries.length, 0);
          assert.ok(
            [403, 404].includes(
              (
                await request(
                  "GET",
                  `${ownerPath}/calendar?from=2030-01-07T00:00:00Z&to=2030-01-08T00:00:00Z`,
                  { actor: stranger },
                )
              ).status,
            ),
          );
          const calendar = await request(
            "GET",
            `${ownerPath}/calendar?from=2030-01-07T00:00:00Z&to=2030-01-08T00:00:00Z`,
            { actor: professional },
          );
          assert.equal(calendar.status, 200);
          assert.equal(calendar.data.entries[0].id, winner.id);
          const publicValue = JSON.stringify((await request("GET", publicPath)).data);
          for (const actor of actors) {
            assert.equal(publicValue.includes(actor.user.id), false);
            assert.equal(publicValue.includes(actor.user.email), false);
          }
          const slotsValue = (
            await request("GET", `${publicPath}/slots?serviceId=${serviceId}&date=2030-01-07`)
          ).data;
          assert.deepEqual(Object.keys(slotsValue).sort(), [
            "configurationVersion",
            "date",
            "serviceId",
            "slots",
            "timezone",
          ]);
          // Every slot names its service since 0117; `free` comes only with all=1.
          for (const slot of slotsValue.slots)
            assert.deepEqual(Object.keys(slot).sort(), ["endsAt", "serviceId", "startsAt"]);
        },
      );

      await t.test(
        "create retries replay the current receipt while customer and owner cancellation return slots",
        async () => {
          const replay = await request("POST", `${publicPath}/requests`, {
            actor: winnerActor,
            body: winnerBody,
            key: winnerKey,
          });
          assert.equal(replay.status, 201);
          assert.equal(replay.data.entry.id, winner.id);
          assert.equal(replay.data.entry.status, "confirmed");
          assert.equal(
            (
              await request("POST", `${publicPath}/requests`, {
                actor: winnerActor,
                body: { ...winnerBody, startsAt: "2030-01-07T09:00:00.000Z" },
                key: winnerKey,
              })
            ).status,
            409,
          );
          assert.equal(await count("booking_entry"), 1);
          assert.equal(
            (await events(winner.id)).length,
            2,
            "Retries and rejected payloads do not add audit events.",
          );
          const cancelled = await action(winnerActor, winner, "cancel");
          assert.equal(cancelled.status, 200);
          assert.equal(cancelled.data.entry.status, "cancelled");
          assert.equal(
            await readNextAppointment(pool, winnerActor.user.id, new Date(winner.startsAt)),
            null,
          );
          assert.deepEqual((await events(winner.id)).at(-1), {
            actor_user_id: winnerActor.user.id,
            action: "cancel",
            previous_status: "confirmed",
            next_status: "cancelled",
            previous_version: 2,
            next_version: 3,
          });
          assert.equal(
            (
              await request("GET", `${publicPath}/slots?serviceId=${serviceId}&date=2030-01-07`)
            ).data.slots.some((slot) => slot.startsAt === winner.startsAt),
            true,
          );
          const next = await request("POST", `${publicPath}/requests`, {
            actor: customer,
            body: quote(serviceId, "2030-01-07T09:00:00.000Z"),
            key: randomUUID(),
          });
          assert.equal(next.status, 201);
          assert.equal((await action(professional, next.data.entry, "cancel")).status, 200);
          assert.equal(
            (
              await request("GET", `${publicPath}/slots?serviceId=${serviceId}&date=2030-01-07`)
            ).data.slots.some((slot) => slot.startsAt === next.data.entry.startsAt),
            true,
          );
          const declined = await request("POST", `${publicPath}/requests`, {
            actor: customer,
            body: quote(serviceId, "2030-01-07T09:00:00.000Z"),
            key: randomUUID(),
          });
          assert.equal(declined.status, 201);
          assert.equal(
            (await action(professional, declined.data.entry, "decline")).data.entry.status,
            "declined",
          );
          assert.equal(await count("booking_completion_credit"), 0);
        },
      );

      await t.test(
        "service snapshots persist and an ended confirmed customer booking awards exactly five once",
        async () => {
          const created = await request("POST", `${publicPath}/requests`, {
            actor: customer,
            body: quote(serviceId, "2030-01-07T10:00:00.000Z"),
            key: randomUUID(),
          });
          assert.equal(created.status, 201);
          let entry = (await action(professional, created.data.entry, "approve")).data.entry;
          assert.equal(entry.status, "confirmed");
          const snapshot = {
            serviceName: entry.serviceName,
            durationMinutes: entry.durationMinutes,
            priceMinor: entry.priceMinor,
            timezone: entry.timezone,
          };
          assert.equal(snapshot.priceMinor, 4250);
          assert.equal(
            (await action(professional, entry, "complete")).status,
            409,
            "Future appointments cannot be completed early.",
          );
          const changed = await request("PATCH", `${ownerPath}/settings`, {
            actor: professional,
            body: settingsInput(settings, {
              services: settings.services.map((row) => ({
                ...row,
                name: `${row.name} updated`,
                priceMinor: 9900,
                durationMinutes: 45,
              })),
            }),
          });
          assert.equal(changed.status, 200);
          settings = changed.data.settings;
          const oldQuote = await request("POST", `${publicPath}/requests`, {
            actor: customer,
            key: randomUUID(),
            body: quote(serviceId, "2030-01-09T10:00:00.000Z", settings.version - 1),
          });
          assert.equal(oldQuote.status, 409);
          assert.equal(oldQuote.data.code, "BOOKING_CONFIGURATION_CHANGED");
          const oldReceipt = await request("POST", `${publicPath}/requests`, {
            actor: winnerActor,
            body: winnerBody,
            key: winnerKey,
          });
          assert.equal(oldReceipt.status, 201);
          assert.equal(oldReceipt.data.entry.id, winner.id);
          assert.equal(oldReceipt.data.entry.status, "cancelled");
          entry = (await request("GET", "/mine", { actor: customer })).data.entries.find(
            (row) => row.id === entry.id,
          );
          assert.deepEqual(
            {
              serviceName: entry.serviceName,
              durationMinutes: entry.durationMinutes,
              priceMinor: entry.priceMinor,
              timezone: entry.timezone,
            },
            snapshot,
          );
          clock = new Date(Date.parse(entry.endsAt) + 60_000);
          const completed = await action(professional, entry, "complete");
          assert.equal(completed.status, 200);
          assert.equal(completed.data.entry.status, "completed");
          assert.equal(
            (await action(professional, completed.data.entry, "complete")).status,
            409,
            "Repeating completion must not repeat a completed action.",
          );
          assert.equal((await events(entry.id)).length, completed.data.entry.version);
          assert.deepEqual((await events(entry.id)).at(-1), {
            actor_user_id: professional.user.id,
            action: "complete",
            previous_status: "confirmed",
            next_status: "completed",
            previous_version: 2,
            next_version: 3,
          });
        },
      );

      await t.test("manual appointments and busy blocks use real occupancy", async () => {
        const created = await request("POST", `${ownerPath}/entries`, {
          actor: professional,
          key: randomUUID(),
          body: {
            kind: "manual",
            serviceId,
            configurationVersion: settings.version,
            startsAt: "2030-01-08T08:00:00.000Z",
            clientName: "Offline fixture",
            clientPhone: "+38761123456",
          },
        });
        assert.equal(created.status, 201);
        assert.equal(created.data.entry.status, "confirmed");
        assert.equal(created.data.entry.kind, "manual");
        assert.equal(created.data.entry.customerId, null);
        clock = new Date(Date.parse(created.data.entry.endsAt) + 60_000);
        assert.equal(
          (await action(professional, created.data.entry, "complete")).data.entry.status,
          "completed",
        );
        // A job the owner drew on the calendar: longer than any service, over two days, with whose
        // it is. Nobody books into it, and it is free again when he frees it.
        const job = await request("POST", `${ownerPath}/entries`, {
          actor: professional,
          key: randomUUID(),
          body: {
            kind: "block",
            configurationVersion: settings.version,
            startsAt: "2030-01-29T10:07:00.000Z",
            endsAt: "2030-01-30T13:00:00.000Z",
            clientName: "Amir, Golf 5",
            clientPhone: "+387 61 000 000",
          },
        });
        assert.equal(job.status, 201);
        assert.deepEqual(
          [job.data.entry.clientName, job.data.entry.clientPhone, job.data.entry.serviceId],
          ["Amir, Golf 5", "+387 61 000 000", null],
        );
        const intoJob = () =>
          request("POST", `${publicPath}/requests`, {
            actor: customer,
            key: randomUUID(),
            body: quote(serviceId, "2030-01-30T10:00:00.000Z"),
          });
        assert.equal((await intoJob()).status, 409);
        assert.equal(
          (await action(professional, job.data.entry, "cancel")).data.entry.status,
          "cancelled",
        );
        // Two cars at once: only when the owner says so, with the service stretched for this one job.
        const write = (body) =>
          request("POST", `${ownerPath}/entries`, {
            actor: professional,
            key: randomUUID(),
            body: { configurationVersion: settings.version, clientName: "Amir", ...body },
          });
        const car = {
          kind: "manual",
          serviceId,
          startsAt: "2030-01-28T07:00:00.000Z",
          endsAt: "2030-01-28T15:20:00.000Z",
          note: "Passat B8, veliki servis",
        };
        const firstCar = await write(car);
        assert.equal(firstCar.status, 201);
        assert.deepEqual(
          [firstCar.data.entry.durationMinutes, firstCar.data.entry.note],
          [500, "Passat B8, veliki servis"],
        );
        const beside = { ...car, startsAt: "2030-01-28T09:00:00.000Z", clientName: "Haris" };
        assert.equal((await write(beside)).data.code, "SLOT_UNAVAILABLE");
        const secondCar = await write({ ...beside, parallel: true });
        assert.equal(secondCar.status, 201);
        assert.equal(secondCar.data.entry.parallel, true);
        assert.equal(
          (
            await request("POST", `${publicPath}/requests`, {
              actor: customer,
              key: randomUUID(),
              body: quote(serviceId, "2030-01-28T10:00:00.000Z"),
            })
          ).status,
          409,
        );
        // A request that was there first is still answered with a car put beside it.
        for (const one of [firstCar, secondCar])
          assert.equal((await action(professional, one.data.entry, "cancel")).status, 200);
        const waiting = await request("POST", `${publicPath}/requests`, {
          actor: customer,
          key: randomUUID(),
          body: quote(serviceId, "2030-01-28T10:00:00.000Z"),
        });
        assert.equal(waiting.status, 201);
        const third = await write({ ...car, parallel: true });
        assert.equal(third.status, 201);
        const approved = await action(professional, waiting.data.entry, "approve");
        assert.equal(approved.data.entry.status, "confirmed");
        for (const one of [third.data.entry, approved.data.entry])
          assert.equal((await action(professional, one, "cancel")).status, 200);
        const block = await request("POST", `${ownerPath}/entries`, {
          actor: professional,
          key: randomUUID(),
          body: {
            kind: "block",
            configurationVersion: settings.version,
            startsAt: "2030-01-08T10:00:00.000Z",
            endsAt: "2030-01-08T11:00:00.000Z",
          },
        });
        assert.equal(block.status, 201);
        assert.equal(block.data.entry.kind, "block");
        assert.equal(
          (
            await request("POST", `${publicPath}/requests`, {
              actor: customer,
              key: randomUUID(),
              body: quote(serviceId, block.data.entry.startsAt),
            })
          ).status,
          409,
        );
        assert.ok(
          [400, 409].includes((await action(professional, block.data.entry, "complete")).status),
        );
        assert.equal(
          (await action(professional, block.data.entry, "cancel")).data.entry.status,
          "cancelled",
        );
        assert.equal(
          (
            await request("GET", `${publicPath}/slots?serviceId=${serviceId}&date=2030-01-08`)
          ).data.slots.some((slot) => slot.startsAt === block.data.entry.startsAt),
          true,
        );
        for (const row of (
          await pool.query("SELECT id,status,version FROM booking_entry ORDER BY id")
        ).rows) {
          const history = await events(row.id);
          assert.equal(history.length, row.version);
          assert.equal(history[0].action, "create");
          assert.equal(history[0].previous_status, null);
          assert.equal(history.at(-1).next_status, row.status);
          for (const [index, event] of history.entries()) {
            assert.equal(event.previous_version, index);
            assert.equal(event.next_version, index + 1);
            if (index) assert.equal(event.previous_status, history[index - 1].next_status);
            assert.ok(actors.some((actor) => actor.user.id === event.actor_user_id));
          }
        }
      });

      await t.test(
        "online disable and timezone changes use current settings while historical entries keep their snapshot",
        async () => {
          let changed = await request("PATCH", `${ownerPath}/settings`, {
            actor: professional,
            body: settingsInput(settings, { enabled: false }),
          });
          assert.equal(changed.status, 200);
          settings = changed.data.settings;
          assert.equal((await request("GET", publicPath)).data.booking.enabled, false);
          assert.equal(
            (
              await request("POST", `${publicPath}/requests`, {
                actor: customer,
                key: randomUUID(),
                body: quote(serviceId, "2030-01-09T08:00:00.000Z"),
              })
            ).status,
            409,
          );
          changed = await request("PATCH", `${ownerPath}/settings`, {
            actor: professional,
            body: settingsInput(settings, { enabled: true, timezone: "UTC" }),
          });
          assert.equal(changed.status, 200);
          settings = changed.data.settings;
          const utc = await request(
            "GET",
            `${publicPath}/slots?serviceId=${serviceId}&date=2030-01-09`,
          );
          assert.equal(utc.status, 200);
          assert.equal(utc.data.timezone, "UTC");
          assert.equal(utc.data.slots[0].startsAt, "2030-01-09T09:00:00.000Z");
          const rows = (await pool.query("SELECT DISTINCT timezone FROM booking_entry")).rows;
          assert.deepEqual(rows, [{ timezone: "Europe/Sarajevo" }]);
        },
      );

      await t.test(
        "manual appointments and blocks reject stale configuration without writes and replay reviewed receipts",
        async () => {
          const baseline = settings;
          for (const change of ["price", "duration", "timezone", "schedule", "enabled"]) {
            const previous = settings;
            const patch =
              change === "price"
                ? {
                    services: previous.services.map((row) => ({
                      ...row,
                      priceMinor: row.priceMinor + 100,
                    })),
                  }
                : change === "duration"
                  ? {
                      services: previous.services.map((row) => ({
                        ...row,
                        durationMinutes: 60,
                      })),
                    }
                  : change === "timezone"
                    ? { timezone: "Europe/Sarajevo" }
                    : change === "schedule"
                      ? {
                          windows: previous.windows.map((window) => ({
                            ...window,
                            endMinute: 960,
                          })),
                        }
                      : { enabled: false };
            const saved = await request("PATCH", `${ownerPath}/settings`, {
              actor: professional,
              body: settingsInput(previous, patch),
            });
            assert.equal(saved.status, 200, change);
            settings = saved.data.settings;
            const inputs = [
                {
                  kind: "manual",
                  serviceId,
                  startsAt: "2030-01-09T18:00:00.000Z",
                  clientName: "Reviewed offline fixture",
                },
                {
                  kind: "block",
                  startsAt: "2030-01-09T20:00:00.000Z",
                  endsAt: "2030-01-09T21:00:00.000Z",
                },
              ],
              receipts = [];
            for (const input of inputs) {
              const key = randomUUID(),
                snapshot = await bookingSnapshot(),
                stale = await request("POST", `${ownerPath}/entries`, {
                  actor: professional,
                  key,
                  body: { ...input, configurationVersion: previous.version },
                });
              assert.equal(stale.status, 409, `${change}: ${input.kind}`);
              assert.equal(stale.data.code, "BOOKING_CONFIGURATION_CHANGED");
              assert.deepEqual(
                await bookingSnapshot(),
                snapshot,
                "A stale owner quote cannot create an entry, receipt, audit event or credit.",
              );
              const body = { ...input, configurationVersion: settings.version },
                created = await request("POST", `${ownerPath}/entries`, {
                  actor: professional,
                  key,
                  body,
                });
              assert.equal(created.status, 201);
              assert.equal(created.data.entry.timezone, settings.timezone);
              if (input.kind === "manual") {
                const reviewedService = settings.services.find((row) => row.id === serviceId);
                assert.ok(reviewedService);
                assert.equal(created.data.entry.priceMinor, reviewedService.priceMinor);
                assert.equal(created.data.entry.durationMinutes, reviewedService.durationMinutes);
                assert.equal(
                  Date.parse(created.data.entry.endsAt) - Date.parse(created.data.entry.startsAt),
                  reviewedService.durationMinutes * 60_000,
                );
              }
              const cancelled = await action(professional, created.data.entry, "cancel");
              assert.equal(cancelled.status, 200);
              receipts.push({ key, body, entry: cancelled.data.entry });
            }
            const changedAgain = await request("PATCH", `${ownerPath}/settings`, {
              actor: professional,
              body: settingsInput(settings),
            });
            assert.equal(changedAgain.status, 200);
            settings = changedAgain.data.settings;
            const snapshot = await bookingSnapshot();
            for (const receipt of receipts) {
              const replay = await request("POST", `${ownerPath}/entries`, {
                actor: professional,
                key: receipt.key,
                body: receipt.body,
              });
              assert.equal(replay.status, 201);
              assert.deepEqual(replay.data.entry, receipt.entry);
              const differentIntent = await request("POST", `${ownerPath}/entries`, {
                actor: professional,
                key: receipt.key,
                body: { ...receipt.body, configurationVersion: settings.version },
              });
              assert.equal(differentIntent.status, 409);
              assert.equal(differentIntent.data.code, "IDEMPOTENCY_CONFLICT");
            }
            assert.deepEqual(await bookingSnapshot(), snapshot);
          }
          const restored = await request("PATCH", `${ownerPath}/settings`, {
            actor: professional,
            body: settingsInput(baseline, { expectedVersion: settings.version }),
          });
          assert.equal(restored.status, 200);
          settings = restored.data.settings;
        },
      );

      await t.test(
        "new owner commands require a configuration version while historical omitted-version receipts still replay",
        async () => {
          const body = {
              kind: "block",
              startsAt: "2030-01-09T22:00:00.000Z",
              endsAt: "2030-01-09T23:00:00.000Z",
            },
            key = randomUUID(),
            snapshot = await bookingSnapshot(),
            missing = await request("POST", `${ownerPath}/entries`, {
              actor: professional,
              key,
              body,
            });
          assert.equal(missing.status, 409);
          assert.equal(missing.data.code, "BOOKING_CONFIGURATION_CHANGED");
          assert.deepEqual(await bookingSnapshot(), snapshot);
          const created = await request("POST", `${ownerPath}/entries`, {
            actor: professional,
            key,
            body: { ...body, configurationVersion: settings.version },
          });
          assert.equal(created.status, 201);
          const cancelled = await action(professional, created.data.entry, "cancel");
          assert.equal(cancelled.status, 200);
          // Model a receipt written by the old implementation in this isolated schema only.
          // Its normalized input had these exact fields and no configurationVersion property.
          const historicalFingerprint = createHash("sha256")
            .update(
              JSON.stringify([
                "manual",
                business.id,
                {
                  kind: body.kind,
                  serviceId: null,
                  startsAt: body.startsAt,
                  endsAt: body.endsAt,
                  clientName: null,
                  clientPhone: null,
                },
              ]),
            )
            .digest("hex");
          assert.equal(
            (
              await pool.query(
                "UPDATE booking_create_commands SET fingerprint=$1 WHERE actor_user_id=$2 AND request_id=$3 AND entry_id=$4",
                [historicalFingerprint, professional.user.id, key, created.data.entry.id],
              )
            ).rowCount,
            1,
          );
          const changed = await request("PATCH", `${ownerPath}/settings`, {
            actor: professional,
            body: settingsInput(settings),
          });
          assert.equal(changed.status, 200);
          settings = changed.data.settings;
          const beforeReplay = await bookingSnapshot(),
            replay = await request("POST", `${ownerPath}/entries`, {
              actor: professional,
              key,
              body,
            });
          assert.equal(replay.status, 201);
          assert.deepEqual(replay.data.entry, cancelled.data.entry);
          assert.deepEqual(await bookingSnapshot(), beforeReplay);
        },
      );

      await t.test(
        "a business owner's exact session revoked after preflight cannot mutate booking configuration",
        async () => {
          await invalidateAfterPreflight(professional, () =>
            request("PATCH", `${ownerPath}/settings`, {
              actor: professional,
              body: settingsInput(settings),
            }),
          );
          await refreshSession(professional);
          const valid = await request("PATCH", `${ownerPath}/settings`, {
            actor: professional,
            body: settingsInput(settings),
          });
          assert.equal(valid.status, 200);
          assert.equal(valid.data.settings.version, settings.version + 1);
          settings = valid.data.settings;
        },
      );

      await t.test(
        "a request cannot be approved at its start, but the owner can still decline it",
        async () => {
          const beforeClock = clock;
          try {
            clock = new Date("2030-01-11T12:00:00.000Z");
            const created = await request("POST", `${publicPath}/requests`, {
              actor: customer,
              key: randomUUID(),
              body: quote(serviceId, "2030-01-12T09:00:00.000Z"),
            });
            assert.equal(created.status, 201);
            const entry = created.data.entry;
            clock = new Date(entry.startsAt);
            const before = await bookingSnapshot();
            const approved = await action(professional, entry, "approve");
            assert.equal(approved.status, 409);
            assert.equal(approved.data.code, "INVALID_BOOKING_TRANSITION");
            assert.deepEqual(await bookingSnapshot(), before);
            const declined = await action(professional, entry, "decline");
            assert.equal(declined.status, 200);
            assert.equal(declined.data.entry.status, "declined");
            assert.equal(declined.data.entry.version, entry.version + 1);
          } finally {
            clock = beforeClock;
          }
        },
      );

      await t.test(
        "a customer's exact session revoked after preflight cannot create an appointment or receipt",
        async () => {
          const body = quote(serviceId, "2030-01-10T09:00:00.000Z"),
            key = randomUUID();
          await invalidateAfterPreflight(customer, () =>
            request("POST", `${publicPath}/requests`, { actor: customer, body, key }),
          );
          await refreshSession(customer);
          const valid = await request("POST", `${publicPath}/requests`, {
            actor: customer,
            body,
            key,
          });
          assert.equal(valid.status, 201);
          assert.equal(valid.data.entry.status, "requested");
          const cancelled = await action(customer, valid.data.entry, "cancel");
          assert.equal(cancelled.status, 200);
          assert.equal(cancelled.data.entry.status, "cancelled");
        },
      );

      await t.test(
        "customer views paginate nearest active entries and partition history at the exact end without exposing other customers",
        async () => {
          const beforeClock = new Date(clock);
          try {
            clock = new Date("2030-01-20T12:00:00.000Z");
            // Either earlier racing customer may retain history; pagination owns a separate actor.
            for (const view of ["upcoming", "history"]) {
              const empty = await request("GET", `/mine?view=${view}`, {
                actor: paginationCustomer,
              });
              assert.equal(empty.status, 200);
              assert.deepEqual(empty.data.entries, []);
              assert.equal(empty.data.hasMore, false);
            }
            const entries = [];
            for (let index = 0; index < 30; index++) {
              const startsAt = `2030-01-${21 + Math.floor(index / 6)}T${String(9 + (index % 6)).padStart(2, "0")}:00:00.000Z`;
              const created = await request("POST", `${publicPath}/requests`, {
                actor: paginationCustomer,
                key: randomUUID(),
                body: quote(serviceId, startsAt),
              });
              assert.equal(created.status, 201);
              entries.push(created.data.entry);
              // Past the limits on waiting and hourly requests, which are not the subject here.
              await pool.query("UPDATE booking_entry SET status='confirmed' WHERE id=$1", [
                created.data.entry.id,
              ]);
              await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'booking-request:%'");
            }
            await pool.query(
              "UPDATE booking_entry SET status='requested' WHERE customer_user_id=$1",
              [paginationCustomer.user.id],
            );
            for (const index of [1, 3, 4]) {
              const changed = await action(professional, entries[index], "approve");
              assert.equal(changed.status, 200);
              entries[index] = changed.data.entry;
            }
            for (const [index, command] of [
              [2, "cancel"],
              [28, "cancel"],
              [29, "decline"],
            ]) {
              const changed = await action(professional, entries[index], command);
              assert.equal(changed.status, 200);
              entries[index] = changed.data.entry;
            }
            clock = new Date("2030-01-21T12:45:00.000Z");
            const snapshot = await bookingSnapshot();
            const current = await request("GET", "/mine?view=upcoming&page=1", {
                actor: paginationCustomer,
              }),
              second = await request("GET", "/mine?view=upcoming&page=2", {
                actor: paginationCustomer,
              }),
              history = await request("GET", "/mine?view=history", { actor: paginationCustomer }),
              original = await request("GET", "/mine?page=1", { actor: paginationCustomer });
            assert.equal(current.status, 200);
            assert.equal(current.data.asOf, clock.toISOString());
            assert.equal(current.data.view, "upcoming");
            assert.equal(current.data.entries.length, 20);
            assert.equal(current.data.hasMore, true);
            assert.equal(second.data.hasMore, false);
            assert.deepEqual(
              [...current.data.entries, ...second.data.entries].map((entry) => entry.id),
              entries.slice(4, 28).map((entry) => entry.id),
            );
            assert.deepEqual(
              history.data.entries.map((entry) => entry.id),
              [entries[29], entries[28], ...entries.slice(0, 4).toReversed()].map(
                (entry) => entry.id,
              ),
            );
            assert.equal(
              new Set(
                [...current.data.entries, ...second.data.entries, ...history.data.entries].map(
                  (entry) => entry.id,
                ),
              ).size,
              30,
              "Every own entry appears in exactly one view, including the appointment ending at the cutoff.",
            );
            assert.equal(original.data.entries[0].id, entries[29].id);
            assert.equal(Object.hasOwn(original.data, "view"), false);
            assert.equal(Object.hasOwn(original.data, "asOf"), false);
            assert.equal(
              (await request("GET", "/mine?view=history", { actor: customer })).data.entries.some(
                (entry) => entry.status === "completed",
              ),
              true,
            );
            assert.equal(
              (await request("GET", "/mine?view=upcoming", { actor: professional })).data.entries
                .length,
              0,
            );
            assert.equal(
              (await request("GET", "/mine?view=history", { actor: professional })).data.entries
                .length,
              0,
            );
            for (const path of [
              "/mine?view=all",
              "/mine?view=upcoming&view=history",
              "/mine?view=history&page=501",
            ])
              assert.equal((await request("GET", path, { actor: paginationCustomer })).status, 400);
            assert.deepEqual(
              await bookingSnapshot(),
              snapshot,
              "View reads do not change bookings, events or credits.",
            );
            clock = new Date("2030-01-21T13:15:00.000Z");
            assert.equal(
              (await request("GET", "/mine?view=upcoming", { actor: paginationCustomer })).data
                .entries[0].id,
              entries[4].id,
              "An appointment in progress remains current.",
            );
            clock = new Date("2030-01-21T13:45:00.000Z");
            assert.equal(
              (
                await request("GET", "/mine?view=history", { actor: paginationCustomer })
              ).data.entries.some((entry) => entry.id === entries[4].id),
              true,
            );
            assert.equal(
              (
                await request("GET", "/mine?view=upcoming", { actor: paginationCustomer })
              ).data.entries.some((entry) => entry.id === entries[4].id),
              false,
            );
            clock = new Date("2030-01-26T00:00:00.000Z");
            const older = await request("GET", "/mine?view=history&page=1", {
                actor: paginationCustomer,
              }),
              oldest = await request("GET", "/mine?view=history&page=2", {
                actor: paginationCustomer,
              });
            assert.equal(older.data.hasMore, true);
            assert.equal(oldest.data.hasMore, false);
            assert.deepEqual(
              [...older.data.entries, ...oldest.data.entries].map((entry) => entry.id),
              entries.toReversed().map((entry) => entry.id),
            );
            assert.equal(
              (await request("GET", "/mine?view=upcoming", { actor: paginationCustomer })).data
                .entries.length,
              0,
            );
          } finally {
            clock = beforeClock;
          }
        },
      );

      await t.test(
        "private booking reads reject exact sessions revoked or expired while waiting for authority",
        async () => {
          for (const invalidation of ["revoke", "expire", "expire-session-lock"]) {
            await invalidateAfterPreflight(
              other,
              (handler) => request("GET", "/mine", { actor: other, handler }),
              invalidation,
            );
            await refreshSession(other);
            assert.equal((await request("GET", "/mine", { actor: other })).status, 200);
          }
          assert.equal((await request("GET", publicPath)).status, 200);
        },
      );

      await t.test(
        "staff are saved with the settings and a women-only request keeps its own copy of the person",
        async () => {
          const beforeClock = clock;
          // A day no earlier case reaches, inside the 90 days the calendar offers.
          clock = new Date("2030-03-24T12:00:00.000Z");
          const readSettings = async () =>
            (await request("GET", `${ownerPath}/settings`, { actor: professional })).data.settings;
          const save = (current, patch, actor = professional) =>
            request("PATCH", `${ownerPath}/settings`, {
              actor,
              body: settingsInput(current, {
                enabled: true,
                windows,
                services: current.services.map((row) => ({ ...row, active: true })),
                ...patch,
              }),
            });
          const staffRows = async () =>
            (
              await pool.query(
                "SELECT id,name,title,woman,position FROM booking_staff WHERE business_id=$1 ORDER BY position,name",
                [business.id],
              )
            ).rows;
          try {
            let current = await readSettings();
            assert.deepEqual(current.staff, []);
            assert.deepEqual(await staffRows(), []);
            const lana = { name: "Lana Hodžić", title: "Frizerka", woman: true },
              damir = { name: "Damir Mujić", title: "", woman: false };
            // Only the owner saves people; the list is closed and at most 20 long.
            assert.ok(
              [403, 404].includes((await save(current, { staff: [lana] }, customer)).status),
            );
            for (const staff of [
              Array.from({ length: 21 }, () => lana),
              [{ ...lana, name: "" }],
              [{ ...lana, woman: "da" }],
              [{ ...lana, active: false }],
              [{ ...lana, id: randomUUID() }],
            ])
              assert.equal((await save(current, { staff })).status, 400);
            assert.deepEqual(await staffRows(), []);
            assert.deepEqual(await readSettings(), current);

            const first = await save(current, { staff: [lana, damir] });
            assert.equal(first.status, 200);
            assert.equal(first.data.settings.version, current.version + 1);
            const staleVersion = current.version;
            current = first.data.settings;
            const [woman, man] = current.staff;
            assert.deepEqual(
              current.staff.map(({ id: _id, ...row }) => row),
              [lana, { ...damir, title: null }],
            );
            assert.deepEqual(await staffRows(), [
              { ...woman, position: 0 },
              { ...man, position: 1 },
            ]);
            // Visitors read the active people in the owner's order and nothing else about them.
            const offered = (await request("GET", publicPath)).data.booking;
            assert.equal(offered.enabled, true);
            assert.deepEqual(offered.staff, [woman, man]);
            assert.deepEqual(Object.keys(offered.staff[0]).sort(), [
              "id",
              "name",
              "title",
              "woman",
            ]);

            const service = current.services[0].id;
            const day = (
              await request("GET", `${publicPath}/slots?serviceId=${service}&date=2030-03-25`)
            ).data.slots;
            const slotA = day[0],
              slotB = day.find((slot) => slot.startsAt >= slotA.endsAt),
              slotC = day.find((slot) => slot.startsAt >= slotB.endsAt);
            assert.ok(slotA && slotB && slotC);
            // The wish never travels in the address.
            assert.equal(
              (
                await request(
                  "GET",
                  `${publicPath}/slots?serviceId=${service}&date=2030-03-25&womenOnly=1`,
                )
              ).status,
              400,
            );
            const ask = (slot, extra = {}, key = randomUUID(), version = current.version) =>
              request("POST", `${publicPath}/requests`, {
                actor: other,
                key,
                body: { ...quote(service, slot.startsAt, version), ...extra },
              });
            const entriesBefore = await count("booking_entry");
            // The staff save moved the version: a form opened before it is stale.
            const stale = await ask(slotA, {}, randomUUID(), staleVersion);
            assert.deepEqual(
              [stale.status, stale.data.code],
              [409, "BOOKING_CONFIGURATION_CHANGED"],
            );
            for (const [extra, status, code] of [
              [{ womenOnly: true }, 409, "BOOKING_STAFF_REQUIRED"],
              [{ womenOnly: true, staffId: man.id }, 409, "BOOKING_STAFF_REQUIRED"],
              [{ womenOnly: true, staffId: randomUUID() }, 409, "BOOKING_STAFF_UNAVAILABLE"],
              [{ staffId: randomUUID() }, 409, "BOOKING_STAFF_UNAVAILABLE"],
              [{ staffId: "lana" }, 400, "INVALID_BOOKING_INPUT"],
              [{ womenOnly: "1" }, 400, "INVALID_BOOKING_INPUT"],
              [{ staffName: "Lana Hodžić" }, 400, "INVALID_BOOKING_INPUT"],
            ]) {
              const refused = await ask(slotA, extra);
              assert.deepEqual([refused.status, refused.data.code], [status, code]);
            }
            assert.equal(await count("booking_entry"), entriesBefore);

            const key = randomUUID();
            const asked = await ask(slotA, { womenOnly: true, staffId: woman.id }, key);
            assert.equal(asked.status, 201);
            const entry = asked.data.entry;
            assert.deepEqual(
              [entry.staffId, entry.staffName, entry.staffWoman, entry.womenOnly, entry.status],
              [woman.id, "Lana Hodžić", true, true, "requested"],
            );
            const replayed = await ask(slotA, { womenOnly: true, staffId: woman.id }, key);
            assert.deepEqual([replayed.status, replayed.data.entry.id], [201, entry.id]);
            // The same key without the wish is another request.
            const altered = await ask(slotA, { staffId: woman.id }, key);
            assert.deepEqual([altered.status, altered.data.code], [409, "IDEMPOTENCY_CONFLICT"]);
            const chosen = await ask(slotB, { staffId: man.id });
            assert.equal(chosen.status, 201);
            assert.deepEqual(
              [
                chosen.data.entry.staffName,
                chosen.data.entry.staffWoman,
                chosen.data.entry.womenOnly,
              ],
              ["Damir Mujić", false, false],
            );
            // A request without the new keys is stored with the fingerprint it always had.
            const plainKey = randomUUID();
            const plain = await ask(slotC, {}, plainKey);
            assert.equal(plain.status, 201);
            assert.deepEqual(
              [plain.data.entry.staffId, plain.data.entry.staffName, plain.data.entry.staffWoman],
              [null, null, null],
            );
            assert.equal(plain.data.entry.womenOnly, false);
            assert.equal(
              (
                await pool.query(
                  "SELECT fingerprint FROM booking_create_commands WHERE actor_user_id=$1 AND request_id=$2",
                  [other.user.id, plainKey],
                )
              ).rows[0].fingerprint,
              createHash("sha256")
                .update(
                  JSON.stringify([
                    "customer",
                    business.id,
                    {
                      serviceId: service,
                      startsAt: slotC.startsAt,
                      configurationVersion: current.version,
                    },
                  ]),
                )
                .digest("hex"),
            );
            // The owner's own entries never name a person.
            assert.equal(
              (
                await request("POST", `${ownerPath}/entries`, {
                  actor: professional,
                  key: randomUUID(),
                  body: {
                    kind: "manual",
                    serviceId: service,
                    configurationVersion: current.version,
                    startsAt: "2030-03-26T08:00:00.000Z",
                    staffId: woman.id,
                  },
                })
              ).status,
              400,
            );

            // A save without the staff key (the native app) leaves the people as they are.
            const { staff: _staff, ...withoutStaff } = settingsInput(current, { staff: undefined });
            const kept = await request("PATCH", `${ownerPath}/settings`, {
              actor: professional,
              body: withoutStaff,
            });
            assert.equal(kept.status, 200);
            assert.deepEqual(kept.data.settings.staff, [woman, man]);
            current = kept.data.settings;

            // She is renamed and unmarked, he is removed: the appointments keep what was asked.
            const changed = await save(current, {
              staff: [{ id: woman.id, name: "Druga osoba", title: null, woman: false }],
            });
            assert.equal(changed.status, 200);
            current = changed.data.settings;
            assert.deepEqual(current.staff, [
              { id: woman.id, name: "Druga osoba", title: null, woman: false },
            ]);
            // The person taken off the list is deleted, not kept out of sight.
            assert.deepEqual(
              (await staffRows()).map((row) => [row.name, row.woman]),
              [["Druga osoba", false]],
            );
            assert.deepEqual((await request("GET", publicPath)).data.booking.staff, current.staff);
            // A removed person cannot be brought back or asked for by the old id.
            assert.equal(
              (await save(current, { staff: [{ ...damir, id: man.id, woman: true }] })).status,
              400,
            );
            const gone = await ask(slotA, { staffId: man.id });
            assert.deepEqual([gone.status, gone.data.code], [409, "BOOKING_STAFF_UNAVAILABLE"]);
            const unmarked = await ask(slotA, { womenOnly: true, staffId: woman.id });
            assert.deepEqual(
              [unmarked.status, unmarked.data.code],
              [409, "BOOKING_STAFF_REQUIRED"],
            );

            const calendar = (
              await request(
                "GET",
                `${ownerPath}/calendar?from=2030-03-25T00:00:00.000Z&to=2030-03-26T00:00:00.000Z`,
                { actor: professional },
              )
            ).data.entries;
            assert.deepEqual(
              calendar.map((row) => [row.staffName, row.staffWoman, row.womenOnly]),
              [
                ["Lana Hodžić", true, true],
                ["Damir Mujić", false, false],
                [null, null, false],
              ],
            );
            // Newest first, so these are on the first page whatever came before.
            const mine = (await request("GET", "/mine", { actor: other })).data.entries;
            assert.deepEqual(
              mine
                .filter((row) => row.id === entry.id)
                .map((row) => [row.staffName, row.staffWoman, row.womenOnly]),
              [["Lana Hodžić", true, true]],
            );
            const approved = await action(professional, entry, "approve");
            assert.equal(approved.status, 200);
            assert.deepEqual(
              [
                approved.data.entry.status,
                approved.data.entry.staffName,
                approved.data.entry.womenOnly,
              ],
              ["confirmed", "Lana Hodžić", true],
            );
            assert.deepEqual(
              (
                await pool.query(
                  "SELECT staff_id,staff_name,staff_woman,women_only FROM booking_entry WHERE id=$1",
                  [entry.id],
                )
              ).rows,
              [
                {
                  staff_id: woman.id,
                  staff_name: "Lana Hodžić",
                  staff_woman: true,
                  women_only: true,
                },
              ],
            );

            for (const row of [approved.data.entry, chosen.data.entry, plain.data.entry])
              assert.equal((await action(professional, row, "cancel")).status, 200);
            assert.equal((await save(current, { staff: [] })).status, 200);
            assert.deepEqual((await readSettings()).staff, []);
            assert.deepEqual(await staffRows(), []);
          } finally {
            clock = beforeClock;
          }
        },
      );

      await t.test(
        "second round: the day for Zakaži, the note, auto-confirm, moving and another time",
        async () => {
          const beforeClock = clock;
          // Days no other case reaches, inside the 90 days the calendar offers.
          clock = new Date("2030-04-07T12:00:00.000Z");
          const readSettings = async () =>
            (await request("GET", `${ownerPath}/settings`, { actor: professional })).data.settings;
          const save = async (patch) => {
            const current = await readSettings();
            return request("PATCH", `${ownerPath}/settings`, {
              actor: professional,
              body: settingsInput(current, { enabled: true, windows, ...patch }),
            });
          };
          const act = (actor, entry, next, startsAt) =>
            request("POST", `/entries/${entry.id}/action`, {
              actor,
              body: {
                action: next,
                expectedVersion: entry.version,
                ...(startsAt ? { startsAt } : {}),
              },
            });
          const stored = async (id) =>
            (
              await pool.query(
                `SELECT status,version,starts_at AS "startsAt",proposed_starts_at AS "proposedStartsAt",note FROM booking_entry WHERE id=$1`,
                [id],
              )
            ).rows[0];
          const activity = async (id) =>
            (
              await pool.query(
                "SELECT version,action,owner_side,recipient_id FROM account_activity WHERE kind='service' AND subject_id=$1 ORDER BY version",
                [id],
              )
            ).rows;
          const made = [];
          try {
            let current = (await save({})).data.settings;
            assert.deepEqual([current.manualConfirm, current.bufferMinutes], [true, 0]);
            const service = current.services.find((row) => row.active);
            const length = service.durationMinutes * 60000;
            assert.ok(service.durationMinutes <= 120);
            const dayOf = async (date, query = "") =>
              (await request("GET", `${publicPath}/slots?date=${date}${query}`)).data;
            // Free times of one day that do not touch each other.
            const apart = async (date, count) => {
              const picked = [];
              for (const slot of (await dayOf(date, `&serviceId=${service.id}`)).slots)
                if (!picked.length || slot.startsAt >= picked.at(-1).endsAt) picked.push(slot);
              assert.ok(picked.length >= count, date);
              return picked.slice(0, count);
            };
            const ask = async (actor, slot, extra = {}, key = randomUUID()) => {
              const result = await request("POST", `${publicPath}/requests`, {
                actor,
                key,
                body: { ...quote(service.id, slot.startsAt, current.version), ...extra },
              });
              if (result.status === 201) made.push(result.data.entry.id);
              return result;
            };

            // T1: without a service the first active one answers; all=1 is the only other key.
            const plain = await dayOf("2030-04-08");
            assert.equal(plain.serviceId, service.id);
            assert.ok(plain.slots.length > 4);
            for (const slot of plain.slots)
              assert.deepEqual(Object.keys(slot).sort(), ["endsAt", "serviceId", "startsAt"]);
            assert.ok((await dayOf("2030-04-08", "&all=1")).slots.every((slot) => slot.free));
            for (const query of ["&all=2", "&all=1&all=1", "&free=1"])
              assert.equal(
                (await request("GET", `${publicPath}/slots?date=2030-04-08${query}`)).status,
                400,
              );

            // T3: the two new settings are optional, bounded, and kept by a client without them.
            for (const patch of [
              { bufferMinutes: 7 },
              { bufferMinutes: 65 },
              { bufferMinutes: "10" },
              { manualConfirm: "ne" },
            ])
              assert.equal((await save(patch)).status, 400);
            current = (await save({ bufferMinutes: 10 })).data.settings;
            assert.deepEqual([current.manualConfirm, current.bufferMinutes], [true, 10]);
            current = (await save({})).data.settings;
            assert.deepEqual([current.manualConfirm, current.bufferMinutes], [true, 10]);

            // T2: what the public reads.
            const offered = (await request("GET", publicPath)).data.booking;
            assert.deepEqual(
              [offered.manualConfirm, offered.bufferMinutes, offered.replyMinutes],
              [true, 10, null],
            );
            assert.deepEqual(offered.windows, current.windows);
            assert.deepEqual([offered.breaks, offered.closures], [[], []]);

            // T4: the note is one short paragraph; it reaches the owner and stays with the member.
            const [a, p, q, r] = await apart("2030-04-08", 4);
            for (const note of ["x".repeat(301), "dva\nreda", 5])
              assert.equal((await ask(other, a, { note })).status, 400);
            const first = await ask(other, a, { note: "  Molim bez parfema.  " });
            assert.equal(first.status, 201);
            let entry = first.data.entry;
            assert.deepEqual(
              [entry.status, entry.note, entry.proposedStartsAt, entry.proposedEndsAt],
              ["requested", "Molim bez parfema.", null, null],
            );
            const week = `${ownerPath}/calendar?from=2030-04-07T00:00:00.000Z&to=2030-04-14T00:00:00.000Z`;
            const calendar = async () =>
              (await request("GET", week, { actor: professional })).data.entries;
            const seen = (await calendar()).find((row) => row.id === entry.id);
            assert.equal(seen.note, "Molim bez parfema.");
            assert.equal(seen.clientPhotoVersion, null);
            assert.equal(typeof seen.visitCount, "number");
            const mine = (
              await request("GET", "/mine?view=upcoming", { actor: other })
            ).data.entries.find((row) => row.id === entry.id);
            assert.equal(mine.note, "Molim bez parfema.");
            assert.equal("visitCount" in mine || "clientPhotoVersion" in mine, false);

            // The taken time is struck out; what the pause keeps clear is not offered at all.
            const full = (await dayOf("2030-04-08", "&all=1")).slots;
            assert.equal(full.find((slot) => slot.startsAt === a.startsAt).free, false);
            const from = Date.parse(a.startsAt) - 600000,
              to = Date.parse(a.endsAt) + 600000;
            assert.ok(
              full
                .filter((slot) => slot.free)
                .every(
                  (slot) => Date.parse(slot.endsAt) <= from || Date.parse(slot.startsAt) >= to,
                ),
            );
            assert.equal(
              full.some((slot) => slot.startsAt === a.endsAt),
              false,
            );
            current = (await save({ bufferMinutes: 0 })).data.settings;
            assert.ok(
              (await dayOf("2030-04-08", "&all=1")).slots.some(
                (slot) => slot.startsAt === a.endsAt && slot.free,
              ),
            );

            // T5 "Drugo vrijeme": only the owner proposes, a time must come with it, nothing is held.
            for (const [body, status] of [
              [{ action: "propose" }, 400],
              [{ action: "reschedule" }, 400],
              [{ action: "approve", startsAt: p.startsAt }, 400],
              [{ action: "accept", startsAt: p.startsAt }, 400],
              [{ action: "propose", startsAt: "2030-04-08 10:00" }, 400],
            ])
              assert.equal(
                (
                  await request("POST", `/entries/${entry.id}/action`, {
                    actor: professional,
                    body: { expectedVersion: entry.version, ...body },
                  })
                ).status,
                status,
              );
            let refused = await act(other, entry, "propose", p.startsAt);
            assert.deepEqual(
              [refused.status, refused.data.code],
              [409, "INVALID_BOOKING_TRANSITION"],
            );
            refused = await act(other, entry, "accept");
            assert.deepEqual(
              [refused.status, refused.data.code],
              [409, "INVALID_BOOKING_TRANSITION"],
            );
            refused = await act(professional, entry, "reschedule", r.startsAt);
            assert.deepEqual(
              [refused.status, refused.data.code],
              [409, "INVALID_BOOKING_TRANSITION"],
            );
            refused = await act(professional, entry, "propose", "2030-04-07T11:00:00.000Z");
            assert.equal(refused.status, 400);
            let moved = await act(professional, entry, "propose", p.startsAt);
            assert.equal(moved.status, 200);
            assert.deepEqual(
              [
                moved.data.entry.status,
                moved.data.entry.startsAt,
                moved.data.entry.proposedStartsAt,
                moved.data.entry.proposedEndsAt,
                moved.data.entry.version,
              ],
              ["requested", a.startsAt, p.startsAt, p.endsAt, entry.version + 1],
            );
            entry = moved.data.entry;
            assert.ok(
              (await dayOf("2030-04-08")).slots.some((slot) => slot.startsAt === p.startsAt),
              "A proposed time is not held.",
            );
            // A second proposal replaces the first; the owner cannot accept her own.
            moved = await act(professional, entry, "propose", q.startsAt);
            assert.equal(moved.data.entry.proposedStartsAt, q.startsAt);
            entry = moved.data.entry;
            refused = await act(professional, entry, "accept");
            assert.deepEqual(
              [refused.status, refused.data.code],
              [409, "INVALID_BOOKING_TRANSITION"],
            );
            const accepted = await act(other, entry, "accept");
            assert.equal(accepted.status, 200);
            entry = accepted.data.entry;
            assert.deepEqual(
              [entry.status, entry.startsAt, entry.endsAt, entry.proposedStartsAt, entry.note],
              ["confirmed", q.startsAt, q.endsAt, null, "Molim bez parfema."],
            );
            assert.deepEqual(
              (await events(entry.id)).map((row) => [row.action, row.next_status]),
              [
                ["create", "requested"],
                ["propose", "requested"],
                ["propose", "requested"],
                ["accept", "confirmed"],
              ],
            );
            // The member hears of each proposal; her acceptance reaches the owner as a confirmation.
            assert.deepEqual(
              (await activity(entry.id)).map((row) => [row.action, row.owner_side]),
              [
                ["request", true],
                ["propose", false],
                ["propose", false],
                ["approve", true],
              ],
            );

            // T5 "Pomjeri": the owner moves a confirmed appointment, the length stays.
            refused = await act(other, entry, "reschedule", r.startsAt);
            assert.deepEqual(
              [refused.status, refused.data.code],
              [409, "INVALID_BOOKING_TRANSITION"],
            );
            const [x, y, z, w] = await apart("2030-04-10", 4);
            const second = await ask(other, x);
            assert.equal(second.status, 201);
            let waiting = second.data.entry;
            refused = await act(professional, entry, "reschedule", x.startsAt);
            assert.deepEqual([refused.status, refused.data.code], [409, "SLOT_UNAVAILABLE"]);
            refused = await act(professional, entry, "reschedule", entry.startsAt);
            assert.equal(refused.status, 400);
            assert.equal((await stored(entry.id)).startsAt.toISOString(), q.startsAt);
            moved = await act(professional, entry, "reschedule", r.startsAt);
            assert.equal(moved.status, 200);
            entry = moved.data.entry;
            assert.deepEqual(
              [entry.status, entry.startsAt, Date.parse(entry.endsAt) - Date.parse(entry.startsAt)],
              ["confirmed", r.startsAt, length],
            );
            assert.deepEqual((await activity(entry.id)).at(-1), {
              version: entry.version,
              action: "reschedule",
              owner_side: false,
              recipient_id: other.user.id,
            });
            assert.ok(
              (await dayOf("2030-04-08")).slots.some((slot) => slot.startsAt === q.startsAt),
            );

            // The proposed time is taken meanwhile: accepting fails and the proposal is withdrawn.
            moved = await act(professional, waiting, "propose", y.startsAt);
            assert.equal(moved.status, 200);
            waiting = moved.data.entry;
            const third = await ask(customer, y);
            assert.equal(third.status, 201);
            refused = await act(other, waiting, "accept");
            assert.deepEqual([refused.status, refused.data.code], [409, "SLOT_UNAVAILABLE"]);
            assert.deepEqual(
              [await stored(waiting.id)].map((row) => [
                row.status,
                row.version,
                row.startsAt.toISOString(),
                row.proposedStartsAt,
              ]),
              [["requested", waiting.version, x.startsAt, null]],
            );
            refused = await act(other, waiting, "accept");
            assert.deepEqual(
              [refused.status, refused.data.code],
              [409, "INVALID_BOOKING_TRANSITION"],
            );
            // She refuses a proposal by cancelling.
            moved = await act(professional, waiting, "propose", z.startsAt);
            assert.equal(moved.status, 200);
            const cancelled = await act(other, moved.data.entry, "cancel");
            assert.deepEqual(
              [cancelled.data.entry.status, cancelled.data.entry.proposedStartsAt],
              ["cancelled", null],
            );
            // Approving while a proposal stands confirms the time she asked for.
            moved = await act(professional, third.data.entry, "propose", w.startsAt);
            assert.equal(moved.data.entry.proposedStartsAt, w.startsAt);
            const approved = await act(professional, moved.data.entry, "approve");
            assert.deepEqual(
              [
                approved.data.entry.status,
                approved.data.entry.startsAt,
                approved.data.entry.proposedStartsAt,
                approved.data.entry.proposedEndsAt,
              ],
              ["confirmed", y.startsAt, null, null],
            );

            // T4 without "Potvrđujem sama": a free slot is confirmed at once, in the owner's name.
            current = (await save({ manualConfirm: false })).data.settings;
            assert.equal(current.manualConfirm, false);
            current = (await save({})).data.settings;
            assert.equal(current.manualConfirm, false, "An older client keeps the stored choice.");
            assert.equal((await request("GET", publicPath)).data.booking.manualConfirm, false);
            const [later] = await apart("2030-04-11", 1);
            const key = randomUUID();
            const auto = await ask(other, later, { note: "Dolazim s kćerkom." }, key);
            assert.equal(auto.status, 201);
            assert.deepEqual(
              [auto.data.entry.status, auto.data.entry.version, auto.data.entry.note],
              ["confirmed", 2, "Dolazim s kćerkom."],
            );
            assert.deepEqual(
              (await ask(other, later, { note: "Dolazim s kćerkom." }, key)).data,
              auto.data,
            );
            assert.deepEqual(
              (await events(auto.data.entry.id)).map((row) => [row.actor_user_id, row.action]),
              [
                [other.user.id, "create"],
                [professional.user.id, "approve"],
              ],
            );
            assert.deepEqual(
              (await activity(auto.data.entry.id)).map((row) => [
                row.version,
                row.action,
                row.recipient_id,
              ]),
              [
                [1, "request", professional.user.id],
                [2, "approve", other.user.id],
              ],
            );
            // A time that is taken is still refused.
            refused = await ask(customer, later);
            assert.deepEqual([refused.status, refused.data.code], [409, "SLOT_UNAVAILABLE"]);
            current = (await save({ manualConfirm: true })).data.settings;

            // T6: which visit this is, counted over what was confirmed or held before it.
            const before = (
              await pool.query(
                "SELECT count(*)::int AS n FROM booking_entry WHERE business_id=$1 AND customer_user_id=$2 AND status IN ('confirmed','completed') AND starts_at<$3",
                [business.id, other.user.id, r.startsAt],
              )
            ).rows[0].n;
            await pool.query(
              `INSERT INTO personal_profile(user_id,version,is_public) VALUES($1,1,true)
               ON CONFLICT (user_id) DO UPDATE SET is_public=true`,
              [other.user.id],
            );
            await pool.query(
              `INSERT INTO personal_profile_image(user_id,kind,bytes,mime,width,height,version)
               VALUES($1,'photo',decode('aabb','hex'),'image/webp',512,512,3)`,
              [other.user.id],
            );
            let rows = await calendar();
            const row = (id) => rows.find((item) => item.id === id);
            assert.deepEqual(
              [row(entry.id).visitCount, row(auto.data.entry.id).visitCount],
              [before + 1, before + 2],
            );
            assert.deepEqual(
              [row(entry.id).clientPhotoVersion, row(third.data.entry.id).clientPhotoVersion],
              [3, null],
            );
            await pool.query("UPDATE personal_profile SET is_public=false WHERE user_id=$1", [
              other.user.id,
            ]);
            rows = await calendar();
            assert.equal(row(entry.id).clientPhotoVersion, null);
            await pool.query("DELETE FROM personal_profile_image WHERE user_id=$1", [
              other.user.id,
            ]);
            // A client the owner wrote in is matched by phone; a block is nobody's visit.
            const [m1, m2, m3] = await apart("2030-04-12", 3);
            const manual = async (body) => {
              const result = await request("POST", `${ownerPath}/entries`, {
                actor: professional,
                key: randomUUID(),
                body: { ...body, configurationVersion: current.version },
              });
              assert.equal(result.status, 201);
              made.push(result.data.entry.id);
              return result.data.entry.id;
            };
            const walkIn = { kind: "manual", serviceId: service.id, clientName: "Amra" };
            const ids = [
              await manual({ ...walkIn, startsAt: m1.startsAt, clientPhone: "+387 61 111-222" }),
              await manual({ ...walkIn, startsAt: m2.startsAt, clientPhone: "+38761111222" }),
              await manual({ ...walkIn, startsAt: m3.startsAt }),
              await manual({
                kind: "block",
                startsAt: m3.endsAt,
                endsAt: new Date(Date.parse(m3.endsAt) + length).toISOString(),
              }),
            ];
            rows = await calendar();
            assert.deepEqual(
              ids.map((id) => row(id).visitCount),
              [1, 2, null, null],
            );

            // T7 in T1 and T2: the approved breaks and days off of the business.
            const details = await pool.query(
              `INSERT INTO directory_business_details(business_id,amenities,business_version,breaks,closures)
               SELECT id,'{}',version,$2::jsonb,$3::jsonb FROM directory_business WHERE id=$1`,
              [
                business.id,
                JSON.stringify([
                  { name: "Džuma namaz", weekdays: [5], startMinute: 720, endMinute: 810 },
                ]),
                JSON.stringify([
                  { name: "Prošli praznik", from: "2030-01-01", to: "2030-01-01" },
                  { name: "Bajram", from: "2030-04-13", to: "2030-04-14" },
                ]),
              ],
            );
            assert.equal(details.rowCount, 1);
            try {
              const told = (await request("GET", publicPath)).data.booking;
              assert.deepEqual(
                [told.breaks.map((item) => item.name), told.closures.map((item) => item.name)],
                [["Džuma namaz"], ["Bajram"]],
              );
              assert.deepEqual((await dayOf("2030-04-13", "&all=1")).slots, []);
              const friday = (await dayOf("2030-04-12", "&all=1")).slots;
              const zone = new Intl.DateTimeFormat("en-GB", {
                timeZone: current.timezone,
                hour: "2-digit",
                minute: "2-digit",
                hourCycle: "h23",
              });
              const minute = (iso) => {
                const [hour, min] = zone.format(new Date(iso)).split(":").map(Number);
                return hour * 60 + min;
              };
              assert.ok(friday.length > 0);
              assert.ok(
                friday.every((slot) => minute(slot.endsAt) <= 720 || minute(slot.startsAt) >= 810),
              );
              assert.ok(
                (await dayOf("2030-04-11")).slots.some(
                  (slot) => minute(slot.startsAt) >= 720 && minute(slot.startsAt) < 810,
                ),
              );

              // A split day: nothing is offered between its two parts, though the calendar is open.
              await pool.query("DELETE FROM directory_business_details WHERE business_id=$1", [
                business.id,
              ]);
              await pool.query(
                `INSERT INTO directory_business_details(business_id,amenities,business_version,timezone,hours)
                 SELECT id,'{}',version,$2,$3::jsonb FROM directory_business WHERE id=$1`,
                [
                  business.id,
                  current.timezone,
                  JSON.stringify(
                    [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
                      weekday,
                      windows: [
                        { startMinute: 480, endMinute: 720 },
                        { startMinute: 780, endMinute: 1200 },
                      ],
                    })),
                  ),
                ],
              );
              const split = (await dayOf("2030-04-11", "&all=1")).slots;
              assert.ok(split.length > 0);
              assert.ok(
                split.every((slot) => minute(slot.endsAt) <= 720 || minute(slot.startsAt) >= 780),
              );
            } finally {
              await pool.query("DELETE FROM directory_business_details WHERE business_id=$1", [
                business.id,
              ]);
            }
          } finally {
            // Leave the calendar and the settings as the cases after this one expect them.
            for (const id of made) {
              const left = await stored(id);
              if (left && ["requested", "confirmed"].includes(left.status))
                assert.equal(
                  (await act(professional, { id, version: left.version }, "cancel")).status,
                  200,
                );
            }
            const last = (await save({ manualConfirm: true, bufferMinutes: 0 })).data.settings;
            assert.deepEqual([last.manualConfirm, last.bufferMinutes], [true, 0]);
            await pool.query("DELETE FROM personal_profile_image WHERE user_id=$1", [
              other.user.id,
            ]);
            clock = beforeClock;
          }
        },
      );

      await t.test(
        "the calendar numbers the visits of a client exactly as counting them row by row",
        async () => {
          const phones = ["+387 61 111-222", "+38761111222", "061/333-444", "061333444", "nema"],
            members = [customer, other, paginationCustomer],
            statuses = ["confirmed", "completed", "requested", "cancelled", "declined"],
            ids = [];
          const add = async (n, startsAt, parallel) => {
            const kind = parallel ? "manual" : ["customer", "manual", "customer", "block"][n % 4],
              id = randomUUID();
            await pool.query(
              `INSERT INTO booking_entry(id,business_id,business_owner_user_id,business_title,customer_user_id,
                 created_by_user_id,kind,status,service_id,service_name,duration_minutes,timezone,starts_at,
                 ends_at,client_phone,parallel)
               VALUES($1,$2,$3,'Proba',$4,$3,$5,$6,$7,$8,$9,'Europe/Sarajevo',$10::timestamptz,
                 $10::timestamptz+interval '30 minutes',$11,$12)`,
              [
                id,
                business.id,
                professional.user.id,
                kind === "customer" ? members[(n >> 2) % 3].user.id : null,
                kind,
                kind === "block" ? "confirmed" : statuses[(n * 7) % 5],
                ...(kind === "block" ? [null, null, null] : [serviceId, "Pregled", 30]),
                startsAt,
                // Every sixth client the owner wrote in left no phone.
                kind === "manual" ? (phones[(n * 5) % 6] ?? null) : null,
                parallel,
              ],
            );
            ids.push(id);
          };
          try {
            for (let n = 0; n < 200; n++) {
              const startsAt = new Date(
                Date.UTC(2031, 3, 20 + (n >> 3), 8 + (n % 8)),
              ).toISOString();
              await add(n, startsAt, false);
              // Two of the same client at the same minute are told apart by their id.
              if (n % 9 === 0) await add(n, startsAt, true);
            }
            const seen = new Set();
            for (const [from, to] of [
              ["2031-04-20", "2031-05-01"],
              ["2031-05-01", "2031-06-01"],
            ]) {
              const range = [`${from}T00:00:00.000Z`, `${to}T00:00:00.000Z`];
              const { entries } = (
                await request("GET", `${ownerPath}/calendar?from=${range[0]}&to=${range[1]}`, {
                  actor: professional,
                })
              ).data;
              const { rows } = await pool.query(
                `SELECT e.id, CASE WHEN e.kind='block' OR (e.kind='manual' AND e.client_phone IS NULL) THEN NULL ELSE 1 + (
                   SELECT count(*)::int FROM booking_entry p
                   WHERE p.business_id=e.business_id AND p.id<>e.id AND p.kind=e.kind
                     AND p.status IN ('confirmed','completed') AND (p.starts_at,p.id) < (e.starts_at,e.id)
                     AND CASE WHEN e.kind='customer' THEN p.customer_user_id=e.customer_user_id
                         ELSE regexp_replace(p.client_phone,'[^0-9+]','','g')=regexp_replace(e.client_phone,'[^0-9+]','','g') END
                 ) END AS visit
                 FROM booking_entry e WHERE e.business_id=$1 AND e.starts_at<$3 AND e.ends_at>$2
                 ORDER BY e.starts_at,e.id`,
                [business.id, ...range],
              );
              assert.ok(rows.length > 80);
              assert.deepEqual(
                entries.map((entry) => ({ id: entry.id, visit: entry.visitCount })),
                rows,
              );
              for (const { visit } of rows) seen.add(visit);
            }
            assert.ok(seen.has(null) && seen.has(1) && Math.max(...seen) > 10);
          } finally {
            await pool.query("DELETE FROM booking_entry WHERE id=ANY($1::uuid[])", [ids]);
          }
        },
      );

      await testBusinessToday(t, { pool, accounts, operator, customer, business, baseURL });
      await testAccountHome(t, { pool, accounts, operator, customer, baseURL });
      await testAccommodation(t, {
        pool,
        auth,
        directory,
        baseURL,
        operator,
        owner: other,
        customer,
        other: paginationCustomer,
        unrelatedBusiness: business.id,
        waitForTwoWriters: () => waitForLockWaiters(pool, applicationName),
      });
      await testVehicleRentals(t, {
        pool,
        auth,
        directory,
        baseURL,
        operator,
        owner: paginationCustomer,
        customer,
        other,
        unrelatedBusiness: business.id,
        waitForTwoWriters: () => waitForLockWaiters(pool, applicationName),
      });
      await testRequestLimits(t, {
        pool,
        accounts,
        auth,
        directory,
        baseURL,
        operator,
        owner: paginationCustomer,
        customer,
      });
      await t.test(
        "booking activity follows the other party across all three calendars",
        async () => {
          for (const kind of ["service", "rental", "stay"]) {
            const { rows } = await pool.query(
              "SELECT action,owner_side,recipient_id FROM account_activity WHERE kind=$1",
              [kind],
            );
            assert.ok(rows.some((row) => row.action === "request" && row.owner_side));
            assert.ok(rows.some((row) => row.action === "approve" && !row.owner_side));
            assert.ok(rows.some((row) => row.action === "cancel"));
            assert.ok(rows.every((row) => row.recipient_id));
          }
          const unrelated = await pool.query(`SELECT count(*)::int AS n FROM account_activity a
          JOIN booking_entry e ON a.kind='service' AND e.id=a.subject_id WHERE e.kind<>'customer'`);
          assert.equal(unrelated.rows[0].n, 0);
          // Each kind of request also mails the business owner (booking-mail, owner-requested).
          for (const kind of ["service", "rental", "stay"]) {
            const request = (
              await pool.query(
                `SELECT a.subject_id,a.version,u.email,EXISTS(SELECT 1 FROM account_activity l
                   WHERE l.kind=a.kind AND l.subject_id=a.subject_id AND l.version>a.version) AS changed
                 FROM account_activity a
                 JOIN auth_user u ON u.id=a.recipient_id
                 WHERE a.kind=$1 AND a.action='request' AND a.owner_side
                   AND u.approval='approved' AND u."emailVerified"
                 ORDER BY a.created_at DESC LIMIT 1`,
                [kind],
              )
            ).rows[0];
            assert.ok(request, kind);
            const mails = [];
            const mail = (again) =>
              sendBookingMail(
                pool,
                baseURL,
                async (message) => {
                  mails.push(message);
                },
                {
                  category: kind,
                  bookingId: request.subject_id,
                  version: request.version,
                  previousStatus: null,
                },
                false,
                again,
              );
            // Tried again later, a mail about a request that has changed since is not sent.
            if (request.changed) assert.equal(await mail(true), "none");
            await mail(false);
            assert.deepEqual(
              mails.map((message) => [message.to, message.event]),
              [[request.email, "owner-requested"]],
              kind,
            );
          }
        },
      );
      await t.test(
        "revoked sessions cannot read or create bookings and the isolated fixture preserves other schemas",
        async () => {
          await accounts.decide(operator.headers, customer.user.id, {
            approval: "suspended",
            expected: "approved",
          });
          assert.equal((await request("GET", "/mine", { actor: customer })).status, 401);
          for (const view of ["upcoming", "history"])
            assert.equal(
              (await request("GET", `/mine?view=${view}`, { actor: customer })).status,
              401,
            );
          assert.equal(
            (
              await request("POST", `${publicPath}/requests`, {
                actor: customer,
                key: randomUUID(),
                body: quote(serviceId, "2030-01-09T09:00:00.000Z"),
              })
            ).status,
            401,
          );
          assert.equal(outboundAttempts, 0);
          assert.deepEqual(await outsideTables(administration, schema), outside);
        },
      );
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
