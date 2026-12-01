import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import {
  logoColdOpenBootstrap,
  logoColdOpenDuration,
  logoColdOpenSessionKey,
} from "../src/lib/logo-cold-open";
import { logoIntroStorageKey } from "../src/lib/logo-intro";

function run({
  introSeen,
  tabSeen = null,
  lessMotion = false,
  storage = true,
}: {
  introSeen: string | null;
  tabSeen?: string | null;
  lessMotion?: boolean;
  storage?: boolean;
}) {
  const dataset: Record<string, string> = {};
  const timers: { run: () => void; ms: number }[] = [];
  runInNewContext(logoColdOpenBootstrap, {
    document: { documentElement: { dataset } },
    setTimeout: (run: () => void, ms: number) => {
      timers.push({ run, ms });
      return timers.length;
    },
    matchMedia: () => ({ matches: lessMotion }),
    localStorage: {
      getItem(key: string) {
        if (!storage) throw new Error("blocked");
        assert.equal(key, logoIntroStorageKey);
        return introSeen;
      },
    },
    sessionStorage: {
      getItem(key: string) {
        if (!storage) throw new Error("blocked");
        assert.equal(key, logoColdOpenSessionKey);
        return tabSeen;
      },
    },
  });
  return { dataset, timers };
}

test("the short logo plays on a cold open of a device that has already seen the intro", () => {
  assert.deepEqual(run({ introSeen: "1" }).dataset, { cold: "play" });
  // The first visit belongs to the long intro; the two never meet.
  assert.deepEqual(run({ introSeen: null }).dataset, {});
});

test("the short logo plays once a tab, not again on a reload or a later home page", () => {
  assert.deepEqual(run({ introSeen: "1", tabSeen: "1" }).dataset, {});
});

test("the short logo stays off for less motion and when storage is blocked", () => {
  assert.deepEqual(run({ introSeen: "1", lessMotion: true }).dataset, {});
  assert.doesNotThrow(() => run({ introSeen: "1", storage: false }));
  assert.deepEqual(run({ introSeen: "1", storage: false }).dataset, {});
});

test("the bootstrap clears its own mark, so the home page never waits under it", () => {
  const { dataset, timers } = run({ introSeen: "1" });
  assert.equal(timers.length, 1);
  assert.ok((timers[0]?.ms ?? 0) > logoColdOpenDuration);
  timers[0]?.run();
  assert.deepEqual(dataset, {});
});
