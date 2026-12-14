import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer, request as localHttpRequest } from "node:http";
import path from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { COMMUNITY_RULES_VERSION } from "../../src/lib/community-rules.ts";
import { integrationConfiguration } from "./postgres.test.mjs";

const baseURL = "https://auth-ci.ahibizz.invalid";
const email = "member@auth-fixture.invalid";
const pendingEmail = "pending@auth-fixture.invalid";
const password = "Only-a-fixture-password-194!";
const replacementPassword = "Replacement-fixture-password-295!";

class Cookies {
  values = new Map();

  read(response) {
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(";", 1)[0];
      const equals = pair.indexOf("=");
      const key = pair.slice(0, equals);
      const value = pair.slice(equals + 1);
      if (!value || /(?:^|;)\s*max-age=0(?:;|$)/i.test(line)) this.values.delete(key);
      else this.values.set(key, value);
    }
  }

  header() {
    return [...this.values].map(([key, value]) => `${key}=${value}`).join("; ");
  }

  clone() {
    const result = new Cookies();
    result.values = new Map(this.values);
    return result;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated ingress gates database auth buckets and preserves account guards", {
    timeout: 90000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env);
    const schema = `ci_auth_ingress_${randomBytes(10).toString("hex")}`;
    assert.match(schema, /^ci_auth_ingress_[a-f0-9]{20}$/);
    const { Pool } = await import("pg");
    const administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool;
    let created = false;
    let outside;
    let gateway;
    let upstream;
    const originalFetch = globalThis.fetch;
    let outboundAttempts = 0;
    const bridgeFailures = [];
    const forwarded = [];
    const fixtureEmail = "wrapped-member@auth-fixture.invalid";
    const missingEmail = "missing@auth-fixture.invalid";
    const clients = {
      a: "203.0.113.11",
      b: "203.0.113.12",
      concurrent: "203.0.113.13",
      account: "203.0.113.14",
    };
    let approvedActor;
    let approvedCookies;
    try {
      assert.deepEqual(
        (await administration.query("SELECT current_database() AS db, current_user AS role")).rows,
        [{ db: "ahibizz_ci", role: "ahibizz_ci" }],
      );
      assert.equal(
        (
          await administration.query(
            "SELECT count(*)::integer AS n FROM pg_namespace WHERE nspname=$1",
            [schema],
          )
        ).rows[0].n,
        0,
      );
      outside = await outsideTables(administration, schema);
      await administration.query(`CREATE SCHEMA "${schema}"`);
      created = true;
      pool = new Pool({
        ...configuration,
        max: 5,
        options: `-c search_path=${schema}`,
        application_name: "ahibizz-auth-ingress-ci",
      });
      pool.on("error", () => {});
      assert.equal((await pool.query("SELECT current_schema() AS name")).rows[0].name, schema);
      const migrations = await loadMigrations();
      assert.deepEqual(await runMigrations({ pool, migrations }), {
        applied: migrations.map(({ version }) => version),
      });
      assert.equal((await pool.query("SELECT count(*)::integer AS n FROM auth_user")).rows[0].n, 0);
      assert.equal(
        (await pool.query("SELECT count(*)::integer AS n FROM auth_rate_limit")).rows[0].n,
        0,
      );
      globalThis.fetch = async () => {
        outboundAttempts++;
        throw new Error("Outbound HTTP is prohibited in the isolated ingress fixture.");
      };
      const { origin, enforcementEnv, trustedEnforcementEnv } = await import(
        "../ingress-enforcement-fixtures.ts"
      );
      const { readIngressEnforcementPolicy, internalClientIpHeader } = await import(
        "../../scripts/ingress-policy.mjs"
      );
      const { createIngressForwarder } = await import("../../scripts/ingress-forwarder.mjs");
      const { readAuthIngressConfiguration } = await import("../../src/server/auth/ingress.ts");
      const { createAuthService, createAccountService, readCurrentAuthUser } = await import(
        "../../src/server/auth/index.ts"
      );
      const { createAuthHttpHandler } = await import("../../src/server/auth-http.ts");
      const { createAccountHttpHandler } = await import("../../src/server/account-http.ts");
      let authHttp;
      let accountHttp;
      let activeMode;
      upstream = createServer(async (request, response) => {
        try {
          forwarded.push({
            mode: activeMode,
            ip: request.headers[internalClientIpHeader],
            real: request.headers["x-real-ip"],
            forwardedFor: request.headers["x-forwarded-for"],
            other: request.headers["x-ahibizz-ingress-other"],
            host: request.headers.host,
            origin: request.headers.origin,
            referer: request.headers.referer,
          });
          assert.equal(request.headers.host, new URL(origin).host);
          assert.equal(request.headers["x-forwarded-host"], new URL(origin).host);
          assert.equal(request.headers["x-forwarded-proto"], "https");
          assert.equal(request.headers["x-forwarded-port"], "443");
          const headers = new Headers();
          for (let index = 0; index < request.rawHeaders.length; index += 2)
            headers.append(request.rawHeaders[index], request.rawHeaders[index + 1]);
          const chunks = [];
          for await (const chunk of request) chunks.push(chunk);
          const target = new URL(request.url, origin);
          const result = await (target.pathname.startsWith("/api/auth/") ? authHttp : accountHttp)(
            new Request(target, {
              method: request.method,
              headers,
              body: ["GET", "HEAD"].includes(request.method) ? undefined : Buffer.concat(chunks),
            }),
          );
          response.statusCode = result.status;
          for (const [name, value] of result.headers)
            if (name !== "set-cookie") response.setHeader(name, value);
          const cookies = result.headers.getSetCookie();
          if (cookies.length) response.setHeader("Set-Cookie", cookies);
          response.end(Buffer.from(await result.arrayBuffer()));
        } catch (error) {
          bridgeFailures.push(error);
          response.writeHead(500, { "Cache-Control": "no-store" });
          response.end("Isolated authentication bridge failed.");
        }
      });
      await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
      const internalPort = upstream.address().port;
      const mail = [];
      const secret = `ci-ingress-only-${randomBytes(32).toString("hex")}`;
      let publicPort;
      async function configure(parentEnv, mode) {
        if (gateway?.server.listening) await gateway.close(100);
        const ingress = readAuthIngressConfiguration(
          {
            ...parentEnv,
            NODE_ENV: "production",
            HOSTNAME: "127.0.0.1",
            PORT: String(internalPort),
            AHIBIZZ_INGRESS_PUBLIC_PORT: parentEnv.PORT,
            AHIBIZZ_INGRESS_WRAPPED: "true",
          },
          origin,
        );
        if (mode === "guard-only") assert.equal(ingress, null);
        else assert.deepEqual(ingress.ipAddressHeaders, [internalClientIpHeader]);
        const auth = createAuthService({
          pool,
          baseURL: origin,
          secret,
          production: true,
          ingress,
          sendEmail: async (message) => {
            assert.equal(message.to, fixtureEmail);
            assert.equal(new URL(message.url).origin, origin);
            mail.push(message);
          },
        });
        authHttp = createAuthHttpHandler({
          auth,
          baseURL: origin,
          readUser: (id) => readCurrentAuthUser(pool, id),
        });
        accountHttp = createAccountHttpHandler({
          service: createAccountService({ auth, pool }),
          baseURL: origin,
        });
        activeMode = mode;
        gateway = createIngressForwarder({ policy: readIngressEnforcementPolicy(parentEnv) });
        await new Promise((resolve) => gateway.server.listen(0, "127.0.0.1", resolve));
        publicPort = gateway.server.address().port;
      }
      const rows = async () =>
        (await pool.query("SELECT key,count FROM auth_rate_limit ORDER BY key")).rows;
      async function send(
        ip,
        route = "/api/auth/sign-in/email",
        {
          method = "POST",
          body = { email: missingEmail, password },
          cookies,
          headers = [],
          requestOrigin = origin,
          requestHost = `127.0.0.1:${publicPort}`,
          requestReferer = `${requestOrigin}/source`,
          localAddress = "127.0.0.1",
        } = {},
      ) {
        const target = new URL(route, origin);
        assert.equal(target.origin, origin);
        const data = method === "GET" ? undefined : Buffer.from(JSON.stringify(body));
        const result = await new Promise((resolve, reject) => {
          const request = localHttpRequest(
            {
              hostname: "127.0.0.1",
              port: publicPort,
              localAddress,
              method,
              path: target.pathname + target.search,
              agent: false,
              headers: [
                "Host",
                requestHost,
                "Origin",
                requestOrigin,
                "Referer",
                requestReferer,
                "User-Agent",
                "AhiBizz isolated ingress authentication test",
                "X-Real-IP",
                ip,
                ...(data
                  ? ["Content-Type", "application/json", "Content-Length", String(data.length)]
                  : []),
                ...(cookies?.header() ? ["Cookie", cookies.header()] : []),
                ...headers,
              ],
            },
            (response) => {
              const chunks = [];
              response.on("data", (chunk) => chunks.push(chunk));
              response.on("error", reject);
              response.on("end", () =>
                resolve({
                  status: response.statusCode,
                  headers: response.headers,
                  body: Buffer.concat(chunks).toString("utf8"),
                }),
              );
            },
          );
          request.setTimeout(10000, () =>
            request.destroy(new Error("Isolated ingress request timed out.")),
          );
          request.on("error", reject);
          request.end(data);
        });
        cookies?.read({ headers: { getSetCookie: () => result.headers["set-cookie"] ?? [] } });
        assert.equal(result.headers["cache-control"], "no-store");
        assert.doesNotMatch(result.body, /"(?:token|password|accessToken|refreshToken)"\s*:/);
        assert.equal(result.body.includes(password), false);
        return {
          ...result,
          data:
            (result.status < 300 || result.status >= 400) &&
            result.headers["content-type"]?.includes("application/json")
              ? JSON.parse(result.body)
              : null,
        };
      }
      await configure(enforcementEnv(internalPort), "guard-only");
      await t.test(
        "guard-only mode strips forged headers and retains the unchanged shared database fallback",
        async () => {
          for (let index = 0; index < 10; index++) {
            const client = index % 2 === 0 ? clients.a : clients.b;
            const result = await send(client, undefined, {
              headers: [
                "X-AhiBizz-Ingress-Client-IP",
                `198.51.100.${index + 1}`,
                "X-Forwarded-For",
                client,
                "X-AhiBizz-Ingress-Other",
                "forged",
              ],
            });
            assert.equal(result.status, 401);
            const counters = await rows();
            assert.equal(counters.length, 1);
            assert.equal(counters[0].count, index + 1);
          }
          const unchanged = await rows();
          assert.equal((await send(clients.a)).status, 429);
          assert.equal((await send(clients.b)).status, 429);
          assert.deepEqual(await rows(), unchanged);
          assert.equal(mail.length, 0);
          assert.equal(forwarded.filter(({ mode }) => mode === "guard-only").length, 12);
        },
      );
      // This positive mode uses only a deliberately synthetic app-specific ACL fixture.
      // It proves the conditional code path, not any actual provider isolation.
      await configure(trustedEnforcementEnv(internalPort), "synthetic-attested");
      await t.test(
        "one client reaches ten database-backed attempts despite changing forged headers; another stays independent",
        async () => {
          const before = await rows();
          const prior = new Set(before.map(({ key }) => key));
          const first = await send(clients.a, undefined, {
            headers: ["X-AhiBizz-Ingress-Client-IP", clients.b, "X-Forwarded-For", clients.b],
          });
          assert.equal(first.status, 401);
          const [initial] = (await rows()).filter(({ key }) => !prior.has(key));
          assert.ok(initial);
          assert.equal(initial.count, 1);
          for (let index = 1; index < 10; index++) {
            const result = await send(clients.a, undefined, {
              headers: [
                "X-AhiBizz-Ingress-Client-IP",
                `198.51.100.${index}`,
                "X-Forwarded-For",
                `${clients.b}, 127.0.0.1`,
                "X-AhiBizz-Ingress-Other",
                "forged",
              ],
            });
            assert.equal(result.status, 401);
          }
          assert.deepEqual(
            (await rows()).filter(({ key }) => !prior.has(key)),
            [{ key: initial.key, count: 10 }],
          );
          const limited = await send(clients.a, undefined, {
            headers: ["X-AhiBizz-Ingress-Client-IP", clients.b, "X-Forwarded-For", clients.b],
          });
          assert.equal(limited.status, 429);
          assert.ok(Number(limited.headers["x-retry-after"]) > 0);
          assert.equal(
            (
              await send(clients.b, undefined, {
                headers: ["X-AhiBizz-Ingress-Client-IP", clients.a, "X-Forwarded-For", clients.a],
              })
            ).status,
            401,
          );
          const counters = (await rows()).filter(({ key }) => !prior.has(key));
          assert.equal(counters.length, 2);
          assert.equal(counters.find((row) => row.key === initial.key).count, 10);
          assert.equal(counters.find((row) => row.key !== initial.key).count, 1);
          assert.deepEqual(
            (await rows()).filter(({ key }) => prior.has(key)),
            before,
          );
        },
      );
      await t.test(
        "untrusted socket and duplicate real-IP requests never consume a forged auth bucket",
        async () => {
          const before = await rows();
          const count = forwarded.length;
          assert.equal(
            (
              await send(clients.b, undefined, {
                localAddress: "127.0.0.2",
                headers: ["X-AhiBizz-Ingress-Client-IP", clients.a, "X-Forwarded-For", clients.a],
              })
            ).status,
            403,
          );
          assert.equal(
            (
              await send(clients.b, undefined, {
                headers: ["X-Real-IP", clients.a],
              })
            ).status,
            400,
          );
          assert.deepEqual(await rows(), before);
          assert.equal(forwarded.length, count);
        },
      );
      await t.test(
        "concurrent requests share one atomic database counter without allowing more than ten",
        async () => {
          const prior = new Set((await rows()).map(({ key }) => key));
          const attempts = await Promise.all(
            Array.from({ length: 16 }, (_, index) =>
              send(clients.concurrent, undefined, {
                headers: ["X-AhiBizz-Ingress-Client-IP", `198.51.100.${index + 20}`],
              }),
            ),
          );
          assert.equal(attempts.filter(({ status }) => status === 401).length, 10);
          assert.equal(attempts.filter(({ status }) => status === 429).length, 6);
          const next = (await rows()).filter(({ key }) => !prior.has(key));
          assert.equal(next.length, 1);
          assert.equal(next[0].count, 10);
        },
      );
      await t.test(
        "wrapped account traffic retains origin, role, verification, approval and expected-actor guards",
        async () => {
          const beforeCounters = await rows();
          const signup = {
            name: "Wrapped Fixture Member",
            email: fixtureEmail,
            password,
            rulesVersion: COMMUNITY_RULES_VERSION,
          };
          assert.equal(
            (
              await send(clients.account, "/api/auth/sign-up/email", {
                body: signup,
                requestOrigin: "https://untrusted.invalid",
                requestHost: "container_name:43127",
              })
            ).status,
            403,
          );
          assert.equal(forwarded.at(-1).origin, "https://untrusted.invalid");
          assert.equal(forwarded.at(-1).referer, "https://untrusted.invalid/source");
          assert.equal(
            (
              await send(clients.account, "/api/auth/sign-up/email", {
                body: { ...signup, role: "owner", approval: "approved", emailVerified: true },
              })
            ).status,
            400,
          );
          // Registration without the community rules in force makes no account either.
          for (const rulesVersion of [undefined, "2026-10-01"]) {
            const refused = await send(clients.account, "/api/auth/sign-up/email", {
              body: { ...signup, rulesVersion },
            });
            assert.equal(refused.status, 409);
            assert.deepEqual(refused.data, { code: "RULES_VERSION_CHANGED" });
          }
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM auth_user")).rows[0].n,
            0,
          );
          assert.equal(mail.length, 0);
          assert.deepEqual(await rows(), beforeCounters);
          const cookies = new Cookies();
          assert.equal(
            (await send(clients.account, "/api/auth/sign-up/email", { body: signup, cookies }))
              .status,
            200,
          );
          const user = (await pool.query('SELECT id,role,approval,"emailVerified" FROM auth_user'))
            .rows[0];
          assert.deepEqual(user, {
            id: user.id,
            role: "member",
            approval: "approved",
            emailVerified: false,
          });
          assert.deepEqual(
            (await pool.query("SELECT account_id, rules_version FROM community_rules_acceptance"))
              .rows,
            [{ account_id: user.id, rules_version: COMMUNITY_RULES_VERSION }],
          );
          assert.equal(mail.length, 1);
          const credentials = { email: fixtureEmail, password };
          assert.equal(
            (await send(clients.account, undefined, { body: credentials, cookies })).status,
            403,
          );
          const verified = await send(clients.account, mail[0].url, { method: "GET", cookies });
          assert.ok([200, 302].includes(verified.status));
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM auth_session")).rows[0].n,
            0,
          );
          // An account that still waits from before 2026-12-06 is refused as before.
          await pool.query("UPDATE auth_user SET approval='pending' WHERE id=$1", [user.id]);
          assert.equal(
            (await send(clients.account, undefined, { body: credentials, cookies })).status,
            403,
          );
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM auth_session")).rows[0].n,
            0,
          );
          // A fresh sign-up is active at once: confirming the address is all it takes.
          await pool.query("UPDATE auth_user SET approval='approved' WHERE id=$1", [user.id]);
          const signedIn = await send(clients.account, undefined, { body: credentials, cookies });
          assert.equal(signedIn.status, 200);
          assert.ok(signedIn.headers["set-cookie"]?.length > 0);
          for (const cookie of signedIn.headers["set-cookie"]) {
            assert.match(cookie, /;\s*HttpOnly(?:;|$)/i);
            assert.match(cookie, /;\s*Secure(?:;|$)/i);
            assert.match(cookie, /;\s*SameSite=Lax(?:;|$)/i);
            assert.doesNotMatch(cookie, /127\.0\.0\.1|container_name/);
          }
          const current = await send(clients.account, "/api/auth/get-session", {
            method: "GET",
            cookies,
          });
          assert.equal(current.data.user.id, user.id);
          assert.equal(current.data.user.role, "member");
          const own = await send(clients.account, "/api/account", {
            method: "GET",
            cookies,
            headers: ["X-AhiBizz-Account-ID", user.id],
          });
          assert.equal(own.status, 200);
          assert.equal(own.data.account.id, user.id);
          const switched = await send(clients.account, "/api/account", {
            method: "GET",
            cookies,
            headers: ["X-AhiBizz-Account-ID", "another-fixture-actor"],
          });
          assert.equal(switched.status, 401);
          assert.equal(switched.data.code, "ACCOUNT_IDENTITY_CHANGED");
          approvedActor = user.id;
          approvedCookies = cookies;
        },
      );
      await configure(enforcementEnv(internalPort), "guard-only");
      await t.test(
        "guard-only mode preserves the real session and expected-account authority after reconfiguration",
        async () => {
          assert.ok(approvedActor);
          assert.ok(approvedCookies?.header());
          const current = await send(clients.account, "/api/auth/get-session", {
            method: "GET",
            cookies: approvedCookies,
            headers: ["X-AhiBizz-Ingress-Client-IP", clients.b, "X-Forwarded-For", clients.b],
          });
          assert.equal(current.data.user.id, approvedActor);
          assert.equal(current.data.user.role, "member");
          const own = await send(clients.account, "/api/account", {
            method: "GET",
            cookies: approvedCookies,
            headers: ["X-AhiBizz-Account-ID", approvedActor],
          });
          assert.equal(own.status, 200);
          assert.equal(own.data.account.id, approvedActor);
          const switched = await send(clients.account, "/api/account", {
            method: "GET",
            cookies: approvedCookies,
            headers: ["X-AhiBizz-Account-ID", "another-fixture-actor"],
          });
          assert.equal(switched.status, 401);
          assert.equal(switched.data.code, "ACCOUNT_IDENTITY_CHANGED");
          assert.equal(mail.length, 1);
        },
      );
      assert.equal(bridgeFailures.length, 0);
      assert.ok(forwarded.length > 30);
      for (const entry of forwarded) {
        if (entry.mode === "guard-only") assert.equal(entry.ip, undefined);
        else {
          assert.equal(entry.mode, "synthetic-attested");
          assert.ok(Object.values(clients).includes(entry.ip));
        }
        assert.equal(entry.real, undefined);
        assert.equal(entry.forwardedFor, undefined);
        assert.equal(entry.other, undefined);
      }
      assert.equal(outboundAttempts, 0);
      assert.deepEqual(await outsideTables(administration, schema), outside);
    } finally {
      if (gateway?.server.listening) await gateway.close(100);
      if (upstream?.listening) {
        upstream.closeAllConnections();
        await new Promise((resolve, reject) =>
          upstream.close((error) => (error ? reject(error) : resolve())),
        );
      }
      globalThis.fetch = originalFetch;
      try {
        if (pool) await pool.end();
        if (created) {
          const owner = (
            await administration.query(
              "SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname=$1",
              [schema],
            )
          ).rows[0]?.owner;
          assert.equal(owner, "ahibizz_ci");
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

async function outsideTables(pool, schema) {
  return (
    await pool.query(
      "SELECT schemaname, tablename FROM pg_catalog.pg_tables WHERE schemaname !~ '^pg_' AND schemaname <> 'information_schema' AND schemaname <> $1 ORDER BY schemaname, tablename",
      [schema],
    )
  ).rows;
}

async function exactSessionWaiter(pool, blockerPid, settled) {
  const deadline = Date.now() + 750;
  while (Date.now() < deadline) {
    const waiting = (
      await pool.query(
        "SELECT xact_start FROM pg_stat_activity WHERE datname=current_database() AND application_name='ahibizz-auth-ci' AND wait_event_type='Lock' AND $1=ANY(pg_blocking_pids(pid))",
        [blockerPid],
      )
    ).rows;
    if (waiting.length === 1) return waiting[0].xact_start;
    assert.equal(settled(), false, "The account action must wait on the exact held session row.");
    await delay(10);
  }
  throw new Error("Account authority did not reach the held exact-session lock.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated Better Auth account and session lifecycle", { timeout: 90000 }, async (t) => {
    // Guard the destination before importing/constructing any authentication service.
    const configuration = integrationConfiguration(process.env);
    const schema = `ci_auth_${randomBytes(10).toString("hex")}`;
    assert.match(schema, /^ci_auth_[a-f0-9]{20}$/);
    const { Pool } = await import("pg");
    const administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool;
    let created = false;
    let outside;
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
      outside = await outsideTables(administration, schema);
      await administration.query(`CREATE SCHEMA "${schema}"`);
      created = true;
      pool = new Pool({
        ...configuration,
        max: 5,
        options: `-c search_path=${schema}`,
        application_name: "ahibizz-auth-ci",
      });
      pool.on("error", () => {});
      assert.equal((await pool.query("SELECT current_schema() AS name")).rows[0].name, schema);
      const migrations = await loadMigrations();
      assert.deepEqual(
        migrations.map((row) => row.version),
        [
          "0001_platform.sql",
          "0002_auth.sql",
          "0003_account_management.sql",
          "0004_directory.sql",
          "0005_booking.sql",
          "0006_personal_profiles.sql",
          "0007_people_connections.sql",
          "0008_business_media.sql",
          "0009_messaging.sql",
          "0010_billing.sql",
          "0011_business_details.sql",
          "0012_business_reviews.sql",
          "0013_business_favorites.sql",
          "0014_business_ownership.sql",
          "0015_profile_verification.sql",
          "0016_vehicle_rentals.sql",
          "0017_accommodation.sql",
          "0018_directory_revisions.sql",
          "0019_account_approval_email.sql",
          "0020_push_devices.sql",
          "0021_paypal_checkout.sql",
          "0022_dodo_test_checkout.sql",
          "0023_sandbox_package_contracts.sql",
          "0024_sandbox_subscription_settlement_hold.sql",
          "0025_support_requests.sql",
          "0026_community_rules.sql",
          "0027_live_package_contracts.sql",
          "0028_marketing_offers.sql",
          "0029_marketing_online_checkout.sql",
          "0030_production_orders.sql",
          "0031_directory_removal.sql",
          "0032_ahi_credit_wallet.sql",
          "0033_wallet_category_promotion.sql",
          "0034_wallet_package_periods.sql",
          "0035_marketing_campaign_briefs.sql",
          "0036_ad_delivery.sql",
          "0037_ad_rate_card.sql",
          "0038_marketing_ad_asset.sql",
          "0039_ad_audience_preferences.sql",
          "0040_ad_audience_sample.sql",
          "0041_ad_geo_schedule.sql",
          "0042_ad_sample_devices.sql",
          "0043_people_blocks.sql",
          "0044_business_reels.sql",
          "0045_content_hub.sql",
          "0046_saved_searches.sql",
          "0047_paid_business_reels.sql",
          "0048_account_activity.sql",
          "0049_reel_engagement.sql",
          "0050_reel_reports.sql",
          "0051_account_erasure.sql",
          "0052_bank_credit_topups.sql",
          "0053_production_credit_purchases.sql",
          "0054_promotions.sql",
          "0055_reel_lifetime.sql",
          "0056_business_content_erasure.sql",
          "0057_drop_paypal_archive.sql",
          "0058_account_packages.sql",
          "0059_administration_account.sql",
          "0060_view_counts.sql",
          "0061_business_menu.sql",
          "0062_privacy_and_notification_choices.sql",
          "0063_business_analytics.sql",
          "0064_attempt_limits.sql",
          "0065_review_replies.sql",
          "0066_sisters_benefits.sql",
          "0067_investor_applications.sql",
          "0068_preregistrations.sql",
          "0069_opening_mail.sql",
          "0070_unit_limits_by_package.sql",
          "0071_warnings_and_inspection.sql",
          "0072_review_trust.sql",
          "0073_member_number.sql",
          "0074_home_rows.sql",
          "0075_home_featured.sql",
          "0076_category_taxonomy.sql",
          "0077_account_notice_mail.sql",
          "0078_preregistration_publish.sql",
          "0079_dodo_memberships.sql",
          "0080_preregistration_public_profiles.sql",
          "0081_native_push_devices.sql",
          "0082_connection_notifications.sql",
          "0083_review_any_length.sql",
          "0084_ahi_credits.sql",
          "0085_sponsored_credits.sql",
          "0086_sponsored_notice_mail.sql",
          "0087_social_posts.sql",
          "0088_social_post_notice.sql",
          "0089_business_subcategories.sql",
          "0090_landing_images.sql",
          "0091_business_price_9990.sql",
          "0092_saved_lists.sql",
          "0093_gallery_order.sql",
          "0094_stay_guests.sql",
          "0095_stay_rules.sql",
          "0096_message_images.sql",
          "0097_app_news.sql",
          "0098_reported_conversation_views.sql",
          "0099_reported_conversation_until_deleted.sql",
        ],
      );
      assert.deepEqual(await runMigrations({ pool, migrations }), {
        applied: migrations.map((row) => row.version),
      });
      assert.deepEqual(await runMigrations({ pool, migrations }), { applied: [] });
      for (const table of [
        "auth_user",
        "auth_session",
        "auth_account",
        "auth_verification",
        "auth_rate_limit",
        "auth_account_preferences",
        "auth_account_audit",
      ]) {
        assert.equal(
          (await pool.query(`SELECT count(*)::integer AS n FROM ${table}`)).rows[0].n,
          0,
        );
      }

      // Requests dispatch in-process to the real library handler. No external fetch or SMTP is used.
      globalThis.fetch = async () => {
        outboundAttempts++;
        throw new Error("Outbound HTTP is not permitted in the authentication fixture.");
      };
      const {
        createAuthService,
        readCurrentAuthUser,
        createAccountService,
        bootstrapInitialOwner,
        AccountAccessError,
      } = await import("../../src/server/auth/index.ts");
      const mail = [];
      const auth = createAuthService({
        pool,
        baseURL,
        secret: `ci-only-${randomBytes(32).toString("hex")}`,
        production: true,
        sendEmail: async (message) => {
          assert.ok([email, pendingEmail].includes(message.to));
          assert.equal(new URL(message.url).origin, baseURL);
          assert.ok(["verification", "password-reset"].includes(message.kind));
          mail.push(message);
        },
      });
      const { createAuthHttpHandler } = await import("../../src/server/auth-http.ts");
      const http = createAuthHttpHandler({
        auth,
        baseURL,
        readUser: (id) => readCurrentAuthUser(pool, id),
      });
      const accounts = createAccountService({ auth, pool });
      const { createAccountHttpHandler } = await import("../../src/server/account-http.ts");
      const accountHttp = createAccountHttpHandler({ service: accounts, baseURL });
      const accountHeaders = (cookies) =>
        new Headers({ origin: baseURL, cookie: cookies.header() });
      const denied = (operation, status, code) =>
        assert.rejects(
          operation,
          (error) =>
            error instanceof AccountAccessError &&
            error.status === status &&
            (!code || error.code === code),
        );
      async function request(
        method,
        route,
        { body, cookies, origin = baseURL, expectedAccountId } = {},
      ) {
        const url = new URL(route, baseURL);
        assert.equal(url.origin, baseURL);
        const headers = new Headers({
          origin,
          "user-agent": "AhiBizz isolated authentication test",
        });
        if (body !== undefined) headers.set("content-type", "application/json");
        if (cookies?.header()) headers.set("cookie", cookies.header());
        if (expectedAccountId !== undefined) headers.set("X-AhiBizz-Account-ID", expectedAccountId);
        const handler = url.pathname.startsWith("/api/auth/") ? http : accountHttp;
        const response = await handler(
          new Request(url, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
          }),
        );
        cookies?.read(response);
        const data =
          (response.status < 300 || response.status >= 400) &&
          response.headers.get("content-type")?.includes("application/json")
            ? await response.clone().json()
            : null;
        assert.equal(response.headers.get("cache-control"), "no-store");
        if (response.ok && method === "POST") assert.deepEqual(data, { ok: true });
        assert.doesNotMatch(
          JSON.stringify(data),
          /"(?:token|password|accessToken|refreshToken)"\s*:/,
        );
        return { response, data };
      }
      async function session(cookies) {
        const result = await request("GET", "/api/auth/get-session", { cookies });
        assert.equal(result.response.status, 200);
        return result.data;
      }
      async function users() {
        return (
          await pool.query(
            'SELECT id, email, "emailVerified", role, approval FROM auth_user ORDER BY id',
          )
        ).rows;
      }
      const insertSession = (id) =>
        pool.query(
          'INSERT INTO auth_session (id, "expiresAt", token, "userId") VALUES ($1, now() + interval \'1 day\', $2, $3) RETURNING id',
          [`db-probe-${randomBytes(12).toString("hex")}`, randomBytes(24).toString("hex"), id],
        );
      const ineligibleInsert = (id) =>
        assert.rejects(
          () => insertSession(id),
          (error) => error.code === "28000",
        );
      const first = new Cookies();
      const second = new Cookies();
      let userId;
      let passwordHash;

      await t.test("account HTTP reads require an authenticated session", async () => {
        assert.equal((await request("GET", "/api/account")).response.status, 401);
        assert.equal((await request("GET", "/api/admin/accounts")).response.status, 401);
      });

      const acceptances = async (id) =>
        (
          await pool.query(
            "SELECT rules_version, accepted_at::text FROM community_rules_acceptance WHERE account_id=$1 ORDER BY rules_version",
            [id],
          )
        ).rows;

      await t.test(
        "registration without the community rules in force makes no account and sends nothing",
        async () => {
          const limits = async () =>
            (await pool.query("SELECT count(*)::integer AS n FROM auth_rate_limit")).rows[0].n;
          const counted = await limits();
          const details = { name: "Fixture Member", email, password };
          for (const rulesVersion of [undefined, "", "2026-10-01", ` ${COMMUNITY_RULES_VERSION}`]) {
            const refused = await request("POST", "/api/auth/sign-up/email", {
              body: { ...details, rulesVersion },
            });
            assert.equal(refused.response.status, 409, String(rulesVersion));
            assert.deepEqual(refused.data, { code: "RULES_VERSION_CHANGED" });
          }
          // The form's request was refused before the library, so nothing was counted against it.
          assert.equal(await limits(), counted);
          // The library refuses the same for any caller that does not come through the form.
          for (const body of [details, { ...details, rulesVersion: "2026-10-01" }])
            await assert.rejects(
              () => auth.api.signUpEmail({ body }),
              (error) => error.statusCode === 409 && error.body?.code === "RULES_VERSION_CHANGED",
            );
          assert.deepEqual(await users(), []);
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM community_rules_acceptance"))
              .rows[0].n,
            0,
          );
          assert.equal(mail.length, 0);
        },
      );

      await t.test(
        "forged authority is rejected before creation; signup stores an approved unverified member",
        async () => {
          const forged = await request("POST", "/api/auth/sign-up/email", {
            body: {
              name: "Fixture Member",
              email,
              password,
              role: "owner",
              approval: "approved",
              emailVerified: true,
            },
          });
          assert.equal(forged.response.status, 400);
          assert.deepEqual(await users(), []);
          assert.equal(mail.length, 0);
          const signup = await request("POST", "/api/auth/sign-up/email", {
            body: {
              name: "Fixture Member",
              email,
              password,
              rulesVersion: COMMUNITY_RULES_VERSION,
            },
            cookies: first,
          });
          assert.equal(signup.response.status, 200);
          const rows = await users();
          assert.equal(rows.length, 1);
          userId = rows[0].id;
          // The rules accepted in the form's own step are on record with their version and time.
          const accepted = await acceptances(userId);
          assert.equal(accepted.length, 1);
          assert.equal(accepted[0].rules_version, COMMUNITY_RULES_VERSION);
          assert.ok(Math.abs(Date.now() - new Date(accepted[0].accepted_at).getTime()) < 60000);
          // Registering again with the same address answers the same and writes nothing more.
          const repeated = await request("POST", "/api/auth/sign-up/email", {
            body: {
              name: "Someone Else",
              email,
              password: replacementPassword,
              rulesVersion: COMMUNITY_RULES_VERSION,
            },
          });
          assert.equal(repeated.response.status, 200);
          assert.equal((await users()).length, 1);
          assert.deepEqual(await acceptances(userId), accepted);
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM community_rules_acceptance"))
              .rows[0].n,
            1,
          );
          assert.deepEqual(rows[0], {
            id: userId,
            email,
            emailVerified: false,
            role: "member",
            approval: "approved",
          });
          assert.equal(mail.length, 1);
          assert.equal(mail[0].kind, "verification");
          passwordHash = (
            await pool.query(
              'SELECT password FROM auth_account WHERE "userId" = $1 AND "providerId" = $2',
              [userId, "credential"],
            )
          ).rows[0].password;
          assert.equal(typeof passwordHash, "string");
          assert.ok(passwordHash.length > 32 && !passwordHash.includes(password));
          assert.equal(await session(first), null);
          await ineligibleInsert(userId);
          // From here the fixture stands for an account that still waits from before 2026-12-06.
          await pool.query("UPDATE auth_user SET approval = 'pending' WHERE id = $1", [userId]);
          await ineligibleInsert(userId);
        },
      );

      await t.test(
        "verification changes the real user but neither unverified nor pending login creates a session",
        async () => {
          assert.equal(
            (
              await request("POST", "/api/auth/sign-in/email", {
                body: { email, password },
                cookies: first,
              })
            ).response.status,
            403,
          );
          const verified = await request("GET", mail[0].url, { cookies: first });
          assert.ok([200, 302].includes(verified.response.status));
          assert.equal((await users())[0].emailVerified, true);
          assert.equal((await users())[0].approval, "pending");
          await ineligibleInsert(userId);
          assert.equal(
            (
              await request("POST", "/api/auth/sign-in/email", {
                body: { email, password },
                cookies: first,
              })
            ).response.status,
            403,
          );
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM auth_session")).rows[0].n,
            0,
          );
        },
      );

      await t.test(
        "fixture-only approval permits two independent sessions and fresh user reads",
        async () => {
          assert.equal(
            (await pool.query("UPDATE auth_user SET approval = 'approved' WHERE id = $1", [userId]))
              .rowCount,
            1,
          );
          const probe = await insertSession(userId);
          assert.equal(probe.rowCount, 1);
          assert.equal(
            (await pool.query("DELETE FROM auth_session WHERE id = $1", [probe.rows[0].id]))
              .rowCount,
            1,
          );
          assert.equal(
            (
              await request("POST", "/api/auth/sign-in/email", {
                body: { email, password },
                cookies: first,
              })
            ).response.status,
            200,
          );
          const original = await auth.api.getSession({ headers: accountHeaders(first) });
          const exposed = await session(first);
          assert.equal(exposed.user.id, userId);
          assert.deepEqual(Object.keys(exposed.session), ["expiresAt"]);
          assert.equal(original.user.id, userId);
          assert.equal(original.user.role, "member");
          const lifetime = new Date(original.session.expiresAt).getTime() - Date.now();
          assert.ok(lifetime > 29 * 86400000 && lifetime <= 30 * 86400000);
          assert.equal(
            (
              await request("POST", "/api/auth/sign-in/email", {
                body: { email, password },
                cookies: second,
              })
            ).response.status,
            200,
          );
          const additional = await auth.api.getSession({ headers: accountHeaders(second) });
          assert.notEqual(original.session.id, additional.session.id);
          assert.equal(
            (await auth.api.getSession({ headers: accountHeaders(first) })).session.id,
            original.session.id,
          );
          assert.equal((await readCurrentAuthUser(pool, userId)).approval, "approved");
          const profile = await accounts.read(accountHeaders(first));
          assert.equal(profile.id, userId);
          assert.deepEqual(
            Object.keys(profile).sort(),
            [
              "appearance",
              "approval",
              "email",
              "emailVerified",
              "id",
              "locale",
              "name",
              "role",
            ].sort(),
          );
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM auth_session")).rows[0].n,
            2,
          );
        },
      );

      await t.test(
        "a member who accepted the rules while registering is not asked again; an account without that record still is",
        async () => {
          const { createCommunityRulesService, communityRulesRequest, contributionPermission } =
            await import("../../src/server/community-rules.ts");
          const rules = createCommunityRulesService(auth, pool);
          const address = new URL("/api/community-rules", baseURL);
          const headers = (extra = {}) =>
            new Headers({
              origin: baseURL,
              cookie: first.header(),
              "X-AhiBizz-Account-ID": userId,
              ...extra,
            });
          // What CommunityRulesPrompt reads when a page opens, and what guards a contribution.
          const asked = async () =>
            (
              await communityRulesRequest(
                new Request(address, { headers: headers() }),
                baseURL,
                rules,
              )
            ).json();
          const contribution = () =>
            contributionPermission(
              new Request(address, { method: "POST", headers: headers() }),
              baseURL,
              rules,
            );
          const registered = await acceptances(userId);
          assert.deepEqual(await asked(), { accepted: true, version: COMMUNITY_RULES_VERSION });
          assert.equal(await contribution(), null);
          // An account made before registration had the step has no record: it is asked.
          await pool.query("DELETE FROM community_rules_acceptance WHERE account_id=$1", [userId]);
          assert.deepEqual(await asked(), { accepted: false, version: COMMUNITY_RULES_VERSION });
          assert.equal((await contribution()).status, 428);
          // So is one whose record is of an earlier version of the rules.
          await pool.query(
            "INSERT INTO community_rules_acceptance(account_id,rules_version) VALUES($1,$2)",
            [userId, "2026-10-01"],
          );
          assert.equal((await asked()).accepted, false);
          assert.equal((await contribution()).status, 428);
          // Accepting where it is asked works as before, and only with the version in force.
          const accept = (version) =>
            communityRulesRequest(
              new Request(address, {
                method: "POST",
                headers: headers({ "X-AhiBizz-Community-Rules": version }),
              }),
              baseURL,
              rules,
            );
          assert.equal((await accept("2026-10-01")).status, 409);
          assert.equal((await asked()).accepted, false);
          assert.equal((await accept(COMMUNITY_RULES_VERSION)).status, 200);
          assert.deepEqual(await asked(), { accepted: true, version: COMMUNITY_RULES_VERSION });
          assert.equal(await contribution(), null);
          assert.deepEqual(
            (await acceptances(userId)).map((row) => row.rules_version),
            ["2026-10-01", COMMUNITY_RULES_VERSION],
          );
          // The fixture goes on as registration left it.
          await pool.query("DELETE FROM community_rules_acceptance WHERE account_id=$1", [userId]);
          await pool.query(
            "INSERT INTO community_rules_acceptance(account_id,rules_version,accepted_at) VALUES($1,$2,$3)",
            [userId, registered[0].rules_version, registered[0].accepted_at],
          );
          assert.deepEqual(await acceptances(userId), registered);
        },
      );

      await t.test(
        "the app signs in through the website once, only with its own verifier, never past approval",
        async () => {
          const sha = (value, encoding) => createHash("sha256").update(value).digest(encoding);
          const pair = () => {
            const verifier = randomBytes(32).toString("base64url");
            return { verifier, challenge: sha(verifier, "base64url") };
          };
          const start = (cookies, body) =>
            auth.api.startAppHandoff({ headers: accountHeaders(cookies), body });
          const exchange = (cookies, body, origin) =>
            request("POST", "/api/auth/app-handoff/exchange", { body, cookies, origin });
          const codes = async () =>
            (
              await pool.query(
                "SELECT identifier, value FROM auth_verification WHERE identifier LIKE 'app-handoff:%'",
              )
            ).rows;
          const sessions = async () =>
            (await pool.query("SELECT count(*)::integer AS n FROM auth_session")).rows[0].n;
          const before = await sessions();

          // Starting is for the server's own confirmation form; HTTP never reaches it.
          assert.equal(
            (
              await request("POST", "/api/auth/app-handoff/start", {
                body: { challenge: pair().challenge, account: userId },
                cookies: first,
              })
            ).response.status,
            404,
          );
          await assert.rejects(
            () => start(new Cookies(), { challenge: pair().challenge, account: userId }),
            (error) => error.statusCode === 401,
          );
          await assert.rejects(
            () => start(first, { challenge: pair().challenge, account: "another-account" }),
            (error) => error.statusCode === 409,
          );
          await assert.rejects(
            () => start(first, { challenge: "too-short", account: userId }),
            (error) => error.statusCode === 400,
          );
          assert.deepEqual(await codes(), []);

          // Only a hash is stored, and the first attempt spends the code, right or wrong.
          const wrong = pair();
          const spent = (await start(first, { challenge: wrong.challenge, account: userId })).code;
          assert.match(spent, /^[A-Za-z0-9_-]{43}$/);
          const stored = await codes();
          assert.equal(stored.length, 1);
          assert.equal(stored[0].identifier, `app-handoff:${sha(spent, "hex")}`);
          assert.deepEqual(JSON.parse(stored[0].value), { userId, challenge: wrong.challenge });
          const app = new Cookies();
          const refused = await exchange(app, { code: spent, verifier: pair().verifier });
          assert.equal(refused.response.status, 401);
          assert.deepEqual(refused.data, { code: "INVALID_APP_CODE" });
          assert.equal(
            (await exchange(app, { code: spent, verifier: wrong.verifier })).response.status,
            401,
          );
          assert.equal(app.header(), "");

          // Another origin or an extra field is refused before the code is touched.
          const right = pair();
          const code = (await start(first, { challenge: right.challenge, account: userId })).code;
          assert.equal(
            (await exchange(app, { code, verifier: right.verifier }, "https://untrusted.invalid"))
              .response.status,
            403,
          );
          assert.equal(
            (await exchange(app, { code, verifier: right.verifier, rememberMe: true })).response
              .status,
            400,
          );
          assert.equal(
            (await exchange(app, { code, verifier: right.verifier })).response.status,
            200,
          );
          const own = await auth.api.getSession({ headers: accountHeaders(app) });
          const web = await auth.api.getSession({ headers: accountHeaders(first) });
          assert.equal(own.user.id, userId);
          assert.notEqual(own.session.id, web.session.id);
          const lifetime = new Date(own.session.expiresAt).getTime() - Date.now();
          assert.ok(lifetime > 29 * 86400000 && lifetime <= 30 * 86400000);
          assert.equal((await session(app)).user.id, userId);
          assert.equal(
            (await exchange(new Cookies(), { code, verifier: right.verifier })).response.status,
            401,
          );

          // An expired code is refused.
          const late = pair();
          const old = (await start(first, { challenge: late.challenge, account: userId })).code;
          await pool.query(
            `UPDATE auth_verification SET "expiresAt" = now() - interval '1 second' WHERE identifier = $1`,
            [`app-handoff:${sha(old, "hex")}`],
          );
          assert.equal(
            (await exchange(new Cookies(), { code: old, verifier: late.verifier })).response.status,
            401,
          );

          // Approval is read again when the app exchanges its code.
          const held = pair();
          const waiting = (await start(first, { challenge: held.challenge, account: userId })).code;
          await pool.query("UPDATE auth_user SET approval = 'suspended' WHERE id = $1", [userId]);
          try {
            const denied = await exchange(new Cookies(), {
              code: waiting,
              verifier: held.verifier,
            });
            assert.equal(denied.response.status, 403);
            assert.deepEqual(denied.data, { code: "ACCOUNT_SUSPENDED" });
          } finally {
            await pool.query("UPDATE auth_user SET approval = 'approved' WHERE id = $1", [userId]);
          }

          // The administration account never signs in to the app: no new code, and a code
          // started before it became the administration is refused too.
          const office = pair();
          const early = (await start(first, { challenge: office.challenge, account: userId })).code;
          await pool.query("UPDATE auth_user SET account_kind = 'administration' WHERE id = $1", [
            userId,
          ]);
          try {
            await assert.rejects(
              () => start(first, { challenge: pair().challenge, account: userId }),
              (error) => error.statusCode === 403,
            );
            const kept = await exchange(new Cookies(), { code: early, verifier: office.verifier });
            assert.equal(kept.response.status, 403);
            assert.deepEqual(kept.data, { code: "APP_SIGN_IN_NOT_ALLOWED" });
          } finally {
            await pool.query("UPDATE auth_user SET account_kind = 'personal' WHERE id = $1", [
              userId,
            ]);
          }

          // One account may start only a few codes in a while (five were started above), and the
          // counter is in our own table, where the sign-in library's clean-up cannot reach it.
          for (let index = 0; index < 5; index++)
            await start(first, { challenge: pair().challenge, account: userId });
          await assert.rejects(
            () => start(first, { challenge: pair().challenge, account: userId }),
            (error) => error.statusCode === 429,
          );
          assert.deepEqual(
            (
              await pool.query("SELECT count FROM auth_attempt_limit WHERE key = $1", [
                `account-app-handoff:${userId}`,
              ])
            ).rows,
            [{ count: 11 }],
          );
          await pool.query("DELETE FROM auth_verification WHERE identifier LIKE 'app-handoff:%'");

          // Signing the app out ends only its own session.
          assert.equal(
            (await request("POST", "/api/auth/sign-out", { body: {}, cookies: app })).response
              .status,
            200,
          );
          assert.equal(await session(app), null);
          assert.equal((await session(first)).user.id, userId);
          assert.equal((await session(second)).user.id, userId);
          assert.equal(await sessions(), before);
        },
      );

      await t.test(
        "current-session authority fields and cross-origin logout are rejected",
        async () => {
          const forged = await request("POST", "/api/auth/update-user", {
            body: { role: "owner", approval: "approved", emailVerified: true },
            cookies: second,
          });
          assert.equal(forged.response.status, 404);
          assert.equal((await users())[0].role, "member");
          const csrf = await request("POST", "/api/auth/sign-out", {
            body: {},
            cookies: second,
            origin: "https://untrusted.invalid",
          });
          assert.equal(csrf.response.status, 403);
          assert.equal((await session(second)).user.id, userId);
        },
      );

      await t.test(
        "logout revokes its persisted session while the second session stays signed in",
        async () => {
          const staleCookie = first.clone();
          assert.equal(
            (await request("POST", "/api/auth/sign-out", { body: {}, cookies: first })).response
              .status,
            200,
          );
          assert.equal(await session(staleCookie), null);
          await denied(() => accounts.read(accountHeaders(staleCookie)), 401);
          assert.equal((await session(second)).user.id, userId);
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM auth_session")).rows[0].n,
            1,
          );
        },
      );

      await t.test(
        "the app lists the account's sign-ins and signs other devices out by id, never by token",
        async () => {
          const { createAccountSessionsHandler } = await import(
            "../../src/server/account-sessions-http.ts"
          );
          const sessionsHttp = createAccountSessionsHandler({
            auth: () => auth,
            baseURL: () => baseURL,
          });
          const call = async (
            method,
            cookies,
            { body, account = userId, origin = baseURL } = {},
          ) => {
            const headers = new Headers({ origin });
            if (cookies.header()) headers.set("cookie", cookies.header());
            if (account) headers.set("X-AhiBizz-Account-ID", account);
            if (body !== undefined) headers.set("content-type", "application/json");
            const response = await sessionsHttp(
              new Request(new URL("/api/account/sessions", baseURL), {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
              }),
            );
            assert.equal(response.headers.get("cache-control"), "private, no-store");
            const text = await response.text();
            assert.doesNotMatch(text, /token|userAgent|ipAddress/);
            return { status: response.status, data: JSON.parse(text) };
          };
          // Other devices of the same account, each last active a known while ago.
          const device = async (agent, age) =>
            (
              await pool.query(
                `INSERT INTO auth_session (id, "expiresAt", token, "userId", "userAgent", "createdAt", "updatedAt")
                 VALUES ($1, now() + interval '1 day', $2, $3, $4, now() - $5::interval, now() - $5::interval)
                 RETURNING id`,
                [
                  `device-${randomBytes(12).toString("hex")}`,
                  randomBytes(24).toString("hex"),
                  userId,
                  agent,
                  age,
                ],
              )
            ).rows[0].id;
          // Sorted here, not by the database: its collation orders upper and lower case
          // differently from JavaScript.
          const stored = async () =>
            (await pool.query('SELECT id FROM auth_session WHERE "userId" = $1', [userId])).rows
              .map((row) => row.id)
              .sort();
          const ids = (list) => list.map((entry) => entry.id);
          const mine = (await auth.api.getSession({ headers: accountHeaders(second) })).session.id;
          assert.deepEqual(await stored(), [mine]);
          // This device signed in three days ago. The sign-in library's own list answers only
          // within a day of signing in; the account's sign-ins must stay readable after that.
          await pool.query(
            `UPDATE auth_session SET "createdAt" = now() - interval '3 days' WHERE id = $1`,
            [mine],
          );
          const phone = await device("AhiBizz/1.0.0 (Android)", "1 hour");
          const laptop = await device(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "2 days",
          );
          const unnamed = await device(null, "3 days");

          // Signed out, or not naming the account the screen was showing, nothing is listed.
          const guest = await call("GET", new Cookies());
          assert.equal(guest.status, 401);
          assert.deepEqual(guest.data, { code: "AUTHENTICATION_REQUIRED" });
          for (const account of ["another-account", ""]) {
            const other = await call("GET", second, { account });
            assert.equal(other.status, 401);
            assert.deepEqual(other.data, { code: "ACCOUNT_IDENTITY_CHANGED" });
          }

          // This device first, then the others by last activity; the app names itself.
          const listed = await call("GET", second);
          assert.equal(listed.status, 200);
          assert.deepEqual(
            listed.data.sessions.map((entry) => [
              entry.id,
              entry.device,
              entry.browser,
              entry.current,
            ]),
            [
              [mine, "", "", true],
              [phone, "Android", "AhiBizz", false],
              [laptop, "Windows", "Chrome", false],
              [unnamed, "", "", false],
            ],
          );
          for (const entry of listed.data.sessions)
            assert.deepEqual(Object.keys(entry).sort(), [
              "browser",
              "current",
              "device",
              "id",
              "lastActive",
            ]);

          // Another site, this device itself, an unknown device or two requests in one: refused,
          // and nothing is signed out.
          const from = await call("POST", second, {
            body: { id: phone },
            origin: "https://untrusted.invalid",
          });
          assert.equal(from.status, 403);
          const self = await call("POST", second, { body: { id: mine } });
          assert.equal(self.status, 400);
          assert.deepEqual(self.data, { code: "CURRENT_SESSION" });
          const unknown = await call("POST", second, { body: { id: "unknown-device" } });
          assert.equal(unknown.status, 404);
          assert.equal(
            (await call("POST", second, { body: { id: phone, others: true } })).status,
            400,
          );
          assert.equal((await call("POST", new Cookies(), { body: { id: phone } })).status, 401);
          assert.deepEqual(await stored(), [mine, phone, laptop, unnamed].sort());

          // One device by its id.
          const one = await call("POST", second, { body: { id: phone } });
          assert.equal(one.status, 200);
          assert.deepEqual(ids(one.data.sessions), [mine, laptop, unnamed]);
          assert.deepEqual(await stored(), [mine, laptop, unnamed].sort());

          // Then every other device at once; this one stays signed in.
          const rest = await call("POST", second, { body: { others: true } });
          assert.equal(rest.status, 200);
          assert.deepEqual(ids(rest.data.sessions), [mine]);
          assert.deepEqual(await stored(), [mine]);
          assert.equal((await session(second)).user.id, userId);
          await pool.query(`UPDATE auth_session SET "createdAt" = now() WHERE id = $1`, [mine]);
        },
      );

      await t.test(
        "the app reads how the account signs in; Google is detached only soon after signing in",
        async () => {
          const { createAccountLoginsHandler } = await import(
            "../../src/server/account-logins-http.ts"
          );
          const loginsHttp = createAccountLoginsHandler({
            auth: () => auth,
            baseURL: () => baseURL,
          });
          const call = async (
            method,
            cookies,
            { body, account = userId, origin = baseURL } = {},
          ) => {
            const headers = new Headers({ origin });
            if (cookies.header()) headers.set("cookie", cookies.header());
            if (account) headers.set("X-AhiBizz-Account-ID", account);
            if (body !== undefined) headers.set("content-type", "application/json");
            const response = await loginsHttp(
              new Request(new URL("/api/account/logins", baseURL), {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
              }),
            );
            assert.equal(response.headers.get("cache-control"), "private, no-store");
            const text = await response.text();
            assert.doesNotMatch(text, /token|accountId|scope/i);
            return { status: response.status, data: JSON.parse(text) };
          };
          const linked = async () =>
            (
              await pool.query('SELECT "providerId" FROM auth_account WHERE "userId" = $1', [
                userId,
              ])
            ).rows
              .map((row) => row.providerId)
              .sort();
          const mine = (await auth.api.getSession({ headers: accountHeaders(second) })).session.id;
          const signedInAgo = (age) =>
            pool.query(`UPDATE auth_session SET "createdAt" = now() - $2::interval WHERE id = $1`, [
              mine,
              age,
            ]);

          assert.equal((await call("GET", new Cookies())).status, 401);
          assert.deepEqual((await call("GET", second)).data, {
            logins: { google: false, password: true },
          });
          const none = await call("POST", second, { body: { google: false } });
          assert.equal(none.status, 404);
          assert.deepEqual(none.data, { code: "GOOGLE_NOT_LINKED" });

          // Google joins the account, as signing in with it would, under a made-up Google id.
          await pool.query(
            `INSERT INTO auth_account (id, "accountId", "providerId", "userId") VALUES ($1, $2, 'google', $3)`,
            [
              `google-${randomBytes(8).toString("hex")}`,
              `fixture-${randomBytes(8).toString("hex")}`,
              userId,
            ],
          );

          // Days after signing in the account is still read, but the sign-in library does not
          // remove a way of signing in. The app is told to sign in again, not to try later.
          await signedInAgo("3 days");
          assert.deepEqual((await call("GET", second)).data, {
            logins: { google: true, password: true },
          });
          const stale = await call("POST", second, { body: { google: false } });
          assert.equal(stale.status, 403);
          assert.deepEqual(stale.data, { code: "SIGN_IN_AGAIN" });
          assert.deepEqual(await linked(), ["credential", "google"]);

          // Signed in a moment ago: another site is still refused, this one detaches Google,
          // and the password stays.
          await signedInAgo("1 minute");
          assert.equal(
            (
              await call("POST", second, {
                body: { google: false },
                origin: "https://untrusted.invalid",
              })
            ).status,
            403,
          );
          assert.equal((await call("POST", second, { body: { google: true } })).status, 400);
          assert.deepEqual(await linked(), ["credential", "google"]);
          const done = await call("POST", second, { body: { google: false } });
          assert.equal(done.status, 200);
          assert.deepEqual(done.data, { logins: { google: false, password: true } });
          assert.deepEqual(await linked(), ["credential"]);
          assert.equal((await session(second)).user.id, userId);
        },
      );

      await t.test(
        "captured reset link is single-use, changes the hash and revokes existing sessions",
        async () => {
          const reset = await request("POST", "/api/auth/request-password-reset", {
            body: { email, redirectTo: `${baseURL}/reset-password` },
          });
          assert.equal(reset.response.status, 200);
          assert.equal(mail.length, 2);
          assert.equal(mail[1].kind, "password-reset");
          const callback = await request("GET", mail[1].url);
          assert.equal(callback.response.status, 302);
          const target = new URL(callback.response.headers.get("location"), baseURL);
          assert.equal(target.origin, baseURL);
          const token = target.searchParams.get("token");
          assert.ok(token);
          const changed = await request("POST", "/api/auth/reset-password", {
            body: { token, newPassword: replacementPassword },
          });
          assert.equal(changed.response.status, 200);
          const currentHash = (
            await pool.query(
              'SELECT password FROM auth_account WHERE "userId" = $1 AND "providerId" = $2',
              [userId, "credential"],
            )
          ).rows[0].password;
          assert.notEqual(currentHash, passwordHash);
          assert.ok(currentHash.length > 32 && !currentHash.includes(replacementPassword));
          assert.equal(await session(second), null);
          await denied(() => accounts.read(accountHeaders(second)), 401);
          assert.equal(
            (await pool.query("SELECT count(*)::integer AS n FROM auth_session")).rows[0].n,
            0,
          );
          assert.equal(
            (
              await request("POST", "/api/auth/reset-password", {
                body: { token, newPassword: password },
              })
            ).response.status,
            400,
          );
          assert.equal(
            (await request("POST", "/api/auth/sign-in/email", { body: { email, password } }))
              .response.status,
            401,
          );
          assert.equal(
            (
              await request("POST", "/api/auth/sign-in/email", {
                body: { email, password: replacementPassword },
                cookies: first,
              })
            ).response.status,
            200,
          );
          assert.equal((await session(first)).user.id, userId);
        },
      );
      await t.test(
        "member profile edits persist but authority and owner tools remain protected",
        async () => {
          const headers = accountHeaders(first);
          const response = await request("PATCH", "/api/account", {
            cookies: first,
            body: {
              name: "  Updated Member  ",
              locale: "en",
              appearance: "dark",
            },
          });
          assert.equal(response.response.status, 200);
          const updated = response.data.account;
          assert.equal(updated.name, "Updated Member");
          assert.equal(updated.locale, "en");
          assert.equal(updated.appearance, "dark");
          assert.equal(updated.role, "member");
          assert.equal(updated.approval, "approved");
          assert.deepEqual(await accounts.read(headers), updated);
          assert.deepEqual((await request("GET", "/api/account", { cookies: first })).data, {
            account: updated,
          });
          assert.equal(
            (await request("GET", "/api/admin/accounts", { cookies: first })).response.status,
            403,
          );
          assert.equal(
            (
              await request("PATCH", "/api/account", {
                cookies: first,
                origin: "https://untrusted.invalid",
                body: { name: "Rejected Name" },
              })
            ).response.status,
            403,
          );
          assert.equal((await accounts.read(headers)).name, "Updated Member");
          await denied(() => accounts.update(headers, { role: "owner" }), 400, "UNEXPECTED_FIELD");
          await denied(
            () => accounts.update(headers, { email: pendingEmail }),
            400,
            "UNEXPECTED_FIELD",
          );
          await denied(() => accounts.listPending(headers), 403, "OWNER_REQUIRED");
          await denied(
            () => accounts.decide(headers, userId, { approval: "suspended", expected: "approved" }),
            403,
            "OWNER_REQUIRED",
          );
          await pool.query("UPDATE auth_user SET approval = 'suspended' WHERE id = $1", [userId]);
          await denied(() => accounts.read(headers), 403, "ACCOUNT_SUSPENDED");
          await ineligibleInsert(userId);
          assert.equal(await session(first), null);
          await pool.query("UPDATE auth_user SET approval = 'approved' WHERE id = $1", [userId]);
          assert.equal((await accounts.read(headers)).approval, "approved");
        },
      );
      await t.test(
        "account overview is scoped to the signed actor and counts only current businesses",
        async () => {
          const category = (
            await pool.query(
              "INSERT INTO directory_category(id,name,slug) VALUES(gen_random_uuid(),'Overview','overview') RETURNING id",
            )
          ).rows[0].id;
          await pool.query(
            "INSERT INTO directory_business(id,owner_user_id,title,category_id,status,archived_at) VALUES (gen_random_uuid(),$1,'Current',$2,'draft',NULL),(gen_random_uuid(),$1,'Archived',$2,'archived',now())",
            [userId, category],
          );
          const own = await request("GET", "/api/account/overview", {
            cookies: first,
            expectedAccountId: userId,
          });
          assert.equal(own.response.status, 200);
          const reader = await pool.connect();
          try {
            await reader.query("BEGIN");
            await reader.query("SELECT id FROM auth_user WHERE id=$1 FOR SHARE", [userId]);
            await reader.query('SELECT id FROM auth_session WHERE "userId"=$1 FOR SHARE', [userId]);
            const together = await Promise.all([
              accounts.read(accountHeaders(first)),
              accounts.overview(accountHeaders(first)),
            ]);
            assert.equal(together[0].id, userId);
            assert.equal(together[1].accountId, userId);
          } finally {
            await reader.query("ROLLBACK");
            reader.release();
          }
          assert.deepEqual(own.data.overview, {
            accountId: userId,
            joinedAt: (
              await pool.query('SELECT "createdAt" FROM auth_user WHERE id=$1', [userId])
            ).rows[0].createdAt.toISOString(),
            memberNumber: (
              await pool.query("SELECT member_number FROM auth_user WHERE id=$1", [userId])
            ).rows[0].member_number,
            businesses: 1,
            businessList: (
              await pool.query(
                "SELECT id,title,status FROM directory_business WHERE owner_user_id=$1 AND title='Current'",
                [userId],
              )
            ).rows.map((row) => ({ id: row.id, title: "Current", status: "draft" })),
            package: "basic",
            businessLimit: 1,
            promotedBusinesses: 0,
            friends: 0,
            profileViews: 0,
            businessViews: 0,
            nextAppointment: null,
            unreadThreads: 0,
          });
          assert.equal((await request("GET", "/api/account/overview")).response.status, 401);
          assert.equal(
            (
              await request("GET", "/api/account/overview", {
                cookies: first,
                expectedAccountId: "other-fixture",
              })
            ).response.status,
            401,
          );
          assert.equal(
            (await request("GET", "/api/account/overview?userId=other-fixture", { cookies: first }))
              .response.status,
            404,
          );
        },
      );
      await t.test(
        "appearance CAS rejects stale preferences without changing profile, locale or saved preference",
        async () => {
          const headers = accountHeaders(first);
          const before = await accounts.read(headers);
          const updated = await accounts.update(headers, {
            appearance: "light",
            expectedAppearance: "dark",
          });
          assert.deepEqual(updated, { ...before, appearance: "light" });
          const preference = (
            await pool.query("SELECT * FROM auth_account_preferences WHERE user_id=$1", [userId])
          ).rows;
          await denied(
            () =>
              accounts.update(headers, {
                name: "Must not overwrite",
                locale: "de",
                appearance: "system",
                expectedAppearance: "dark",
              }),
            409,
            "APPEARANCE_CONFLICT",
          );
          assert.deepEqual(await accounts.read(headers), updated);
          assert.deepEqual(
            (await pool.query("SELECT * FROM auth_account_preferences WHERE user_id=$1", [userId]))
              .rows,
            preference,
          );
          const response = await request("PATCH", "/api/account", {
            cookies: first,
            body: { appearance: "system", expectedAppearance: "dark" },
          });
          assert.equal(response.response.status, 409);
          assert.deepEqual(response.data, { code: "APPEARANCE_CONFLICT" });
          assert.equal((await accounts.read(headers)).appearance, "light");
          assert.equal(
            (
              await accounts.update(headers, {
                appearance: "dark",
                expectedAppearance: "light",
              })
            ).appearance,
            "dark",
          );
        },
      );
      await t.test(
        "explicit fixture owner bootstrap and approval CAS enforce fresh authority and revoke sessions",
        async () => {
          const signup = await request("POST", "/api/auth/sign-up/email", {
            body: {
              name: "Pending Member",
              email: pendingEmail,
              password,
              rulesVersion: COMMUNITY_RULES_VERSION,
            },
          });
          assert.equal(signup.response.status, 200);
          assert.equal(mail.length, 3);
          assert.equal(mail[2].kind, "verification");
          // A sign-up is approved at once; this one stands for an account that still waits.
          const pendingId = (
            await pool.query(
              "UPDATE auth_user SET approval = 'pending' WHERE email = $1 AND approval = 'approved' RETURNING id",
              [pendingEmail],
            )
          ).rows[0].id;
          const owner = await bootstrapInitialOwner(pool, email);
          assert.equal(owner.role, "owner");
          await denied(() => accounts.read(accountHeaders(first)), 401);
          await denied(
            () => bootstrapInitialOwner(pool, pendingEmail),
            409,
            "OWNER_ALREADY_EXISTS",
          );
          assert.equal(
            (
              await request("POST", "/api/auth/sign-in/email", {
                body: { email, password: replacementPassword },
                cookies: first,
              })
            ).response.status,
            200,
          );
          const ownerHeaders = accountHeaders(first);
          const list = await accounts.listPending(ownerHeaders);
          assert.equal(list.limit, 100);
          assert.equal(list.truncated, false);
          assert.equal(list.accounts.length, 1);
          assert.equal(list.accounts[0].id, pendingId);
          assert.deepEqual(
            Object.keys(list.accounts[0]).sort(),
            [
              "appearance",
              "approval",
              "email",
              "emailVerified",
              "id",
              "locale",
              "name",
              "role",
            ].sort(),
          );
          await denied(
            () =>
              accounts.decide(ownerHeaders, owner.id, {
                approval: "suspended",
                expected: "approved",
              }),
            403,
            "OWNER_TARGET_FORBIDDEN",
          );
          await denied(
            () =>
              accounts.decide(ownerHeaders, pendingId, {
                approval: "approved",
                expected: "pending",
              }),
            409,
            "EMAIL_NOT_VERIFIED",
          );
          assert.equal(
            (await pool.query("SELECT 1 FROM account_approval_email WHERE user_id=$1", [pendingId]))
              .rowCount,
            0,
          );
          assert.ok([200, 302].includes((await request("GET", mail[2].url)).response.status));
          assert.equal(
            (
              await accounts.decide(ownerHeaders, pendingId, {
                approval: "approved",
                expected: "pending",
              })
            ).approval,
            "approved",
          );
          const { deliverNextApprovalEmail } = await import(
            "../../src/server/auth/approval-email.ts"
          );
          const notices = [];
          const submitNotice = async (message) => {
            assert.equal(message.kind, "account-approved");
            assert.equal(message.to, pendingEmail);
            assert.equal(message.url, `${baseURL}/prijava`);
            assert.match(message.decisionId, /^[0-9a-f-]{36}$/);
            notices.push(message);
          };
          let firstDecision;
          assert.equal(
            await deliverNextApprovalEmail(pool, baseURL, async (message) => {
              firstDecision = message.decisionId;
              throw new Error("Isolated transient SMTP failure");
            }),
            "failed",
          );
          const pendingNotice = (
            await pool.query(
              "SELECT failures, accepted_at, next_attempt_at > now() AS deferred FROM account_approval_email WHERE user_id=$1",
              [pendingId],
            )
          ).rows[0];
          assert.deepEqual(pendingNotice, { failures: 1, accepted_at: null, deferred: true });
          assert.equal(await deliverNextApprovalEmail(pool, baseURL, submitNotice), "idle");
          await pool.query(
            "UPDATE account_approval_email SET next_attempt_at=now() WHERE user_id=$1",
            [pendingId],
          );
          const deliveries = await Promise.all([
            deliverNextApprovalEmail(pool, baseURL, submitNotice),
            deliverNextApprovalEmail(pool, baseURL, submitNotice),
          ]);
          assert.deepEqual(deliveries.sort(), ["accepted", "idle"]);
          assert.equal(notices.length, 1);
          assert.equal(notices[0].decisionId, firstDecision);
          assert.equal(await deliverNextApprovalEmail(pool, baseURL, submitNotice), "idle");
          await denied(
            () =>
              accounts.decide(ownerHeaders, pendingId, {
                approval: "approved",
                expected: "pending",
              }),
            409,
            "APPROVAL_CONFLICT",
          );
          assert.equal(
            (
              await pool.query(
                "SELECT count(*)::integer AS n FROM auth_account_audit WHERE target_user_id = $1",
                [pendingId],
              )
            ).rows[0].n,
            1,
          );
          const member = new Cookies();
          assert.equal(
            (
              await request("POST", "/api/auth/sign-in/email", {
                body: { email: pendingEmail, password },
                cookies: member,
              })
            ).response.status,
            200,
          );
          assert.equal((await accounts.read(accountHeaders(member))).approval, "approved");
          await denied(() => accounts.listPending(accountHeaders(member)), 403, "OWNER_REQUIRED");
          assert.equal(
            (
              await accounts.decide(ownerHeaders, pendingId, {
                approval: "suspended",
                expected: "approved",
              })
            ).approval,
            "suspended",
          );
          assert.equal(
            (await pool.query("SELECT 1 FROM account_approval_email WHERE user_id=$1", [pendingId]))
              .rowCount,
            0,
          );
          await denied(() => accounts.read(accountHeaders(member)), 401);
          assert.equal(await session(member), null);
          assert.equal(
            (
              await request("POST", "/api/auth/sign-in/email", {
                body: { email: pendingEmail, password },
                cookies: member,
              })
            ).response.status,
            403,
          );
          assert.equal(
            (
              await pool.query(
                "SELECT count(*)::integer AS n FROM auth_account_audit WHERE target_user_id = $1",
                [pendingId],
              )
            ).rows[0].n,
            2,
          );
        },
      );
      await t.test(
        "owner account pages filter all states, escape literal search and retain safe moderation",
        async () => {
          for (const [approval, count] of [
            ["pending", 105],
            ["approved", 31],
            ["suspended", 2],
          ]) {
            await pool.query(
              `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval,"createdAt","updatedAt")
               SELECT $1::text||lpad(n::text,3,'0'),'Fixture listing '||$2::text||' '||lpad(n::text,3,'0'),
               $1::text||lpad(n::text,3,'0')||'@auth-fixture.invalid',true,'member',$2,
               '2000-01-01'::timestamptz,'2000-01-01'::timestamptz FROM generate_series(0,$3::integer-1) n`,
              [`listing-${approval}-`, approval, count],
            );
          }
          const literalRows = [
            ["listing-literal-match", "Needle %_!\\", "literal-match@auth-fixture.invalid"],
            ["listing-literal-wildcard", "Needle ABC!\\", "literal-wildcard@auth-fixture.invalid"],
            ["listing-email-match", "Email only", "literal%_!@auth-fixture.invalid"],
          ];
          for (const [id, name, address] of literalRows)
            await pool.query(
              `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval) VALUES($1,$2,$3,true,'member','pending')`,
              [id, name, address],
            );
          const page = async (approval, number, q) => {
            const query = new URLSearchParams({ approval, page: String(number) });
            if (q !== undefined) query.set("q", q);
            const result = await request("GET", `/api/admin/accounts?${query}`, { cookies: first });
            assert.equal(result.response.status, 200);
            assert.deepEqual(Object.keys(result.data).sort(), [
              "accounts",
              "approval",
              "counts",
              "details",
              "hasMore",
              "limit",
              "page",
            ]);
            assert.deepEqual(
              Object.keys(result.data.details).sort(),
              result.data.accounts.map((account) => account.id).sort(),
            );
            assert.equal(result.data.approval, approval);
            assert.equal(result.data.page, number);
            assert.equal(result.data.limit, 30);
            for (const account of result.data.accounts) {
              if (approval === "unverified") assert.equal(account.emailVerified, false);
              else if (approval !== "all") assert.equal(account.approval, approval);
              assert.deepEqual(Object.keys(account).sort(), [
                "appearance",
                "approval",
                "email",
                "emailVerified",
                "id",
                "locale",
                "name",
                "role",
              ]);
            }
            return result.data;
          };
          const ids = [];
          for (let number = 1; number <= 4; number++) {
            const result = await page("pending", number, "Fixture listing");
            assert.equal(result.accounts.length, number < 4 ? 30 : 15);
            assert.equal(result.hasMore, number < 4);
            ids.push(...result.accounts.map((account) => account.id));
          }
          assert.deepEqual(
            ids,
            Array.from({ length: 105 }, (_, n) => `listing-pending-${String(n).padStart(3, "0")}`),
          );
          assert.deepEqual((await page("pending", 5, "Fixture listing")).accounts, []);
          assert.equal((await page("pending", 5, "Fixture listing")).hasMore, false);
          const approvedFirst = await page("approved", 1, "Fixture listing");
          assert.equal(approvedFirst.accounts.length, 30);
          assert.equal(approvedFirst.hasMore, true);
          assert.equal((await page("approved", 2, "Fixture listing")).accounts.length, 1);
          assert.equal((await page("suspended", 1, "Fixture listing")).accounts.length, 2);
          // "Članovi": one search over every state, with the count of each state beside it.
          const everyone = await page("all", 1, "Fixture listing");
          assert.equal(everyone.counts.all, 105 + 31 + 2);
          assert.equal(everyone.counts.pending, 105);
          assert.equal(everyone.counts.suspended, 2);
          assert.equal(everyone.accounts.length, 30);
          assert.deepEqual(
            (await page("pending", 1, "%_!")).accounts.map((account) => account.id).sort(),
            ["listing-email-match", "listing-literal-match"],
          );
          assert.deepEqual(
            (await page("pending", 1, "!\\")).accounts.map((account) => account.id).sort(),
            ["listing-literal-match", "listing-literal-wildcard"],
          );
          assert.equal(
            (await page("pending", 1, "LITERAL-MATCH@AUTH-FIXTURE.INVALID")).accounts[0].id,
            "listing-literal-match",
          );
          assert.deepEqual((await page("pending", 1, "' OR true --")).accounts, []);
          const legacy = await request("GET", "/api/admin/accounts", { cookies: first });
          assert.equal(legacy.data.accounts.length, 100);
          assert.equal(legacy.data.limit, 100);
          assert.equal(legacy.data.truncated, true);
          const owner = (await page("approved", 1, email)).accounts[0];
          assert.equal(owner.role, "owner");
          assert.equal(
            (
              await request("PATCH", `/api/admin/accounts/${owner.id}`, {
                cookies: first,
                body: { approval: "suspended", expected: "approved" },
              })
            ).response.status,
            403,
          );
          const targetId = (
            await pool.query("SELECT id FROM auth_user WHERE email=$1", [pendingEmail])
          ).rows[0].id;
          assert.equal(
            (
              await request("PATCH", `/api/admin/accounts/${targetId}`, {
                cookies: first,
                body: { approval: "approved", expected: "suspended" },
              })
            ).response.status,
            200,
          );
          const member = new Cookies();
          assert.equal(
            (
              await request("POST", "/api/auth/sign-in/email", {
                cookies: member,
                body: { email: pendingEmail, password },
              })
            ).response.status,
            200,
          );
          const today = "/api/admin/today";
          assert.equal((await request("GET", today)).response.status, 401);
          assert.equal(
            (await request("GET", today, { cookies: member, expectedAccountId: targetId })).response
              .status,
            403,
          );
          assert.equal(
            (await request("GET", today, { cookies: first, expectedAccountId: targetId })).response
              .status,
            401,
          );
          const readQueues = async () => {
            const result = await request("GET", today, {
              cookies: first,
              expectedAccountId: owner.id,
            });
            assert.equal(result.response.status, 200);
            assert.deepEqual(result.data.queues.map((row) => row.id).sort(), [
              "accounts",
              "businesses",
              "investors",
              "reports",
            ]);
            for (const row of result.data.queues)
              assert.deepEqual(Object.keys(row).sort(), ["count", "id", "oldestAt"]);
            return Object.fromEntries(result.data.queues.map((row) => [row.id, row]));
          };
          const baseline = await readQueues();
          const eligible = await pool.query(
            `SELECT count(*)::int n, min("createdAt") AS oldest FROM auth_user WHERE role='member' AND "emailVerified" AND approval='pending'`,
          );
          assert.equal(baseline.accounts.count, eligible.rows[0].n);
          assert.equal(baseline.accounts.oldestAt, eligible.rows[0].oldest.toISOString());
          await pool.query(
            `INSERT INTO auth_user(id,name,email,"emailVerified",role,approval) VALUES ('queue-unconfirmed','Queue incomplete','queue@auth-fixture.invalid',false,'member','pending')`,
          );
          const ready = await request(
            "GET",
            "/api/admin/accounts/ready?approval=pending&page=1&q=Queue",
            { cookies: first, expectedAccountId: owner.id },
          );
          assert.equal(ready.response.status, 200);
          assert.deepEqual(ready.data.accounts, []);
          const business = (
            await pool.query(
              `INSERT INTO directory_business(id,owner_user_id,title,category_id,status,editorial_revision,published_at,updated_at)
            SELECT gen_random_uuid(),$1,'Summary revision',id,'published','{"title":"changed"}',now(),now() FROM directory_category WHERE slug='overview' RETURNING id`,
              [targetId],
            )
          ).rows[0].id;
          await pool.query(
            `INSERT INTO directory_business_image_proposal(business_id,kind,slot,version,updated_at) VALUES ($1,'logo',0,1,'2001-01-01T00:00:00Z'),($1,'cover',0,1,now())`,
            [business],
          );
          const report = (
            await pool.query(
              `INSERT INTO support_request(id,actor_id,subject,reference,details,created_at)
            VALUES(gen_random_uuid(),$1,'business',$2,'Fixture','2000-01-02T00:00:00Z') RETURNING id`,
              [targetId, business],
            )
          ).rows[0].id;
          const queued = await readQueues();
          assert.equal(queued.accounts.count, baseline.accounts.count);
          assert.equal(queued.businesses.count, baseline.businesses.count + 1);
          assert.equal(queued.businesses.oldestAt, "2001-01-01T00:00:00.000Z");
          assert.equal(queued.reports.count, baseline.reports.count + 1);
          assert.equal(queued.reports.oldestAt, "2000-01-02T00:00:00.000Z");
          await pool.query(
            "UPDATE support_request SET resolved_at=now(),resolved_by=$1 WHERE id=$2",
            [owner.id, report],
          );
          await pool.query("DELETE FROM directory_business WHERE id=$1", [business]);
          await pool.query("DELETE FROM auth_user WHERE id='queue-unconfirmed'");
          assert.deepEqual(await readQueues(), baseline);
          const privatePath = "/api/admin/accounts?approval=approved&page=1";
          const nonowner = await request("GET", privatePath, { cookies: member });
          assert.equal(nonowner.response.status, 403);
          assert.equal(nonowner.data.code, "OWNER_REQUIRED");
          assert.equal(
            (
              await request("PATCH", `/api/admin/accounts/${targetId}`, {
                cookies: first,
                body: { approval: "suspended", expected: "approved" },
              })
            ).response.status,
            200,
          );
          const revoked = await request("GET", privatePath, { cookies: member });
          assert.equal(revoked.response.status, 401);
          assert.equal(revoked.data.code, "AUTHENTICATION_REQUIRED");
        },
      );
      await t.test(
        "mounted account expectations reject switched-account reads and writes before touching data",
        async () => {
          const ownerHeaders = accountHeaders(first);
          const ownerBefore = await accounts.read(ownerHeaders);
          const targetId = (
            await pool.query("SELECT id FROM auth_user WHERE email=$1", [pendingEmail])
          ).rows[0].id;
          // Reproduce an old panel for A after signing in as B (the existing owner).
          // Identical appearance values must not let A's stale panel change B.
          await pool.query(
            "INSERT INTO auth_account_preferences(user_id,appearance) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET appearance=$2",
            [targetId, ownerBefore.appearance],
          );
          const snapshot = async () => ({
            users: (
              await pool.query(
                'SELECT id,name,"updatedAt",role,approval FROM auth_user ORDER BY id',
              )
            ).rows,
            preferences: (
              await pool.query("SELECT * FROM auth_account_preferences ORDER BY user_id")
            ).rows,
            profiles: (await pool.query("SELECT * FROM personal_profile ORDER BY user_id")).rows,
            audit: (await pool.query("SELECT * FROM auth_account_audit ORDER BY id")).rows,
          });
          const before = await snapshot();
          for (const [method, route, cookies, expectedAccountId, body] of [
            ["GET", "/api/account", first, targetId],
            [
              "PATCH",
              "/api/account",
              first,
              targetId,
              {
                appearance: ownerBefore.appearance === "dark" ? "light" : "dark",
                expectedAppearance: ownerBefore.appearance,
              },
            ],
            ["GET", "/api/admin/accounts", first, targetId],
            ["GET", "/api/admin/accounts?approval=approved&page=1", first, targetId],
            [
              "PATCH",
              `/api/admin/accounts/${targetId}`,
              first,
              targetId,
              { approval: "suspended", expected: "approved" },
            ],
          ]) {
            const result = await request(method, route, { cookies, expectedAccountId, body });
            assert.equal(result.response.status, 401, `${method} ${route}`);
            assert.equal(result.data.code, "ACCOUNT_IDENTITY_CHANGED");
            assert.deepEqual(await snapshot(), before, "Wrong actor cannot change either account");
          }
          for (const expectedAccountId of ["", "invalid/actor", "x".repeat(129)]) {
            const result = await request("PATCH", "/api/account", {
              cookies: first,
              expectedAccountId,
              body: { appearance: "light", expectedAppearance: ownerBefore.appearance },
            });
            assert.equal(result.response.status, 400);
            assert.deepEqual(await snapshot(), before);
          }
          const matching = await request("PATCH", "/api/account", {
            cookies: first,
            expectedAccountId: ownerBefore.id,
            body: { appearance: "light", expectedAppearance: ownerBefore.appearance },
          });
          assert.equal(matching.response.status, 200);
          assert.equal(matching.data.account.id, ownerBefore.id);
          assert.equal(matching.data.account.appearance, "light");
          await accounts.update(ownerHeaders, {
            appearance: ownerBefore.appearance,
            expectedAppearance: "light",
          });
          assert.deepEqual(await accounts.read(ownerHeaders), ownerBefore);
          assert.equal(
            (
              await request("GET", "/api/account", {
                cookies: first,
                expectedAccountId: ownerBefore.id,
              })
            ).response.status,
            200,
          );
        },
      );
      await t.test(
        "account read, update, admin list and decision reject expiry during the exact session-row wait",
        async () => {
          const headers = accountHeaders(first);
          const current = await auth.api.getSession({
            headers,
            query: { disableCookieCache: true, disableRefresh: true },
          });
          assert.equal(current.user.role, "owner");
          const target = (
            await pool.query("SELECT id, approval FROM auth_user WHERE email=$1", [pendingEmail])
          ).rows[0];
          assert.equal(target.approval, "suspended");
          const snapshot = async () => ({
            users: (
              await pool.query(
                'SELECT id,name,"emailVerified",role,approval,"updatedAt" FROM auth_user ORDER BY id',
              )
            ).rows,
            preferences: (
              await pool.query("SELECT * FROM auth_account_preferences ORDER BY user_id")
            ).rows,
            profiles: (await pool.query("SELECT * FROM personal_profile ORDER BY user_id")).rows,
            audit: (await pool.query("SELECT * FROM auth_account_audit ORDER BY id")).rows,
          });
          const actions = [
            ["read", () => request("GET", "/api/account", { cookies: first })],
            [
              "update",
              () =>
                request("PATCH", "/api/account", {
                  cookies: first,
                  body: { name: "Must not save after session expiry" },
                }),
            ],
            ["admin list", () => request("GET", "/api/admin/accounts", { cookies: first })],
            [
              "filtered admin list",
              () =>
                request("GET", "/api/admin/accounts?approval=approved&page=1", { cookies: first }),
            ],
            [
              "admin decision",
              () =>
                request("PATCH", `/api/admin/accounts/${target.id}`, {
                  cookies: first,
                  body: { approval: "approved", expected: "suspended" },
                }),
            ],
          ];
          for (const [label, action] of actions) {
            const before = await snapshot();
            const expiry = (
              await pool.query(
                `UPDATE auth_session SET "expiresAt"=clock_timestamp()+interval '500 milliseconds' WHERE id=$1 AND "userId"=$2 AND token=$3 RETURNING "expiresAt"`,
                [current.session.id, current.user.id, current.session.token],
              )
            ).rows[0].expiresAt;
            const locker = await pool.connect();
            let pending;
            let settled = false;
            try {
              await locker.query("BEGIN");
              await locker.query("SELECT id FROM auth_session WHERE id=$1 FOR UPDATE", [
                current.session.id,
              ]);
              const blockerPid = (await locker.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
              pending = action().then(
                (value) => {
                  settled = true;
                  return { value };
                },
                (error) => {
                  settled = true;
                  return { error };
                },
              );
              const transactionStart = await exactSessionWaiter(pool, blockerPid, () => settled);
              assert.ok(
                expiry > transactionStart,
                `${label}: session was valid at transaction start`,
              );
              // The tuple stays unchanged; its real expiry passes while its row is locked.
              await pool.query(
                "SELECT pg_sleep(greatest(0,extract(epoch from ($1::timestamptz-clock_timestamp())))+0.03)",
                [expiry],
              );
              assert.equal(settled, false, `${label}: the exact session lock is still held`);
            } finally {
              await locker.query("ROLLBACK");
              locker.release();
            }
            try {
              const outcome = await pending;
              assert.equal(outcome.error, undefined, label);
              assert.equal(outcome.value.response.status, 401, label);
              assert.equal(outcome.value.data.code, "AUTHENTICATION_REQUIRED", label);
              assert.deepEqual(
                await snapshot(),
                before,
                `${label}: no account/profile/audit change`,
              );
              assert.equal(
                (
                  await pool.query('SELECT "expiresAt" FROM auth_session WHERE id=$1', [
                    current.session.id,
                  ])
                ).rows[0].expiresAt.getTime(),
                expiry.getTime(),
                `${label}: service preflight did not refresh the session`,
              );
            } finally {
              await pool.query(
                `UPDATE auth_session SET "expiresAt"=clock_timestamp()+interval '1 day' WHERE id=$1`,
                [current.session.id],
              );
            }
          }
        },
      );
      await t.test(
        "settings changes one credential atomically and keeps only the requesting device",
        async () => {
          // Start a fresh limiter window after the preceding sign-in and recovery scenarios.
          await pool.query('UPDATE auth_rate_limit SET "lastRequest"=0');
          const otherDevice = new Cookies();
          const login = (candidate, cookies) =>
            request("POST", "/api/auth/sign-in/email", {
              body: { email, password: candidate },
              cookies,
            });
          assert.equal((await login(replacementPassword, otherDevice)).response.status, 200);
          const change = (currentPassword, newPassword, options = {}) =>
            request("PATCH", "/api/account/password", {
              cookies: first,
              expectedAccountId: userId,
              body: { currentPassword, newPassword },
              ...options,
            });
          const choices = ["Changed-fixture-password-Alpha!", "Changed-fixture-password-Beta!"];
          assert.equal(
            (await change(replacementPassword, choices[0], { origin: "https://outside.invalid" }))
              .response.status,
            403,
          );
          assert.equal(
            (await change(replacementPassword, choices[0], { expectedAccountId: "other-person" }))
              .response.status,
            401,
          );
          assert.equal(
            (await change(replacementPassword, choices[0], { cookies: new Cookies() })).response
              .status,
            401,
          );
          assert.equal((await change(replacementPassword, "short")).response.status, 400);
          assert.equal(
            (await change(replacementPassword, replacementPassword)).data.code,
            "PASSWORD_UNCHANGED",
          );
          for (let attempt = 0; attempt < 5; attempt++) {
            assert.equal(
              (await change("Incorrect-fixture-password", choices[0])).data.code,
              "INVALID_CURRENT_PASSWORD",
            );
          }
          assert.equal((await change(replacementPassword, choices[0])).response.status, 429);
          assert.equal((await session(otherDevice)).user.id, userId);
          assert.equal(
            (
              await pool.query(
                "UPDATE auth_attempt_limit SET window_started_at = window_started_at - interval '61 seconds' WHERE key=$1",
                [`account-password:${userId}`],
              )
            ).rowCount,
            1,
          );
          assert.equal(
            (
              await request("POST", "/api/auth/request-password-reset", {
                body: { email, redirectTo: "/nova-lozinka" },
              })
            ).response.status,
            200,
          );
          const expiredLink = await request("GET", mail.at(-1).url);
          const token = new URL(
            expiredLink.response.headers.get("location"),
            baseURL,
          ).searchParams.get("token");
          assert.ok(token);
          const outcomes = await Promise.all(
            choices.map((candidate) => change(replacementPassword, candidate)),
          );
          assert.deepEqual(outcomes.map((result) => result.response.status).sort(), [200, 400]);
          const winner = outcomes.findIndex((result) => result.response.status === 200);
          assert.deepEqual(outcomes[winner].data, { ok: true });
          assert.equal((await session(first)).user.id, userId);
          assert.equal(await session(otherDevice), null);
          assert.equal(
            (
              await request("POST", "/api/auth/reset-password", {
                body: { token, newPassword: replacementPassword },
              })
            ).response.status,
            400,
          );
          assert.equal((await login(replacementPassword)).response.status, 401);
          assert.equal((await login(choices[winner], otherDevice)).response.status, 200);
          assert.equal((await session(otherDevice)).user.id, userId);
        },
      );
      await t.test(
        "per-address limits count atomically in their own table, outlive the library's clean-up and restart after the window",
        async () => {
          const { createEmailRateLimiter } = await import(
            "../../src/server/auth/email-rate-limit.ts"
          );
          let now = Date.now();
          const limit = createEmailRateLimiter(pool, "ci-email-limit-secret", () => now);
          const decisions = await Promise.all(
            Array.from({ length: 10 }, () => limit("/sign-in/email", "Race@Fixture.invalid")),
          );
          assert.equal(decisions.filter((decision) => decision.allowed).length, 8);
          assert.ok(
            decisions
              .filter((decision) => !decision.allowed)
              .every((decision) => decision.retryAfter > 0 && decision.retryAfter <= 900),
          );
          const counters = (
            await pool.query(
              "SELECT key,count FROM auth_attempt_limit WHERE key LIKE 'ahibizz-email:%'",
            )
          ).rows;
          assert.equal(counters.length, 1);
          assert.equal(counters[0].count, 10);
          assert.equal(counters[0].key.toLowerCase().includes("race"), false);
          // The sign-in library deletes every row of its own table older than its longest window
          // (60 seconds) when one of its buckets rolls over. Our counters used to sit there and
          // lasted about a minute; they must not be in that table and must survive that clean-up.
          assert.equal(
            (
              await pool.query(
                "SELECT count(*)::integer AS n FROM auth_rate_limit WHERE key LIKE 'ahibizz-email:%' OR key LIKE 'account-%'",
              )
            ).rows[0].n,
            0,
          );
          now += 5 * 60_000;
          await pool.query(
            "UPDATE auth_attempt_limit SET window_started_at = window_started_at - interval '5 minutes' WHERE key LIKE 'ahibizz-email:%'",
          );
          await pool.query('UPDATE auth_rate_limit SET "lastRequest" = "lastRequest" - 120000');
          const libraryBuckets = (
            await pool.query("SELECT count(*)::integer AS n FROM auth_rate_limit")
          ).rows[0].n;
          assert.ok(libraryBuckets > 0);
          assert.equal(
            (
              await request("POST", "/api/auth/request-password-reset", {
                body: { email: "nobody@auth-fixture.invalid", redirectTo: "/nova-lozinka" },
              })
            ).response.status,
            200,
          );
          assert.ok(
            (await pool.query("SELECT count(*)::integer AS n FROM auth_rate_limit")).rows[0].n <
              libraryBuckets,
            "the library should have cleared its old buckets",
          );
          const stillLimited = await limit("/sign-in/email", "race@fixture.invalid");
          assert.equal(stillLimited.allowed, false);
          assert.ok(stillLimited.retryAfter > 0 && stillLimited.retryAfter <= 600);
          now += 10 * 60_000;
          await pool.query(
            "UPDATE auth_attempt_limit SET window_started_at = window_started_at - interval '10 minutes' WHERE key LIKE 'ahibizz-email:%'",
          );
          assert.deepEqual(await limit("/sign-in/email", "race@fixture.invalid"), {
            allowed: true,
          });
          await pool.query("DELETE FROM auth_attempt_limit WHERE key LIKE 'ahibizz-email:%'");
        },
      );
      await t.test(
        "Google links an existing verified account only after Google confirms its address",
        async () => {
          const { handleOAuthUserInfo } = await import("better-auth/oauth2");
          const googleAuth = createAuthService({
            pool,
            baseURL,
            secret: randomBytes(32).toString("hex"),
            google: {
              clientId: "fixture-google-id",
              clientSecret: randomBytes(32).toString("hex"),
            },
            sendEmail: async () => assert.fail("Google linking should not send mail"),
          });
          const context = await googleAuth.$context;
          const localId = "google-link-fixture";
          const accountId = "fixture-google-subject";
          const address = "google-link@fixture.invalid";
          await pool.query(
            `INSERT INTO auth_user(id, name, email, "emailVerified", role, approval)
           VALUES($1,'Google fixture',$2,true,'member','approved')`,
            [localId, address],
          );
          // Call the same linking step as the OAuth callback, with the normalized Google profile.
          const signIn = (profile) =>
            handleOAuthUserInfo(
              { context },
              {
                userInfo: {
                  id: profile.sub,
                  name: "Google fixture",
                  email: profile.email,
                  emailVerified: profile.email_verified,
                },
                account: { providerId: "google", accountId: profile.sub },
              },
            );
          const links = async () =>
            (
              await pool.query(
                `SELECT "userId" FROM auth_account WHERE "providerId"='google' AND "accountId"=$1`,
                [accountId],
              )
            ).rows;
          const profile = { sub: accountId, email: address, email_verified: false };
          const unconfirmed = await signIn(profile);
          assert.equal(unconfirmed.error, "account not linked");
          assert.deepEqual(await links(), []);
          const confirmed = await signIn({ ...profile, email_verified: true });
          assert.equal(confirmed.data?.user.id, localId);
          assert.deepEqual(await links(), [{ userId: localId }]);
        },
      );
      await t.test(
        "Google from registration's rules step records the acceptance for a new account only",
        async () => {
          const googleAuth = createAuthService({
            pool,
            baseURL,
            secret: randomBytes(32).toString("hex"),
            google: {
              clientId: "fixture-google-id",
              clientSecret: randomBytes(32).toString("hex"),
            },
            sendEmail: async () => assert.fail("Registering with Google should not send mail"),
          });
          const googleHttp = createAuthHttpHandler({
            auth: googleAuth,
            baseURL,
            readUser: (id) => readCurrentAuthUser(pool, id),
            socialProviders: ["google"],
          });
          const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
          // Only Google's token answer is stood in for, in-process: the library reads the
          // profile from its id_token. Every other outbound request still fails and is counted.
          const refusing = globalThis.fetch;
          let profile;
          let exchanges = 0;
          globalThis.fetch = async (input, init) => {
            const target = input instanceof Request ? input.url : String(input);
            if (target !== "https://oauth2.googleapis.com/token") return refusing(input, init);
            exchanges++;
            return Response.json({
              access_token: "fixture-access",
              token_type: "Bearer",
              expires_in: 3600,
              scope: "openid email profile",
              id_token: `${part({ alg: "RS256", typ: "JWT" })}.${part(profile)}.fixture`,
            });
          };
          try {
            // The whole way: the form starts Google, Google returns to the callback.
            const through = async (subject, address, rules = {}) => {
              profile = {
                sub: subject,
                email: address,
                email_verified: true,
                name: "Google registration fixture",
              };
              const cookies = new Cookies();
              const call = async (method, route, body) => {
                const headers = new Headers({ origin: baseURL });
                if (body) headers.set("content-type", "application/json");
                if (cookies.header()) headers.set("cookie", cookies.header());
                const response = await googleHttp(
                  new Request(new URL(route, baseURL), {
                    method,
                    headers,
                    body: body ? JSON.stringify(body) : undefined,
                  }),
                );
                cookies.read(response);
                return response;
              };
              const started = await call("POST", "/api/auth/sign-in/social", {
                provider: "google",
                callbackURL: "/nalog",
                errorCallbackURL: "/prijava?google=1",
                ...rules,
              });
              if (started.status !== 200) return started;
              const authorize = new URL((await started.json()).url);
              assert.equal(authorize.origin, "https://accounts.google.com");
              const state = authorize.searchParams.get("state");
              const back = await call(
                "GET",
                `/api/auth/callback/google?code=fixture-code&state=${encodeURIComponent(state)}`,
              );
              assert.equal(back.status, 302);
              const landed = new URL(back.headers.get("location"), baseURL);
              assert.equal(landed.origin, baseURL);
              assert.equal(landed.pathname, "/nalog");
              assert.equal(landed.searchParams.get("error"), null);
              return (
                await pool.query(
                  'SELECT id, "emailVerified", role, approval FROM auth_user WHERE email=$1',
                  [address],
                )
              ).rows[0];
            };
            const accepting = { rulesVersion: COMMUNITY_RULES_VERSION };
            // A new account that came through registration's rules step.
            const joined = await through(
              "fixture-google-joined",
              "google-joined@fixture.invalid",
              accepting,
            );
            assert.deepEqual(joined, {
              id: joined.id,
              emailVerified: true,
              role: "member",
              approval: "approved",
            });
            const recorded = await acceptances(joined.id);
            assert.equal(recorded.length, 1);
            assert.equal(recorded[0].rules_version, COMMUNITY_RULES_VERSION);
            // A new account made from the sign-in page saw no step: nothing is recorded for it.
            const direct = await through("fixture-google-direct", "google-direct@fixture.invalid");
            assert.equal(direct.approval, "approved");
            assert.deepEqual(await acceptances(direct.id), []);
            // An account that already exists gets no record by signing in with Google, whichever
            // page it started from, and the record of the one that has it does not change.
            assert.equal(
              (await through("fixture-google-direct", "google-direct@fixture.invalid", accepting))
                .id,
              direct.id,
            );
            assert.deepEqual(await acceptances(direct.id), []);
            assert.equal(
              (await through("fixture-google-joined", "google-joined@fixture.invalid")).id,
              joined.id,
            );
            assert.deepEqual(await acceptances(joined.id), recorded);
            assert.equal(exchanges, 4);
            // Rules that changed while the form stood open stop the way to Google.
            const stale = await through("fixture-google-stale", "google-stale@fixture.invalid", {
              rulesVersion: "2026-10-01",
            });
            assert.equal(stale.status, 409);
            assert.deepEqual(await stale.json(), { code: "RULES_VERSION_CHANGED" });
            assert.equal(exchanges, 4);
            assert.equal(
              (
                await pool.query("SELECT count(*)::integer AS n FROM auth_user WHERE email=$1", [
                  "google-stale@fixture.invalid",
                ])
              ).rows[0].n,
              0,
            );
          } finally {
            globalThis.fetch = refusing;
          }
        },
      );
      assert.ok(
        (await pool.query("SELECT count(*)::integer AS n FROM auth_rate_limit")).rows[0].n > 0,
      );
      assert.equal(outboundAttempts, 0);
      assert.deepEqual(await outsideTables(administration, schema), outside);
    } finally {
      globalThis.fetch = originalFetch;
      try {
        if (pool) await pool.end();
        if (created) {
          const owner = (
            await administration.query(
              "SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname = $1",
              [schema],
            )
          ).rows[0]?.owner;
          assert.equal(
            owner,
            "ahibizz_ci",
            "Only this test's newly created schema may be removed.",
          );
          await administration.query(`DROP SCHEMA "${schema}" CASCADE`);
          assert.equal(
            (
              await administration.query(
                "SELECT count(*)::integer AS n FROM pg_namespace WHERE nspname = $1",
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
