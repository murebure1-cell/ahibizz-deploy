import assert from "node:assert/strict";
import test from "node:test";
import { authReturnLinks } from "../src/lib/auth-return";
import { COMMUNITY_RULES_VERSION } from "../src/lib/community-rules";
import type { AuthService } from "../src/server/auth";
import { acceptsCurrentRules } from "../src/server/auth/rules-consent";
import { createAuthHttpHandler } from "../src/server/auth-http";

const baseURL = "https://fixture.invalid";
function handler(reply: () => Response) {
  return createAuthHttpHandler({
    baseURL,
    auth: { handler: async () => reply() } as unknown as AuthService,
    readUser: async () => null,
  });
}

test("empty JSON-labelled email redirects keep status, location and every cookie", async () => {
  const http = handler(() => {
    const headers = new Headers({
      "Content-Type": "application/json",
      Location: `${baseURL}/nova-lozinka?token=fixture`,
    });
    headers.append("Set-Cookie", "first=one; HttpOnly; Secure; SameSite=Lax");
    headers.append("Set-Cookie", "second=two; HttpOnly; Secure; SameSite=Lax");
    return new Response(null, { status: 302, headers });
  });
  const response = await http(new Request(`${baseURL}/api/auth/reset-password/abcdefgh12345678`));
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), `${baseURL}/nova-lozinka?token=fixture`);
  assert.equal(response.headers.getSetCookie().length, 2);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(await response.text(), "");
});

test("successful POSTs remove library tokens and recompute body framing", async () => {
  const http = handler(
    () =>
      new Response(JSON.stringify({ token: "must-not-be-exposed", user: { id: "fixture" } }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Content-Length": "999" },
      }),
  );
  const response = await http(
    new Request(`${baseURL}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { Origin: baseURL, "Content-Type": "application/json" },
      body: JSON.stringify({ email: "member@fixture.invalid", password: "fixture-password" }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-length"), null);
  assert.deepEqual(await response.json(), { ok: true });
});

test("unknown routes, untrusted origins and injected roles never reach the auth library", async () => {
  let called = 0;
  const http = handler(() => {
    called++;
    return Response.json({ ok: true });
  });
  const post = (path: string, origin: string, body: unknown) =>
    http(
      new Request(`${baseURL}/api/auth/${path}`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  assert.equal((await post("delete-user", baseURL, {})).status, 404);
  assert.equal((await post("sign-out", "https://other.invalid", {})).status, 403);
  assert.equal((await post("sign-up/email", baseURL, { role: "owner" })).status, 400);
  assert.equal(called, 0);
});

test("registration and resend retain the safe booking callback without altering auth fields", async () => {
  const destination = "/djelatnosti/11111111-1111-4111-8111-111111111111#business-appointments";
  const callbackURL = authReturnLinks(destination).verification;
  const received: unknown[] = [];
  const http = createAuthHttpHandler({
    baseURL,
    auth: {
      handler: async (request: Request) => {
        received.push(await request.json());
        return Response.json({ user: { id: "fixture" } });
      },
    } as unknown as AuthService,
    readUser: async () => null,
  });
  const signup = {
    name: "Fixture Member",
    email: "member@fixture.invalid",
    password: "fixture-password",
    callbackURL,
    rulesVersion: COMMUNITY_RULES_VERSION,
  };
  const resend = { email: signup.email, callbackURL };
  for (const [path, body] of [
    ["sign-up/email", signup],
    ["send-verification-email", resend],
  ] as const) {
    const response = await http(
      new Request(`${baseURL}/api/auth/${path}`, {
        method: "POST",
        headers: { Origin: baseURL, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
  }
  assert.deepEqual(received, [signup, resend]);
  assert.equal(new URL(callbackURL, baseURL).searchParams.get("nastavi"), destination);
});

test("registration needs the community rules in force; another version is refused before anything is counted", async () => {
  assert.equal(acceptsCurrentRules(COMMUNITY_RULES_VERSION), true);
  for (const version of [undefined, null, "", "2020-01-01", ` ${COMMUNITY_RULES_VERSION}`, true, 1])
    assert.equal(acceptsCurrentRules(version), false, String(version));
  assert.equal(acceptsCurrentRules([COMMUNITY_RULES_VERSION]), false);
  let called = 0;
  let limited = 0;
  const http = createAuthHttpHandler({
    baseURL,
    auth: {
      handler: async () => {
        called++;
        return Response.json({ user: { id: "fixture" } });
      },
    } as unknown as AuthService,
    readUser: async () => null,
    limitEmail: async () => {
      limited++;
      return { allowed: true };
    },
  });
  const register = (rules: Record<string, unknown>) =>
    http(
      new Request(`${baseURL}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { Origin: baseURL, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Fixture Member",
          email: "member@fixture.invalid",
          password: "fixture-password",
          ...rules,
        }),
      }),
    );
  for (const rules of [
    {},
    { rulesVersion: "2020-01-01" },
    { rulesVersion: "" },
    { rulesVersion: true },
    { rulesVersion: [COMMUNITY_RULES_VERSION] },
  ]) {
    const refused = await register(rules);
    assert.equal(refused.status, 409, JSON.stringify(rules));
    assert.deepEqual(await refused.json(), { code: "RULES_VERSION_CHANGED" });
    assert.equal(refused.headers.get("cache-control"), "no-store");
  }
  // Neither the library nor the address's hourly allowance has seen a refused registration.
  assert.equal(called, 0);
  assert.equal(limited, 0);
  const accepted = await register({ rulesVersion: COMMUNITY_RULES_VERSION });
  assert.equal(accepted.status, 200);
  assert.deepEqual(await accepted.json(), { ok: true });
  assert.equal(called, 1);
  assert.equal(limited, 1);
});

