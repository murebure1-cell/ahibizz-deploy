import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { whyMap } from "../src/components/landing/why-map";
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

test("the globe's map still joins home to seven cities; the fifth version shows the slogan instead", () => {
  assert.equal(whyMap.cities.length, 7);
  const arcs = new Set(whyMap.cities.map((city) => city.arc));
  assert.equal(arcs.size, 7);
  for (const city of whyMap.cities) {
    assert.ok(city.arc.startsWith(`M${whyMap.home.x} ${whyMap.home.y}Q`), city.name);
    assert.ok(city.x >= 0 && city.x <= whyMap.width && city.y >= 0 && city.y <= whyMap.height);
    // On the globe each city stands where it is on the earth, north of the equator.
    assert.ok(city.latitude > 0 && city.latitude < 90, city.name);
    assert.ok(Math.abs(city.longitude) <= 180, city.name);
  }
  assert.ok(whyMap.home.latitude > 42.5 && whyMap.home.latitude < 45.3);
  assert.ok(whyMap.home.longitude > 15.7 && whyMap.home.longitude < 19.7);
  assert.deepEqual(
    whyMap.cities.map((city) => city.name),
    ["Beč", "Berlin", "Stockholm", "London", "Istanbul", "Toronto", "Chicago"],
  );
  // The label names the same cities, in the same order.
  assert.match(
    landingWhy.globeLabel,
    /^Globus: Bosna i Hercegovina povezana s Bečom, Berlinom, Stockholmom, Londonom, Istanbulom, Torontom i Chicagom$/,
  );
  // The fifth version's "Zašto AhiBizz" (prototype, owner 2026-12-11: "1:1") is the slogan and
  // three reasons, without the globe; WhyGlobe and its map stay in the code for the owner's choice.
  const why = source("LandingWhy.tsx").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(why, /WhyGlobe|whyMap|<svg/);
  assert.match(why, /landingWhy\.slogan\.map\(/);
  assert.match(why, /landingWhy\.points\.map\(/);
  assert.match(source("WhyGlobe.tsx"), /export function WhyGlobe/);
  // The still map's window over Europe holds the five European cities and home.
  const { europe } = whyMap;
  const inside = (x: number, y: number) =>
    x >= europe.x && x <= europe.x + europe.width && y >= europe.y && y <= europe.y + europe.height;
  assert.ok(inside(whyMap.home.x, whyMap.home.y));
  assert.deepEqual(
    whyMap.cities.filter((city) => inside(city.x, city.y)).map((city) => city.name),
    ["Beč", "Berlin", "Stockholm", "London", "Istanbul"],
  );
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
