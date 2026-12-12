import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

/** The landing page's own stylesheets, as rebuilt for the fifth version (owner, 2026-12-11). */
const modules = [
  "landing.module.css",
  "landing-hero.module.css",
  "landing-features.module.css",
  "landing-why.module.css",
  "landing-steps.module.css",
  "landing-categories.module.css",
  "landing-sisters.module.css",
  "landing-members.module.css",
  "landing-dot.module.css",
  "landing-install.module.css",
  "web-accordion.module.css",
  "web-language.module.css",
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
  // The web header (with its search) and the presses stand still under reduced motion.
  const shell = read("components/landing/landing.module.css");
  assert.match(
    shell,
    /@media \(prefers-reduced-motion: reduce\) \{\s*\.header,\s*\.header \*,\s*\.bar,\s*\.press \{\s*transition: none !important;/,
  );
  // The logo pattern is no longer drawn anywhere; it and its drift token have gone.
  assert.ok(!existsSync(new URL("../src/components/brand/LogoPattern.tsx", import.meta.url)));
  assert.doesNotMatch(read("app/motion.css"), /--pattern-drift-time/);
});

test("few places of the landing page move, and its loops wait while off the screen", () => {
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
  // The one loop, the heading's ping, carries data-loop, which LandingLoops sets to "run" on
  // the screen and "wait" off it; waiting pauses it. AhiDot's sample stands still.
  assert.match(read("components/landing/LandingHero.tsx"), /data-loop=""/);
  assert.doesNotMatch(read("components/landing/LandingDot.tsx"), /data-loop/);
  const page = read("components/landing/LandingPage.tsx");
  assert.match(page, /<LandingLoops \/>/);
  const loops = read("components/landing/LandingLoops.tsx");
  assert.match(loops, /"run" : "wait"/);
  assert.match(loops, /prefers-reduced-motion: reduce/);
  assert.match(
    read("components/landing/landing.module.css"),
    /\[data-loop="wait"\][\s\S]*animation-play-state: paused/,
  );
  // The fifth version draws neither the phone with its sign-up, nor the Ahi clip, nor the globe,
  // nor the playing steps (prototype "Web i ulaz"); since 2026-12-11 they have left the code.
  for (const gone of ["SignUpDemo", "LandingClip", "WhyGlobe", "StepsPlayer"]) {
    assert.doesNotMatch(page, new RegExp(`<${gone}\\b`), gone);
    assert.ok(!existsSync(new URL(`../src/components/landing/${gone}.tsx`, import.meta.url)), gone);
  }
  // Nor do the loops' tokens stay behind: the clip, the sign-up, the phone and the globe.
  assert.doesNotMatch(
    read("app/motion.css"),
    /--motion-(clip|signup|step|phone-float|hero-mock|why-rock|why-light)\b|--why-globe-rest/,
  );
  for (const part of ["LandingHero", "LandingWhy", "LandingSteps", "LandingDot", "LandingSisters"])
    assert.doesNotMatch(
      read(`components/landing/${part}.tsx`).replace(/\/\*[\s\S]*?\*\//g, ""),
      /SignUpDemo|LandingClip|WhyGlobe|StepsPlayer/,
      part,
    );
  assert.match(read("app/motion.css"), /--motion-ping: \d/);
});
