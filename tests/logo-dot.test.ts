import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { logoLetters, logoSymbolHole } from "../src/components/brand/logo-paths";
import {
  carriedDotPhase,
  type DotContext,
  type DotEvent,
  type DotPhase,
  dotAwake,
  dotCarryMs,
  dotHurryFallback,
  dotPhaseFallbackMs,
  dotPhaseToken,
  dotShouldHurry,
  nextDotPhase,
  parseDotHurry,
} from "../src/lib/logo-dot";
import { parseDurationMs } from "../src/lib/motion-tokens";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const motion = { pending: false, reduced: false } satisfies DotContext;
const still = { pending: false, reduced: true } satisfies DotContext;

function walk(start: DotPhase, steps: [DotEvent, DotContext][]) {
  const seen: DotPhase[] = [];
  let phase = start;
  for (const [event, context] of steps) {
    phase = nextDotPhase(phase, event, context);
    seen.push(phase);
  }
  return seen;
}

test("Dot wakes on the first entry, hops, and goes back to the plain full stop", () => {
  assert.deepEqual(
    walk("rest", [
      ["welcome", motion],
      ["end", motion],
      ["end", motion],
    ]),
    ["enter", "leave", "rest"],
  );
  // Only from rest: a welcome in the middle of a moment changes nothing.
  assert.equal(nextDotPhase("wait", "welcome", { ...motion, pending: true }), "wait");
});

test("while a page loads Dot keeps hopping, and lands happily once it is there", () => {
  const loading = { ...motion, pending: true };
  assert.deepEqual(
    walk("rest", [
      ["pending", loading],
      ["end", loading],
      ["loop", loading],
      ["loop", loading],
      ["pending", motion],
      ["loop", motion],
      ["end", motion],
      ["end", motion],
    ]),
    ["enter", "wait", "wait", "wait", "wait", "land", "leave", "rest"],
  );
  // A quick page: the entry plays out whole, then Dot goes straight back.
  assert.deepEqual(
    walk("rest", [
      ["pending", loading],
      ["pending", motion],
      ["end", motion],
    ]),
    ["enter", "enter", "leave"],
  );
  // A new page while it is leaving: it wakes again once on the ground.
  assert.equal(nextDotPhase("leave", "end", loading), "enter");
  assert.equal(nextDotPhase("land", "end", loading), "wait");
});

test("under reduced motion Dot never hops: eyes only while a page loads", () => {
  assert.equal(nextDotPhase("rest", "welcome", still), "rest");
  const loading = { ...still, pending: true };
  assert.deepEqual(
    walk("rest", [
      ["pending", loading],
      ["loop", loading],
      ["pending", still],
      ["end", still],
    ]),
    ["wait", "wait", "leave", "rest"],
  );
  for (const phase of ["rest", "wait", "leave"] as DotPhase[])
    for (const event of ["welcome", "pending", "end", "loop"] as DotEvent[])
      for (const pending of [true, false])
        assert.ok(
          !["enter", "land"].includes(nextDotPhase(phase, event, { pending, reduced: true })),
          `${phase} ${event} ${pending}`,
        );
});

