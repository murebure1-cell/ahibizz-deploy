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
  // The preview pages come after it, so their own framing rule wins.
  const previews = policy.filter((rule) => rule.source !== pages.source);
  assert.ok(previews.every((rule) => policy.indexOf(rule) > policy.indexOf(pages)));
});
