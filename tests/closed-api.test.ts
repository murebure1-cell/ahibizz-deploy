import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import test from "node:test";
import { administrationWhileClosed, closedApiRefusal } from "../src/server/closed-api";

const request = () => new Request("https://ahibizz.example/api/directory/businesses");

test("with the app open nothing is asked and everything goes on", async () => {
  let asked = 0;
  const options = {
    closed: () => false,
    administration: async () => {
      asked++;
      return false;
    },
  };
  assert.equal(await closedApiRefusal(request(), options), null);
  const handler = administrationWhileClosed(async () => new Response("businesses"), options);
  assert.equal(await (await handler(request())).text(), "businesses");
  assert.equal(asked, 0);
});

test("while the app is closed a guest and a member get nothing, the administration everything", async () => {
  let reached = 0;
  const handler = (administration: boolean) =>
    administrationWhileClosed(
      async (_request: Request, context: { params: Promise<{ id: string }> }) => {
        reached++;
        return Response.json({ id: (await context.params).id, title: "Djelatnost Primjer" });
      },
      { closed: () => true, administration: async () => administration },
    );
  const context = { params: Promise.resolve({ id: "primjer" }) };
  // A guest and a signed-in member who is not the administration are the same here: refused
  // before the handler runs, so nothing of a business is read, let alone answered.
  const refused = await handler(false)(request(), context);
  assert.equal(refused.status, 403);
  assert.deepEqual(await refused.json(), { code: "APP_CLOSED" });
  assert.equal(refused.headers.get("cache-control"), "private, no-store");
  assert.equal(reached, 0);
  const shown = await handler(true)(request(), context);
  assert.equal(shown.status, 200);
  assert.deepEqual(await shown.json(), { id: "primjer", title: "Djelatnost Primjer" });
  assert.equal(reached, 1);
});

test("without a readable session nobody is the administration", async () => {
  // No sign-in service is configured in this process, so the real check answers "no".
  const refused = await closedApiRefusal(request(), { closed: () => true });
  assert.equal(refused?.status, 403);
});

/**
 * The interfaces that stay reachable while the app is closed, and why. Everything else under
 * src/app/api reads or writes the directory, or something that hangs on a business or on a
 * person's public profile, and must be wrapped with `administrationWhileClosed`.
 */
const open = new Set([
  // Signing in, registering and recovering a password.
  "auth/[...all]",
  // The signed-in person's own account: its data, settings, devices and export.
  "account",
  "account/accounts",
  "account/administration",
  "account/app-sign-in",
  "account/badges",
  "account/blocks",
  "account/blocks/[id]",
  "account/choices",
  "account/export",
  "account/logins",
  "account/membership",
  "account/menu",
  "account/message-policy/[[...path]]",
  "account/native-push",
  "account/overview",
  "account/password",
  "account/saved-articles",
  "account/saved-searches",
  "account/sessions",
  "push/[action]",
  // A screen that broke in a browser or in the app: it only takes a few plain words.
  "report",
  // The administration's own interfaces: each asks for the administrator's account itself.
  "admin/accounts",
  "admin/accounts/[id]",
  "admin/akcije",
  "admin/clanarine",
  "admin/clanovi",
  "admin/clanovi/[id]/biljeske",
  "admin/clanovi/izvoz",
  "admin/danas",
  "admin/djelatnosti",
  "admin/djelatnosti/izvoz",
  "admin/dnevnik",
  "admin/badges",
  "admin/jobs",
  "admin/partnerships",
  "admin/messages",
  "admin/moderation/[...path]",
  "admin/opening-mail",
  "admin/packages/[id]",
  // "Pošta": adminRoute asks for the administration on each of them.
  "admin/posta",
  "admin/posta/broj",
  "admin/posta/nacrti",
  "admin/posta/prilog",
  "admin/posta/primalac",
  "admin/posta/razgovor",
  "admin/posta/sabloni",
  "admin/posta/salji",
  "admin/pomoc",
  "admin/pomoc/[id]",
  "admin/preregistrations/[action]",
  "admin/review-reports/[[...path]]",
  "admin/sadrzaj",
  "admin/sistem",
  "admin/statistics",
  "admin/tekstovi",
  "admin/tekstovi/pitanja",
  "admin/tekstovi/prijevod",
  "admin/today",
  "admin/uplate",
  "admin/uplate/izvoz",
  "admin/verification/[kind]/[id]",
  // Dodo's webhook: authenticated by its signature, and 404 while billing is off.
  "checkout/webhook",
  // The administration's view of billing: each asks for the administrator's account itself.
  "checkout/admin",
  "checkout/admin/resolve",
  // What the open pages use: the app's version, the rules, articles and their pictures, the
  // app's texts, help and deletion requests, the investor application, the banner's and the
  // landing page's pictures, and health.
  "app/version",
  "community-rules",
  "content/articles",
  "content/articles/[slug]",
  "content/articles/[slug]/bookmark",
  "content/articles/[slug]/image",
  "content/texts/[id]",
  "health/live",
  "health/ready",
  "home-banner/[id]/image",
  "investment/applications",
  "naslovna/slika/[id]",
  "support/deletion",
  "support/requests",
]);