test("per-address limits answer 429 before the auth library and fail open on errors", async () => {
  let called = 0;
  const seen: [string, unknown][] = [];
  const signIn = (limitEmail: Parameters<typeof createAuthHttpHandler>[0]["limitEmail"]) =>
    createAuthHttpHandler({
      baseURL,
      auth: {
        handler: async () => {
          called++;
          return Response.json({ error: "INVALID_EMAIL_OR_PASSWORD" }, { status: 401 });
        },
      } as unknown as AuthService,
      readUser: async () => null,
      limitEmail,
    })(
      new Request(`${baseURL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { Origin: baseURL, "Content-Type": "application/json" },
        body: JSON.stringify({ email: "Member@Fixture.invalid", password: "fixture-password" }),
      }),
    );
  const limited = await signIn(async (path, email) => {
    seen.push([path, email]);
    return { allowed: false, retryAfter: 42 };
  });
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { code: "RATE_LIMITED" });
  assert.equal(limited.headers.get("retry-after"), "42");
  assert.equal(limited.headers.get("x-retry-after"), "42");
  assert.equal(limited.headers.get("cache-control"), "no-store");
  assert.equal(called, 0);
  assert.deepEqual(seen, [["/sign-in/email", "Member@Fixture.invalid"]]);
  const allowed = await signIn(async () => ({ allowed: true }));
  assert.equal(allowed.status, 401);
  assert.equal(called, 1);
  const broken = await signIn(async () => {
    throw new Error("database unavailable");
  });
  assert.equal(broken.status, 401);
  assert.equal(called, 2);
});

test("Google routes open only when configured and only lead to Google or back to this site", async () => {
  const seen: string[] = [];
  const forwarded: unknown[] = [];
  const bodies: Record<string, unknown>[] = [];
  const google = (libraryUrl: string, providers: string[] = ["google"]) =>
    createAuthHttpHandler({
      baseURL,
      auth: {
        handler: async (request: Request) => {
          seen.push(new URL(request.url).pathname);
          if (request.method === "GET") {
            const headers = new Headers({ Location: `${baseURL}/nalog` });
            headers.append("Set-Cookie", "session=fixture; HttpOnly; Secure; SameSite=Lax");
            return new Response(null, { status: 302, headers });
          }
          const sent = (await request.json()) as Record<string, unknown>;
          forwarded.push(sent.disableRedirect);
          bodies.push(sent);
          // Like the library: the URL in the body and, unless disabled, also a Location header.
          return Response.json(
            { url: libraryUrl, redirect: !sent.disableRedirect },
            { headers: { Location: libraryUrl } },
          );
        },
      } as unknown as AuthService,
      readUser: async () => null,
      socialProviders: providers,
    });
  const start = (http: ReturnType<typeof google>, body: Record<string, unknown>) =>
    http(
      new Request(`${baseURL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { Origin: baseURL, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const authorize = "https://accounts.google.com/o/oauth2/v2/auth?client_id=fixture&state=s";
  const off = google(authorize, []);
  assert.equal((await start(off, { provider: "google" })).status, 404);
  assert.equal((await off(new Request(`${baseURL}/api/auth/callback/google?code=c`))).status, 404);
  const on = google(authorize);
  const accepted = await start(on, {
    provider: "google",
    callbackURL: "/nalog",
    errorCallbackURL: "/prijava?google=1",
  });
  assert.equal(accepted.status, 200);
  assert.deepEqual(await accepted.json(), { url: authorize });
  assert.equal(accepted.headers.get("location"), null);
  assert.deepEqual(forwarded, [true]);
  assert.equal((await start(on, { provider: "github" })).status, 404);
  assert.equal(
    (await start(on, { provider: "google", errorCallbackURL: "https://evil.invalid/x" })).status,
    400,
  );
  assert.equal((await start(on, { provider: "google", idToken: "forged" })).status, 400);
  // From registration's rules step the accepted version goes into the state that travels to
  // Google and back; a sign-in carries none, and the browser cannot write that state itself.
  assert.equal(bodies.at(-1)?.additionalData, undefined);
  const reached = bodies.length;
  const fromRules = await start(on, { provider: "google", rulesVersion: COMMUNITY_RULES_VERSION });
  assert.equal(fromRules.status, 200);
  assert.deepEqual(bodies.at(-1), {
    provider: "google",
    disableRedirect: true,
    additionalData: { rulesVersion: COMMUNITY_RULES_VERSION },
  });
  const stale = await start(on, { provider: "google", rulesVersion: "2020-01-01" });
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { code: "RULES_VERSION_CHANGED" });
  assert.equal(
    (
      await start(on, {
        provider: "google",
        additionalData: { rulesVersion: COMMUNITY_RULES_VERSION },
      })
    ).status,
    400,
  );
  assert.equal(bodies.length, reached + 1);
  // A foreign authorization address is refused, whether it arrives as Location or in the body.
  assert.equal(
    (await start(google("https://evil.invalid/o/oauth2/auth"), { provider: "google" })).status,
    400,
  );
  const back = await on(new Request(`${baseURL}/api/auth/callback/google?code=c&state=s`));
  assert.equal(back.status, 302);
  assert.equal(back.headers.get("location"), `${baseURL}/nalog`);
  assert.equal(back.headers.getSetCookie().length, 1);
  assert.equal((await on(new Request(`${baseURL}/api/auth/callback/github?code=c`))).status, 404);
  assert.ok(
    seen.every(
      (path) => path === "/api/auth/sign-in/social" || path === "/api/auth/callback/google",
    ),
  );
});

test("device-account routes carry session tokens, so the browser never reaches them", async () => {
  let called = 0;
  const http = handler(() => {
    called++;
    return Response.json([{ session: { token: "must-not-be-exposed" } }]);
  });
  for (const path of ["/multi-session/list-device-sessions", "/device-session/remember"]) {
    const response = await http(new Request(`${baseURL}/api/auth${path}`));
    assert.equal(response.status, 404, path);
  }
  for (const path of [
    "/multi-session/set-active",
    "/multi-session/revoke",
    "/device-session/remember",
  ]) {
    const response = await http(
      new Request(`${baseURL}/api/auth${path}`, {
        method: "POST",
        headers: { Origin: baseURL, "Content-Type": "application/json" },
        body: JSON.stringify({ sessionToken: "fixture" }),
      }),
    );
    assert.equal(response.status, 404, path);
  }
  assert.equal(called, 0);
});

test("a successful sign-in starts the address's counter afresh; a failed one does not", async () => {
  const cleared: unknown[] = [];
  let ok = false;
  const http = createAuthHttpHandler({
    baseURL,
    auth: {
      handler: async () =>
        ok
          ? Response.json({ user: { id: "fixture" } })
          : Response.json({ code: "INVALID_EMAIL_OR_PASSWORD" }, { status: 401 }),
    } as unknown as AuthService,
    readUser: async () => null,
    limitEmail: async () => ({ allowed: true }),
    clearEmail: async (_path, email) => {
      cleared.push(email);
    },
  });
  const signIn = () =>
    http(
      new Request(`${baseURL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { Origin: baseURL, "Content-Type": "application/json" },
        body: JSON.stringify({ email: "member@fixture.invalid", password: "fixture-password" }),
      }),
    );
  assert.equal((await signIn()).status, 401);
  assert.deepEqual(cleared, []);
  ok = true;
  assert.equal((await signIn()).status, 200);
  assert.deepEqual(cleared, ["member@fixture.invalid"]);
});
