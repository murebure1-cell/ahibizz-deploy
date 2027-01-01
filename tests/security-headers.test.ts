import assert from "node:assert/strict";
import test from "node:test";

test("the pages' content policy stays off /api, whose files send their own sandbox", async () => {
  const { createNextConfig } = await import("../next.config");
  const rules = (await createNextConfig("web").headers?.()) ?? [];
  const policy = rules.filter((rule) =>
    rule.headers.some((header) => header.key === "Content-Security-Policy"),
  );
  const pages = policy.find((rule) => rule.source.startsWith("/:path("));
  assert.ok(pages, "a site-wide policy for the pages");
  assert.match(
    pages.headers.find((header) => header.key === "Content-Security-Policy")?.value ?? "",
    /frame-ancestors 'none'; base-uri 'self'; object-src 'none'/,
  );
  // Next reads the rule's pattern after "/:path"; the same pattern decides here.
  const pattern = new RegExp(`^${pages.source.slice("/:path".length)}$`);
  for (const path of ["", "pretraga", "nalog", "djelatnosti/abc"])
    assert.ok(pattern.test(path), path);
  for (const path of ["api/business-media/public/x/cover/0", "api/naslovna/slika/x"])
    assert.equal(pattern.test(path), false, path);
  // A page gets its whole policy from src/proxy.ts; this one is left for the files.
  assert.equal(policy.length, 1);
});

test("every page lets only its own scripts run, with a fresh nonce each time", async () => {
  const { NextRequest } = await import("next/server");
  const { proxy } = await import("../src/proxy");
  const { appearanceBootstrap } = await import("../src/lib/appearance");
  const { createHash } = await import("node:crypto");
  const setting = process.env.AHIBIZZ_OPENING_AT;
  process.env.AHIBIZZ_OPENING_AT = "off";
  try {
    const sent = async (path: string) =>
      (await proxy(new NextRequest(`http://127.0.0.1:3000${path}`))).headers.get(
        "content-security-policy",
      );
    assert.match(
      (await sent("/pregled-naslovne")) ?? "",
      /^frame-ancestors 'self'; base-uri 'self'/,
    );
    assert.match(
      (await sent("/sadrzaj/izgled/pregled")) ?? "",
      /^frame-ancestors 'self'; form-action 'none'; connect-src 'none'; /,
    );
    const policies = [1, 2].map(async () => {
      const response = await proxy(new NextRequest("http://127.0.0.1:3000/pretraga"));
      const policy = response.headers.get("content-security-policy") ?? "";
      // Next finds the nonce for its own scripts in the request it passes on.
      assert.equal(response.headers.get("x-middleware-request-content-security-policy"), policy);
      return policy;
    });
    const [first = "", second = ""] = await Promise.all(policies);
    const nonce = (policy: string) => /'nonce-([^']+)'/.exec(policy)?.[1];
    assert.ok(nonce(first) && nonce(second) && nonce(first) !== nonce(second));
    const hash = createHash("sha256").update(appearanceBootstrap).digest("base64");
    assert.ok(first.includes(`'sha256-${hash}'`));
    assert.match(
      first,
      /^frame-ancestors 'none'; base-uri 'self'; object-src 'none'; script-src 'nonce-[^']+' 'strict-dynamic' /,
    );
    assert.match(first, /worker-src 'self' blob:$/);
    assert.doesNotMatch(first, /'unsafe-eval'/);
  } finally {
    if (setting === undefined) delete process.env.AHIBIZZ_OPENING_AT;
    else process.env.AHIBIZZ_OPENING_AT = setting;
  }
});
