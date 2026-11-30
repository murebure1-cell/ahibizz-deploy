import assert from "node:assert/strict";
import test from "node:test";
import { timeoutSignal } from "../src/lib/timeout-signal";

test("timeoutSignal follows the parent signal", () => {
  const parent = new AbortController();
  const { signal, clear } = timeoutSignal(parent.signal, 10_000);
  assert.equal(signal.aborted, false);
  parent.abort();
  assert.equal(signal.aborted, true);
  clear();
});

test("timeoutSignal starts aborted when the parent already is", () => {
  const parent = new AbortController();
  parent.abort();
  const { signal, clear } = timeoutSignal(parent.signal, 10_000);
  assert.equal(signal.aborted, true);
  clear();
});

test("timeoutSignal aborts with a TimeoutError after the time, leaving the parent alone", async () => {
  const parent = new AbortController();
  const { signal, clear } = timeoutSignal(parent.signal, 5);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(signal.aborted, true);
  assert.equal((signal.reason as DOMException).name, "TimeoutError");
  assert.equal(parent.signal.aborted, false);
  clear();
});

test("timeoutSignal does not abort once cleared", async () => {
  const parent = new AbortController();
  const { signal, clear } = timeoutSignal(parent.signal, 5);
  clear();
  await new Promise((resolve) => setTimeout(resolve, 30));
  parent.abort();
  assert.equal(signal.aborted, false);
});
