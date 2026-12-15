import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  countUpMs,
  countUpValue,
  cubicBezier,
  easeOut,
  prefersReducedMotion,
  staggerCap,
  staggerDelay,
  staggerIndex,
  staggerStyle,
} from "../src/lib/motion";

test("stagger index and delay step 50 ms and stop at the cap", () => {
  assert.equal(staggerIndex(0), 0);
  assert.equal(staggerIndex(3), 3);
  assert.equal(staggerIndex(staggerCap + 20), staggerCap);
  for (const invalid of [-1, Number.NaN, Number.NEGATIVE_INFINITY])
    assert.equal(staggerIndex(invalid), 0);
  assert.equal(staggerIndex(2.7), 2);
  assert.equal(staggerDelay(0), 0);
  assert.equal(staggerDelay(4), 200);
  assert.equal(staggerDelay(40), 400);
  assert.equal(staggerDelay(3, 90, 2), 180);
  assert.deepEqual(staggerStyle(5), { "--i": 5 });
  // A newly appended page starts its own stagger from zero.
  assert.deepEqual(staggerStyle(20, 20), { "--i": 0 });
  assert.deepEqual(staggerStyle(23, 20), { "--i": 3 });
});

test("cubic-bezier timing matches its end points and known shapes", () => {
  const linear = cubicBezier(0, 0, 1, 1);
  for (const x of [0, 0.1, 0.25, 0.5, 0.9, 1]) assert.ok(Math.abs(linear(x) - x) < 1e-4);
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.equal(easeOut(-3), 0);
  assert.equal(easeOut(7), 1);
  // --ease-out is front-loaded: well past half way at a quarter of the time, and never backwards.
  assert.ok(easeOut(0.25) > 0.6);
  let last = 0;
  for (let step = 1; step <= 100; step++) {
    const value = easeOut(step / 100);
    assert.ok(value >= last - 1e-9, `monotonic at ${step}`);
    last = value;
  }
  // The CSS ease curve at 0.5 is about 0.8024.
  assert.ok(Math.abs(cubicBezier(0.25, 0.1, 0.25, 1)(0.5) - 0.8024) < 1e-3);
});

test("count-up starts at the origin, stays whole and lands exactly on the target", () => {
  assert.equal(countUpValue(120, 0), 0);
  assert.equal(countUpValue(120, countUpMs), 120);
  assert.equal(countUpValue(120, countUpMs * 3), 120);
  let last = -1;
  for (let elapsed = 0; elapsed <= countUpMs; elapsed += 16) {
    const value = countUpValue(120, elapsed);
    assert.ok(Number.isInteger(value));
    assert.ok(value >= last && value <= 120);
    last = value;
  }
  // Counting down from a previous value, and fractional targets.
  assert.equal(countUpValue(10, 0, countUpMs, 50), 50);
  assert.ok(countUpValue(10, countUpMs / 2, countUpMs, 50) >= 10);
  assert.equal(countUpValue(4.5, countUpMs), 4.5);
  assert.ok(countUpValue(4.5, countUpMs / 2) < 4.5);
  // No duration or a non-number shows the target at once.
  assert.equal(countUpValue(9, 0, 0), 9);
  assert.ok(Number.isNaN(countUpValue(Number.NaN, 10)));
});

test("reduced motion is false on the server", () => {
  assert.equal(prefersReducedMotion(), false);
});

test("motion.css keeps the shared tokens and only hides content inside no-preference", () => {
  const css = readFileSync(new URL("../src/app/motion.css", import.meta.url), "utf8");
  for (const token of [
    "--ease-out: cubic-bezier(0.23, 1, 0.32, 1)",
    "--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)",
    "--motion-press: 160ms",
    "--motion-toast: 400ms",
    "--motion-rise: 300ms",
    "--motion-ring: 250ms",
    "--motion-check: 300ms",
    "--motion-crossfade: 200ms",
    "--stagger: 50ms",
    "--motion-dot-pop: 380ms",
  ])
    assert.ok(css.includes(token), token);
  const decorative = css.indexOf("@media (prefers-reduced-motion: no-preference)");
  assert.ok(decorative > 0);
  // Owner, 2026-12-15: lists no longer rise row by row and digits no longer roll.
  assert.ok(!css.includes("[data-stagger] > *"), "lists appear at once");
  assert.ok(!css.includes('[data-roll="run"]'), "digits do not roll");
  for (const rule of [
    "[data-toast=",
    "[data-success-ring]",
    "[data-banner=",
    "[data-dot-pop]",
  ])
    assert.ok(css.indexOf(rule) > decorative, `${rule} animates only when motion is welcome`);
});