function routes(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return routes(path);
    return entry.name === "route.ts" ? [path] : [];
  });
}

test("every interface is either named as open or closed to all but the administration", () => {
  const root = join(import.meta.dirname, "..", "src", "app", "api");
  const found = new Set<string>();
  let wrapped = 0;
  for (const file of routes(root)) {
    const name = relative(root, join(file, "..")).split(sep).join("/");
    found.add(name);
    const source = readFileSync(file, "utf8");
    if (open.has(name)) {
      assert.ok(!source.includes("administrationWhileClosed"), `${name}: listed as open`);
      continue;
    }
    wrapped++;
    // No method is exported bare: each one goes through the wrapper.
    assert.doesNotMatch(
      source,
      /^export (?:async )?function (?:GET|POST|PUT|PATCH|DELETE|HEAD)\b/m,
      `${name}: a method is exported without the closed-app wrapper`,
    );
    const methods = [
      ...source.matchAll(/^export const (GET|POST|PUT|PATCH|DELETE|HEAD) = (.*)$/gm),
    ];
    assert.ok(methods.length > 0, `${name}: no method found`);
    for (const [, method, value] of methods)
      assert.ok(
        value?.startsWith("administrationWhileClosed("),
        `${name}: ${method} must be wrapped with administrationWhileClosed`,
      );
  }
  for (const name of open) assert.ok(found.has(name), `${name}: listed as open but not found`);
  // The directory and everything that hangs on it.
  for (const name of [
    "directory/[...path]",
    // "Tačke na mapi" writes the directory; the administration's own, and still wrapped.
    "admin/map-points",
    "business-details/[...path]",
    "business-media/[...path]",
    "business-menu/[id]/public",
    "booking/[...path]",
    "favorites/[[...path]]",
    "people/[...path]",
    "public-people/[id]/businesses",
    "reels/[...path]",
    "rentals/[...path]",
    "reviews/[...path]",
    "stays/[...path]",
    "views",
  ])
    assert.ok(found.has(name) && !open.has(name), name);
  assert.ok(wrapped >= 24);
});

/**
 * A page's title and description are written beside the redirect that the closed app answers
 * with (found on the business profile, 2026-12-05: a signed-in person who is not the
 * administration, or anyone sending a made-up session cookie, could read a business's name,
 * place and description from the answer that sent them to "Uskoro otvaramo"). So a page of the
 * app whose metadata reads anything asks `closedToVisitor()` first and names nothing then.
 */
test("no page of the app names what it shows in its title while the app is closed", () => {
  const app = join(import.meta.dirname, "..", "src", "app");
  const pages = (directory: string): string[] =>
    readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return pages(path);
      return entry.name === "page.tsx" || entry.name === "layout.tsx" ? [path] : [];
    });
  let reading = 0;
  for (const group of ["(public)", "(viewer)"])
    for (const file of pages(join(app, group))) {
      const source = readFileSync(file, "utf8");
      const start = source.search(/^export (?:async )?function generateMetadata\b/m);
      // `export const generateMetadata = titled("…")` is a fixed text and reads nothing.
      if (start < 0) continue;
      const body = source.slice(start, source.indexOf("\n}\n", start));
      // Fixed words chosen by the address alone read nothing either.
      if (!/await (?!getTranslator\(\)|params\b|searchParams\b)/.test(body)) continue;
      reading++;
      const gate = body.indexOf("await closedToVisitor()");
      const name = relative(app, file).split(sep).join("/");
      assert.ok(gate >= 0, `${name}: generateMetadata must ask closedToVisitor() first`);
      const before = body.slice(0, gate);
      assert.doesNotMatch(
        before,
        /await (?!getTranslator\(\)|params\b|searchParams\b)\w/,
        `${name}: nothing is read before the gate`,
      );
    }
  // The business profile, the directions to it and an article.
  assert.equal(reading, 3);
});
