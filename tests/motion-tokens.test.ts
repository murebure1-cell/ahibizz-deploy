import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseDurationMs, tokenMs } from "../src/lib/motion-tokens";

test("durations parse in milliseconds and seconds", () => {
  assert.equal(parseDurationMs("140ms"), 140);
  assert.equal(parseDurationMs(" 150ms "), 150);
  assert.equal(parseDurationMs("1.4s"), 1400);
  assert.equal(parseDurationMs(".2s"), 200);
  assert.equal(parseDurationMs("0ms"), 0);
  for (const invalid of ["", "fast", "140", "-10ms", "var(--motion-toast)", null, undefined])
    assert.equal(parseDurationMs(invalid), null);
});

test("a token read without a window falls back", () => {
  assert.equal(tokenMs("--motion-fast", 140), 140);
});

test("the fallbacks used by package A match the tokens in motion.css", () => {
  const css = readFileSync("src/app/motion.css", "utf8");
  const token = (name: string) =>
    parseDurationMs(new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1] ?? null);
  assert.equal(token("--motion-fast"), 140);
  assert.equal(token("--motion-swap"), 150);
  assert.equal(token("--motion-base"), 240);
});
