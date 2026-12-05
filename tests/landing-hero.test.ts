import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const hero = read("components/landing/LandingHero.tsx");
const css = read("components/landing/landing-hero.module.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** The first rule for exactly this selector, as written. */
const rule = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return css.match(new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`))?.[1] ?? "";
};
const px = (block: string, property: string) =>
  Number(block.match(new RegExp(`(?:^|\\s)${property}: (-?[\\d.]+)px`))?.[1]);

test("the hero's labels stay off the phone's screen and off the text beside it", () => {
  // They are placed from the phone itself (inside it, after its screen), so they move with it.
  assert.match(
    hero,
    /<div className=\{styles\.device\}>\s*<SignUpDemo \/>\s*<div className=\{`\$\{styles\.label\} \$\{styles\.labelWorker\}`\}>[\s\S]*?<div className=\{`\$\{styles\.label\} \$\{styles\.labelBooking\}`\}>/,
  );
  // The appointment rests on the phone's top corner, overlapping only its frame; the craftsman
  // stands across its foot. Neither reaches out further than the room between the phone and
  // the text: the picture's own margin on each side and the row's gap.
  const label = rule(".label");
  const reach = px(label, "--hero-label-reach");
  const overlap = px(label, "--hero-label-overlap");
  const room = (px(rule(".mock"), "width") - px(rule(".device"), "width")) / 2;
  const gap = px(rule(".heroRow"), "gap");
  assert.ok(reach > 0 && reach < room + gap, `reach ${reach} within ${room + gap}`);
  // The screen sits 9 px inside the frame and its content another 18 px in.
  assert.ok(overlap < 9 + 18, `overlap ${overlap}`);
  assert.match(
    rule(".labelBooking"),
    /inset-block-end: calc\(100% - var\(--hero-label-overlap\)\);\s*inset-inline-end: calc\(-1 \* var\(--hero-label-reach\)\)/,
  );
  assert.match(
    rule(".labelWorker"),
    /inset-block-end: calc\(-1 \* var\(--hero-label-below\)\);\s*inset-inline-start: calc\(-1 \* var\(--hero-label-reach\)\)/,
  );
  // They come out after the phone and then float on their own; under reduced motion they stand.
  assert.match(css, /\.label \{\s*animation:\s*hero-label-in [^;]*,\s*hero-label-float /);
});

test("the coral glow stays behind the phone and does not reach out over the page", () => {
  const glow = rule(".mockGlow");
  assert.match(glow, /inset-inline: -60px;/);
  assert.doesNotMatch(css, /inset-inline: -2\d\dpx/);
});
