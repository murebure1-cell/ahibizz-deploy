import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { type DrawnPage, drawnPage, sharedHome, sharedHomeKey } from "../src/server/shared-home";
import { forgetSharedReads } from "../src/server/shared-read";

const asked = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  new NextRequest(`http://127.0.0.1:3000${path}`, {
    method,
    headers: { accept: "text/html,*/*;q=0.8", "accept-language": "de", ...headers },
  });

test("only a guest's plain home is shared, by language", () => {
  assert.deepEqual(sharedHomeKey(asked("/")), { path: "/", locale: "de" });
  assert.deepEqual(sharedHomeKey(asked("/pocetna?fbclid=x&utm_source=fb")), {
    path: "/pocetna",
    locale: "de",
  });
  assert.equal(sharedHomeKey(asked("/", { cookie: "ahibizz-lang=ar" }))?.locale, "ar");
  for (const [what, request] of Object.entries({
    member: asked("/pocetna", { cookie: "better-auth.session_token=abc" }),
    "member over HTTPS": asked("/", { cookie: "__Secure-better-auth.session_token=abc" }),
    place: asked("/pocetna?mjesto=Tuzla"),
    "installed app": asked("/?source=pwa"),
    data: asked("/pocetna", { accept: "*/*" }),
    "another page": asked("/pretraga"),
    "another method": asked("/", {}, "HEAD"),
  }))
    assert.equal(sharedHomeKey(request), null, what);
});

test("a page gives up its nonce; an error, a cookie or a page without a policy is not shared", async () => {
  const answer = (headers: Record<string, string>, status = 200) =>
    drawnPage(
      new Response('<script nonce="abc"></script><script nonce="abc"></script>', {
        status,
        headers: { "content-type": "text/html; charset=utf-8", ...headers },
      }),
    );
  const policy = { "content-security-policy": "script-src 'nonce-abc' 'strict-dynamic'" };
  const page = await answer({ ...policy, "cache-control": "private, no-store" });
  assert.equal(
    page?.parts.join("new"),
    '<script nonce="new"></script><script nonce="new"></script>',
  );
  assert.equal(page?.headers["cache-control"], "private, no-store");
  assert.equal(await answer({}), null);
  assert.equal(await answer(policy, 500), null);
  assert.equal(await answer({ ...policy, "set-cookie": "a=b" }), null);
});

test("a thousand guests get one drawing a minute; a change or a failed one is drawn again", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  forgetSharedReads();
  let drawings = 0;
  let next: DrawnPage | null = { parts: ["a", "b"], headers: {}, whole: true };
  const draw = async () => {
    drawings++;
    return next;
  };
  await Promise.all(Array.from({ length: 1000 }, () => sharedHome(asked("/"), draw)));
  assert.equal(drawings, 1);
  await sharedHome(asked("/", { "accept-language": "bs" }), draw);
  assert.equal(drawings, 2);
  forgetSharedReads();
  await sharedHome(asked("/"), draw);
  assert.equal(drawings, 3);
  t.mock.timers.tick(60_000);
  // Drawn while the database was silent: shown to who asked, not kept.
  next = { parts: ["a"], headers: {}, whole: false };
  assert.equal((await sharedHome(asked("/"), draw))?.parts.length, 1);
  next = null;
  assert.equal(await sharedHome(asked("/"), draw), null);
  assert.equal(
    await sharedHome(asked("/"), async () => Promise.reject(new Error("fixture"))),
    null,
  );
  assert.equal(drawings, 5);
  forgetSharedReads();
});