test("the eyes exist only while Dot is awake; at rest the logo is drawn as it always was", () => {
  assert.equal(dotAwake("rest"), false);
  for (const phase of ["enter", "wait", "land", "leave"] as DotPhase[])
    assert.equal(dotAwake(phase), true);
  const dot = read("components/brand/LogoDot.tsx");
  assert.match(
    dot,
    /\{dotAwake\(phase\) && \([^<]*<g className=\{styles\.face\} aria-hidden="true"/,
  );
  // The full stop itself is the logo's own path, unchanged.
  assert.match(dot, /<path transform=\{letter\.transform\} d=\{letter\.d\} fill=\{fill\} \/>/);
  const logo = read("components/brand/AhiLogo.tsx");
  assert.match(logo, /live && index === 7 \?/);
  assert.doesNotMatch(logo, /dotHop/);
  // The headers in the top-left corner: the app (and administration) and the landing pages.
  assert.match(
    read("components/SiteHeader.tsx"),
    /<AhiLogo decorative loading=\{navigating\} live \/>/,
  );
  assert.match(read("components/landing/LandingHeader.tsx"), /<AhiLogo decorative live \/>/);
  // The navigation bar keeps its own status semantics.
  assert.match(
    read("components/NavigationProgress.tsx"),
    /data-pending=\{pending\} aria-hidden="true"/,
  );
});

test("Dot's timing is in the tokens, and the code's fallbacks match them", () => {
  const tokens = read("app/motion.css");
  for (const [phase, name] of Object.entries(dotPhaseToken)) {
    const value = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1] ?? null;
    assert.equal(parseDurationMs(value), dotPhaseFallbackMs[phase as keyof typeof dotPhaseToken]);
  }
  assert.match(tokens, /--ease-rise: cubic-bezier\(0\.33, 0\.67, 0\.67, 1\);/);
  assert.match(tokens, /--ease-fall: cubic-bezier\(0\.33, 0, 0\.67, 0\.33\);/);
  assert.equal(parseDotHurry(/--logo-dot-hurry:\s*([^;]+);/.exec(tokens)?.[1]), dotHurryFallback);
  const themes = read("app/globals.css");
  assert.equal(themes.match(/--logo-dot-eye:/g)?.length, 2);

  const css = read("components/brand/logo-dot.module.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /(?<![\w.-])(?!0m?s\b)\d+(\.\d+)?m?s\b/);
  assert.doesNotMatch(css, /cubic-bezier\(|#[0-9a-f]{3,8}\b/i);
});

test("reduced motion: every hop, grow and squash sits inside no-preference", () => {
  const css = read("components/brand/logo-dot.module.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const start = css.indexOf("@media (prefers-reduced-motion: no-preference)");
  const reduce = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(start > 0 && reduce > 0);
  const keyframes = css.indexOf("@keyframes");
  const outside = css.slice(0, start) + css.slice(keyframes);
  for (const name of ["-x ", "-y ", "-form ", "-grow ", "grow-out", "happy", "trip-blink"])
    assert.doesNotMatch(
      outside.replace(/@keyframes[^{]+\{/g, ""),
      new RegExp(`animation:\\s*logo-dot-[\\w-]*${name}`),
      name,
    );
  // Without motion Dot keeps its size: the grow sits only inside no-preference.
  assert.doesNotMatch(css.slice(0, start), /scale:\s*var\(--logo-dot-grow\)/);
  assert.match(css.slice(start, keyframes), /scale:\s*var\(--logo-dot-grow\)/);
  // Without motion the eyes still open, blink and close while a page loads.
  assert.match(css.slice(0, start), /\[data-phase="wait"\] \.eyes \{\s*animation: logo-dot-blink/);
  assert.match(css.slice(reduce, start), /logo-dot-eyes-in/);
});

/** A keyframes block as [percent, declarations] pairs, a step listed once per percent. */
function keyframes(css: string, name: string) {
  const body = new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`).exec(css)?.[1];
  assert.ok(body, name);
  const steps: [number, string][] = [];
  for (const [, selector = "", rules = ""] of body.matchAll(/([\d.%,\s]+)\{([^}]*)\}/g))
    for (const at of selector.split(",")) steps.push([Number.parseFloat(at), rules]);
  return steps.sort((a, b) => a[0] - b[0]);
}

/** One hop: take-off, apex and contact, as [percent, height in logo units]. */
type Hop = { takeOff: [number, number]; apex: [number, number]; contact: [number, number] };

function hops(css: string, name: string): Hop[] {
  const lift = keyframes(css, name);
  const height = (rules: string) => Number(/translate: 0 (-?[\d.]+)/.exec(rules)?.[1] ?? 0);
  const found: Hop[] = [];
  lift.forEach(([at, rules], index) => {
    // A shared step ("0%, 16%") lists the ground twice; the hop leaves from the later one.
    const rises = (step?: [number, string]) => /var\(--ease-rise\)/.test(step?.[1] ?? "");
    if (!rises([at, rules]) || rises(lift[index + 1])) return;
    const apex = lift[index + 1];
    const contact = lift[index + 2];
    assert.ok(apex && contact, `${name} ${at}%`);
    // One rise on --ease-rise to the apex, one fall on --ease-fall from it, nothing in between.
    assert.match(apex[1], /var\(--ease-fall\)/, `${name} ${apex[0]}%`);
    assert.doesNotMatch(contact[1], /var\(--ease-(rise|fall)\)/, `${name} ${contact[0]}%`);
    found.push({
      takeOff: [at, height(rules)],
      apex: [apex[0], height(apex[1])],
      contact: [contact[0], height(contact[1])],
    });
  });
  return found;
}

function forms(css: string, name: string) {
  return keyframes(css, name).map(([at, rules]) => {
    const [x = 1, y = 1] = (/scale: ([\d.]+) ([\d.]+)/.exec(rules) ?? []).slice(1).map(Number);
    return { at, x, y };
  });
}

test("the hops obey gravity and the squash only touches the ground", () => {
  const css = read("components/brand/logo-dot.module.css");
  const tokens = read("app/motion.css");
  for (const [moment, token] of [
    ["trip", "--motion-dot-enter"],
    ["wait", "--motion-dot-wait"],
    ["land", "--motion-dot-land"],
  ] as const) {
    const ms = parseDurationMs(new RegExp(`${token}:\\s*([^;]+);`).exec(tokens)?.[1]) ?? 0;
    const all = hops(css, `logo-dot-${moment}-y`);
    assert.ok(all.length > 0, moment);
    const gravity: number[] = [];
    for (const { takeOff, apex, contact } of all) {
      const rise = takeOff[1] - apex[1];
      const fall = contact[1] - apex[1];
      assert.ok(rise > 0 && fall > 0, `${moment} ${apex[0]}%: the apex is above both ends`);
      // A thrown body: the time up and the time down go with the square root of their heights,
      // and every hop of a moment falls under the same gravity (2h / t²).
      const up = ((apex[0] - takeOff[0]) / 100) * ms;
      const down = ((contact[0] - apex[0]) / 100) * ms;
      assert.ok(Math.abs(up / down - Math.sqrt(rise / fall)) < 0.06, `${moment} ${apex[0]}%`);
      gravity.push((2 * rise) / up ** 2, (2 * fall) / down ** 2);
    }
    for (const g of gravity) assert.ok(Math.abs(g / (gravity[0] ?? g) - 1) < 0.08, moment);

    const form = forms(css, `logo-dot-${moment}-form`);
    const inAir = (at: number) =>
      all.some(({ takeOff, contact }) => at > takeOff[0] && at < contact[0]);
    for (const { at, x, y } of form) {
      // The volume holds: width times height stays near one.
      assert.ok(Math.abs(x * y - 1) <= 0.02, `${moment} ${at}%: ${x} × ${y}`);
      // Squashed (wider than tall) only on the ground.
      if (x > 1.02) assert.ok(!inAir(at), `${moment} squash in the air at ${at}%`);
    }
    for (const { takeOff, apex, contact } of all) {
      // Stretched leaving and arriving, round through the apex.
      const at = (percent: number) => form.find((step) => Math.abs(step.at - percent) < 0.01);
      for (const edge of [takeOff[0], contact[0]]) {
        const step = at(edge);
        assert.ok(step && step.y > step.x, `${moment} stretched at ${edge}%`);
      }
      const before = form.filter((step) => step.at < apex[0]).at(-1);
      const after = form.find((step) => step.at > apex[0]);
      for (const step of [before, after])
        assert.deepEqual([step?.x, step?.y], [1, 1], `${moment} round at ${apex[0]}%`);
    }
  }
});

test("the trip leaves the symbol's hole, lands on each letter in turn and ends in its place", () => {
  const css = read("components/brand/logo-dot.module.css");
  const across = keyframes(css, "logo-dot-trip-x").map(([at, rules]) => ({
    at,
    x: Number(/translate: (-?[\d.]+)(px)? 0/.exec(rules)?.[1] ?? Number.NaN),
  }));
  const all = hops(css, "logo-dot-trip-y");
  // A hop over each letter: out of the hole onto the a, then h, i, b, i, z, z and the full stop.
  assert.equal(all.length, 8);
  const position = (percent: number) => across.find((step) => Math.abs(step.at - percent) < 0.01);
  const fullStop = logoLetters[7];
  const tx = (path: { transform: string }) => Number(path.transform.split(",")[4]);
  const scale = Number(fullStop?.transform.slice(7).split(",")[0]);
  const centre = tx(fullStop ?? { transform: "" }) + 0.109 * scale;
  // It starts in the middle of the hole, half its width (-0.67 to 27.86) from its origin.
  const hole = logoSymbolHole.transform
    .split(",")
    .map((part) => Number.parseFloat(part.replace(/[^\d.-]/g, "")));
  const holeX = (hole[4] ?? 0) + 13.6;
  assert.ok(Math.abs(centre + (position(0)?.x ?? 0) - holeX) < 1.5, "starts in the hole");
  all.forEach(({ takeOff, contact }, index) => {
    // It moves across only in the air, and lands over the next letter (or in its own place).
    const from = position(takeOff[0]);
    const to = position(contact[0]);
    assert.ok(from && to, `hop ${index}`);
    if (index === all.length - 1) return;
    const landing = centre + to.x;
    const letter = logoLetters[index];
    const next = logoLetters[index + 1];
    assert.ok(
      letter && next && landing > tx(letter) && landing < tx(next),
      `hop ${index} lands on its letter`,
    );
  });
  assert.equal(all.at(-1)?.contact[1], 0);
  assert.equal(across.at(-1)?.x, 0);
  // The last landing squashes more than the others.
  const squash = forms(css, "logo-dot-trip-form").filter(({ x }) => x > 1.02);
  assert.ok((squash.at(-1)?.x ?? 0) > Math.max(...squash.slice(0, -1).map(({ x }) => x)));
});

test("a page that arrives mid-trip makes the rest of the trip faster, never skipped", () => {
  assert.equal(dotShouldHurry("enter", true, false), true);
  // The first entry plays at its own pace; a page still loading lets it finish as drawn.
  assert.equal(dotShouldHurry("enter", false, false), false);
  assert.equal(dotShouldHurry("enter", true, true), false);
  for (const phase of ["rest", "wait", "land", "leave"] as DotPhase[])
    assert.equal(dotShouldHurry(phase, true, false), false);
  assert.equal(parseDotHurry("2"), 2);
  assert.equal(parseDotHurry(""), dotHurryFallback);
  assert.equal(parseDotHurry("0.5"), dotHurryFallback);
  assert.match(read("components/brand/LogoDot.tsx"), /animation\.updatePlaybackRate\(rate\)/);
  // A trip whose page is there plays on to its end, then leaves; one still loading waits.
  assert.equal(nextDotPhase("enter", "pending", motion), "enter");
  assert.equal(nextDotPhase("enter", "end", motion), "leave");
  assert.equal(nextDotPhase("enter", "end", { ...motion, pending: true }), "wait");
});

test("a header that mounts again mid-wait carries Dot on instead of entering twice", () => {
  // The landing pages draw their own header, so the arriving page mounts a new logo.
  assert.equal(carriedDotPhase(null, 0), "rest");
  assert.equal(carriedDotPhase({ phase: "wait", at: 100 }, 400), "wait");
  // The new header renders while the old one is still there.
  assert.equal(carriedDotPhase({ phase: "wait", at: Number.POSITIVE_INFINITY }, 400), "wait");
  assert.equal(carriedDotPhase({ phase: "rest", at: Number.POSITIVE_INFINITY }, 400), "rest");
  assert.equal(carriedDotPhase({ phase: "enter", at: 100 }, 400), "wait");
  assert.equal(carriedDotPhase({ phase: "land", at: 100 }, 400), "leave");
  assert.equal(carriedDotPhase({ phase: "leave", at: 100 }, 400), "leave");
  assert.equal(carriedDotPhase({ phase: "rest", at: 100 }, 400), "rest");
  // A header gone for a while is not carried.
  assert.equal(carriedDotPhase({ phase: "wait", at: 100 }, 101 + dotCarryMs), "rest");
  // Then it lands once the page is there, and never hops under reduced motion.
  assert.equal(nextDotPhase("wait", "loop", motion), "land");
  assert.equal(nextDotPhase("wait", "loop", still), "leave");
  // The first render stays at rest, as on the server.
  assert.match(
    read("components/brand/LogoDot.tsx"),
    /typeof window === "undefined" \? "rest" : carriedDotPhase\(carried, performance\.now\(\)\)/,
  );
});
