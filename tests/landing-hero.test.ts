import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const hero = read("components/landing/LandingHero.tsx");
const gallery = read("components/landing/HeroGallery.tsx");
const css = read("components/landing/landing-hero.module.css").replace(/\/\*[\s\S]*?\*\//g, "");

// The fifth version's heading (prototype "Web i ulaz"): text beside a grid of photos, on a phone a
// row of photos to swipe. The old phone with its sign-up demo and floating labels is gone.

test("the hero's photos lie in the app and the owner can put his own in their place", () => {
  const photos = [...hero.matchAll(/"(\/foto\/[\w-]+\.webp)"/g)].map((match) => match[1]);
  assert.equal(photos.length, 5);
  for (const photo of photos)
    assert.ok(existsSync(new URL(`../public${photo}`, import.meta.url)), photo);
  // Every photo goes through the landing editor's image swap.
  assert.match(hero, /heroPhotos\.map\(\(src\) => image\(src\)\)/);
  assert.match(hero, /getLandingImage\(\)/);
});

test("the photos are decoration: hidden from screen readers and without alt text", () => {
  assert.match(hero, /<div className=\{styles\.gallery\} aria-hidden="true">/);
  assert.match(gallery, /<div className=\{styles\.phoneGallery\} aria-hidden="true">/);
  for (const source of [hero, gallery]) assert.doesNotMatch(source, /alt="[^"]/);
});

test("while the app is closed the hero leads only to registration and sign-in", () => {
  assert.match(hero, /landingEntry\(closed\)/);
  assert.match(hero, /closed\s*\?\s*\{ href: landingPaths\.signIn/);
  assert.doesNotMatch(hero, /homePath|landingPaths\.enter/);
  // The promise to write by e-mail stands only while it is closed.
  assert.match(hero, /\{closed && \(\s*<p className=\{styles\.notice\}>/);
});

test("only the ping moves, it waits off the screen and stands still under reduced motion", () => {
  assert.match(hero, /<span className=\{styles\.ping\} aria-hidden="true" data-loop="" \/>/);
  assert.match(
    css,
    /@media \(prefers-reduced-motion: no-preference\) \{\s*\.ping::after \{\s*animation: hero-ping var\(--motion-ping\) var\(--ease-out\) infinite;/,
  );
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\) \{\s*\.ping::after \{\s*animation: none;/,
  );
  assert.equal((css.match(/animation:/g) ?? []).length, 2, "nothing else in the hero animates");
  assert.doesNotMatch(css, /(?<![\w-])\d*\.?\d+m?s\b/, "no literal duration");
  assert.doesNotMatch(css, /cubic-bezier|#[0-9a-f]{3,8}\b|rgb\(/i, "no literal colour or curve");
});
