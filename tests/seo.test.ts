import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { indexablePaths, organizationJsonLd, publicPageMetadata, shareImage } from "../src/lib/seo";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** The page file of each indexable address. */
const pageFiles: Record<string, string> = {
  "/": "src/app/(front)/page.tsx",
  "/ekosistem": "src/app/(front)/ekosistem/page.tsx",
  "/zajednica": "src/app/(front)/zajednica/page.tsx",
  "/investment": "src/app/(front)/investment/page.tsx",
  "/pomoc": "src/app/(otvoreno)/pomoc/page.tsx",
  "/o-nama": "src/app/(otvoreno)/o-nama/page.tsx",
  "/privatnost": "src/app/(otvoreno)/privatnost/page.tsx",
  "/pravila-zajednice": "src/app/(otvoreno)/pravila-zajednice/page.tsx",
  "/brisanje-naloga": "src/app/(otvoreno)/brisanje-naloga/page.tsx",
  "/instaliraj": "src/app/(otvoreno)/instaliraj/page.tsx",
};

test("the public pages are indexable; the Play edition has none of the web-only pages", () => {
  assert.deepEqual(indexablePaths(false), Object.keys(pageFiles));
  assert.deepEqual(indexablePaths(true), [
    "/pomoc",
    "/o-nama",
    "/privatnost",
    "/pravila-zajednice",
    "/brisanje-naloga",
  ]);
});

test("each indexable page declares itself with its own canonical address", () => {
  for (const [path, file] of Object.entries(pageFiles)) {
    const source = read(file);
    assert.match(source, /indexedPage\(/, file);
    assert.ok(
      source.includes(`indexedPage(\n  "${path}"`) || source.includes(`indexedPage("${path}"`),
      file,
    );
    assert.doesNotMatch(source, /\btitled\(/, file);
  }
});

test("everything else stays out of search engines", () => {
  // The root layout keeps noindex as the default, so pages behind sign-in inherit it.
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /robots: \{ index: false, follow: false \}/);
  assert.match(layout, /metadataBase: new URL\(origin\)/);
  assert.match(
    read("src/app/(opening)/uskoro/page.tsx"),
    /robots: \{ index: false, follow: false \}/,
  );
  // The directory home at "/" for a signed-in person keeps the default.
  assert.match(read("src/app/(front)/page.tsx"), /=== "landing" \? landingMetadata\(\) : \{\}/);
});

test("the sitemap lists exactly the indexable pages and robots.txt blocks none of them", () => {
  const sitemap = read("src/app/sitemap.ts");
  assert.match(sitemap, /indexablePaths\(IS_PLAY_EDITION\)\.map/);
  assert.doesNotMatch(sitemap, /database|directory_business|blog_article/);
  const robots = read("src/app/robots.ts");
  const disallowed = [...robots.matchAll(/^\s+"(\/[^"]*)",$/gm)].map((match) => match[1]);
  assert.ok(disallowed.length > 5);
  for (const path of indexablePaths(false))
    assert.ok(
      !disallowed.some((blocked) => path === blocked || path.startsWith(`${blocked}/`)),
      path,
    );
});

test("a public page carries a canonical address and the card a shared link shows", () => {
  const metadata = publicPageMetadata({
    path: "/pomoc",
    title: "AhiBizz pomoć",
    description: "Opis",
    locale: "bs",
  });
  assert.deepEqual(metadata.robots, { index: true, follow: true });
  assert.deepEqual(metadata.alternates, { canonical: "/pomoc" });
  assert.equal((metadata.openGraph as { locale?: string }).locale, "bs_BA");
  assert.deepEqual((metadata.openGraph as { images?: unknown }).images, [shareImage]);
  assert.equal((metadata.twitter as { card?: string }).card, "summary_large_image");
  assert.equal(publicPageMetadata({ path: "/", title: "x", locale: "en" }).description, undefined);
});

test("the share picture is a 1200 x 630 PNG", () => {
  const png = readFileSync(new URL(`../public${shareImage.url}`, import.meta.url));
  assert.equal(png.subarray(1, 4).toString("ascii"), "PNG");
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  // The script draws it from tokens, never with gold (gold is only for the word Business).
  const script = read("scripts/og-image.mjs");
  assert.match(script, /token\(dark, "--ui-page"\)/);
  assert.doesNotMatch(script, /--ui-gold|#e8c068/);
});

test("the landing page's Organization says only what the site shows and cannot close its script", () => {
  const json = organizationJsonLd("https://ahibizz.com", "Opis </script><b>");
  assert.doesNotMatch(json, /</);
  const value = JSON.parse(json);
  assert.equal(value["@type"], "Organization");
  assert.equal(value.url, "https://ahibizz.com/");
  assert.equal(value.logo, "https://ahibizz.com/app-icons/icon-512.png");
  assert.equal(value.description, "Opis </script><b>");
  assert.match(read("src/app/(front)/page.tsx"), /type="application\/ld\+json"/);
});
