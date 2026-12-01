import assert from "node:assert/strict";
import test from "node:test";
import {
  navigationPending,
  setNavigationPending,
  subscribeNavigationPending,
} from "../src/lib/navigation-pending";

test("the header logo hears when a navigation starts and ends, and only on a change", () => {
  const heard: boolean[] = [];
  const stop = subscribeNavigationPending(() => heard.push(navigationPending()));
  assert.equal(navigationPending(), false);
  setNavigationPending(true);
  setNavigationPending(true);
  setNavigationPending(false);
  stop();
  setNavigationPending(true);
  assert.deepEqual(heard, [true, false]);
  setNavigationPending(false);
});
