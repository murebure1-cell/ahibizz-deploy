import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

/** The landing page's own stylesheets written for the drawing approved on 2026-12-02. */
const modules = [
  "landing.module.css",
  "landing-hero.module.css",
  "landing-clip.module.css",
  "landing-features.module.css",
  "landing-why.module.css",
  "landing-steps.module.css",
  "landing-categories.module.css",
  "landing-sisters.module.css",
  "landing-members.module.css",
  "landing-bot.module.css",
  "ahi-robot.module.css",
];

test("the landing page's motion keeps to the tokens", () => {
  for (const name of modules) {
    assert.ok(existsSync(new URL(`../src/components/landing/${name}`, import.meta.url)), name);
    const css = read(`components/landing/${name}`).replace(/\/\*[\s\S]*?\*\//g, "");
    // A duration is a token: no literal milliseconds or seconds (zero apart), no curve of its own.
    assert.doesNotMatch(css, /(?<![\w.-])(?!0m?s\b)\d+(\.\d+)?m?s\b/, name);
    assert.doesNotMatch(css, /cubic-bezier\(/, name);
    // Whatever moves also says what happens when less motion is asked for.
    if (/animation(-name)?:/.test(css)) assert.match(css, /prefers-reduced-motion/, name);
  }
  const shell = read("components/landing/landing.module.css");
  assert.match(shell, /var\(--landing-header-delay\)/);
  // The logo pattern (landing, /uskoro, sign-in) lives in the shared brand stylesheet.
  assert.match(read("components/brand/logo-pattern.module.css"), /var\(--pattern-drift-time\)/);
});

test("only five places of the landing page move, and its loops wait while off the screen", () => {
  // The section rise, the rolling prices, the money motif and the turning ring are gone.
  assert.ok(!existsSync(new URL("../src/components/landing/LandingReveal.tsx", import.meta.url)));
  assert.ok(
    !existsSync(new URL("../src/components/landing/landing-page.module.css", import.meta.url)),
  );
  assert.ok(!existsSync(new URL("../src/components/landing/PackagePrice.tsx", import.meta.url)));
  assert.doesNotMatch(read("components/landing/LandingMemberships.tsx"), /RollingDigits|data-roll/);
  const hero = read("components/landing/landing-hero.module.css");
  assert.doesNotMatch(hero, /motion-money|spark|takings|coin/);
  // The header stands still on the landing page itself.
  assert.match(read("components/landing/LandingPage.tsx"), /arrive=\{false\}/);
  // The loops: the sign-up in the heading's phone and the Ahi clip carry data-loop, which
  // LandingLoops sets to "run" on the screen and "wait" off it; waiting pauses them.
  assert.match(read("components/landing/SignUpDemo.tsx"), /data-loop=""/);
  assert.match(read("components/landing/LandingClip.tsx"), /data-loop=""/);
  const loops = read("components/landing/LandingLoops.tsx");
  assert.match(loops, /"run" : "wait"/);
  assert.match(loops, /prefers-reduced-motion: reduce/);
  assert.match(
    read("components/landing/landing.module.css"),
    /\[data-loop="wait"\][\s\S]*animation-play-state: paused/,
  );
  // The clip runs on its own token.
  assert.match(read("components/landing/landing-clip.module.css"), /var\(--motion-clip\)/);
  assert.match(read("app/motion.css"), /--motion-clip: 16000ms/);
  // The fifth, the globe in "Zašto AhiBizz" (owner, 2026-12-03), paints its frames only while it
  // is on the screen and stands still when less motion is asked for (tests/why-globe.test.ts).
  const globe = read("components/landing/WhyGlobe.tsx");
  assert.match(globe, /new IntersectionObserver\(/);
  assert.match(globe, /prefers-reduced-motion: reduce/);
  assert.match(read("app/motion.css"), /--motion-why-rock: \d/);
});
