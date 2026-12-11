import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { landingAbout, landingAnchors, landingSections } from "../src/lib/landing";
import {
  type FeatureItem,
  featuresPhone,
  landingFeatureGroups,
  landingSteps,
  landingWhy,
} from "../src/lib/landing-tour";

const landingDir = join(import.meta.dirname, "..", "src", "components", "landing");
const source = (name: string) => readFileSync(join(landingDir, name), "utf8");
const tourFiles = [
  "LandingAbout.tsx",
  "LandingFeatures.tsx",
  "FeatureTabs.tsx",
  "LandingCategories.tsx",
  "LandingWhy.tsx",
  "LandingSteps.tsx",
];

/** Every string inside a value, however deep. */
function texts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(texts);
  if (value && typeof value === "object") return Object.values(value).flatMap(texts);
  return [];
}

const tour = [
  ...texts(landingAbout),
  ...texts(landingFeatureGroups),
  ...texts(landingWhy),
  ...texts(landingSteps),
  ...texts(featuresPhone),
];

test("the tour promises no money and never says faith is checked", () => {
  const promise = /profit|dobit|kamat|ulaganj|investitor|zarad|finansiranj/i;
  const allowed = landingWhy.small;
  assert.equal(allowed, "AhiBizz ne obećava zaradu. Pomaže da se nađemo.");
  assert.deepEqual(
    tour.filter((text) => promise.test(text) && text !== allowed),
    [],
  );
  // The administration reviews the business, never anyone's faith or practice.
  assert.deepEqual(
    tour.filter((text) => /provjer\w* (vjer|praktič)|vjer\w* (se )?provjer/i.test(text)),
    [],
  );
  // The paid membership is "članarina" everywhere; a package never grants a badge.
  assert.deepEqual(
    tour.filter((text) => /paket|oznak\w* provjere|halal/i.test(text)),
    [],
  );
  for (const file of tourFiles) assert.doesNotMatch(source(file), /paket|Prisloni/i, file);
});

test("Business stands in step 3 only as a name, filled in so it can be gold", () => {
  const third = landingSteps.steps[2];
  assert.match(third.text, /\{business\}/);
  assert.doesNotMatch(third.text, /Business/);
  const steps = source("LandingSteps.tsx");
  assert.match(steps, /packageName\("business"\)/);
  assert.match(steps, /className=\{styles\.gold\}/);
  // Prices and limits come from lib/packages.ts, never written into the tour; the fifth
  // version's steps name no price at all (the prices stand in Članarine).
  assert.doesNotMatch(tour.join("\n"), /\d+,\d\d|KM/);
  assert.doesNotMatch(steps, /packageMonthlyPrice|\d+[.,]\d\d/);
});

test('"Zašto AhiBizz" is the slogan and three reasons; the globe and its map are gone', () => {
  // The fifth version (prototype "Web i ulaz", owner 2026-12-11: "1:1") draws no globe, and the
  // globe, its still map and their texts have left the code (2026-12-11).
  const why = source("LandingWhy.tsx").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(why, /WhyGlobe|whyMap|<svg|<canvas/);
  assert.match(why, /landingWhy\.slogan\.map\(/);
  assert.match(why, /landingWhy\.points\.map\(/);
  assert.equal(landingWhy.points.length, 3);
  for (const file of ["WhyGlobe.tsx", "why-map.ts", "why-globe.module.css"])
    assert.ok(!existsSync(join(landingDir, file)), file);
  assert.ok(!existsSync(join(landingDir, "..", "..", "lib", "why-globe.ts")));
  assert.deepEqual(Object.keys(landingWhy).sort(), ["points", "slogan", "small"]);
});

test("the tour links only within the page while the app is closed", () => {
  for (const file of tourFiles) {
    const hrefs = [...source(file).matchAll(/href=\{?["`]([^"`]+)["`]/g)].map(
      (match) => match[1] ?? "",
    );
    for (const href of hrefs) assert.match(href, /^#/, `${file}: ${href}`);
  }
  const items: readonly FeatureItem[] = landingFeatureGroups.groups.flatMap(
    (group) => group.items as readonly FeatureItem[],
  );
  const anchors = items.flatMap((item) => (item.anchor ? [item.anchor] : []));
  assert.deepEqual(anchors, [
    landingAnchors.sisters,
    landingAnchors.bot,
    landingSections.packages,
    landingAnchors.community,
  ]);
  // AHI zajednica does not exist in the Play edition.
  const community = items.find((item) => item.anchor === landingAnchors.community);
  assert.equal(community?.webOnly, true);
  assert.match(source("LandingFeatures.tsx"), /IS_PLAY_EDITION/);
  // The categories are words, not links.
  assert.doesNotMatch(source("LandingCategories.tsx"), /<a\b|href=/);
});

test("the tour moves only through tokens and stands still under reduced motion", () => {
  for (const name of [
    "landing-features.module.css",
    "landing-categories.module.css",
    "landing-why.module.css",
    "landing-steps.module.css",
  ]) {
    const css = source(name);
    assert.doesNotMatch(css, /\d(ms|s)\b|cubic-bezier|#[0-9a-f]{3,8}\b|rgba?\(/i, name);
    if (/transition|animation/.test(css)) assert.match(css, /prefers-reduced-motion: reduce/, name);
  }
  // The steps stand still: a numbered list drawn on the server, without the old player.
  assert.doesNotMatch(source("landing-steps.module.css"), /animation|transition/);
  assert.doesNotMatch(source("LandingSteps.tsx"), /"use client"|StepsPlayer|data-loop/);
  // The tabs of Mogućnosti need the browser for their keys and their line, which slides on the
  // tokens only where motion is welcome; the items themselves are drawn on the server.
  const features = source("landing-features.module.css");
  assert.match(features, /transform var\(--motion-slow\) var\(--ease-out\)/);
  assert.match(features, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(source("FeatureTabs.tsx"), /^"use client";/);
  assert.doesNotMatch(source("LandingFeatures.tsx"), /"use client"/);
  assert.doesNotMatch(source("FeatureTabs.tsx"), /lib\/packages|next\/image/);
});
