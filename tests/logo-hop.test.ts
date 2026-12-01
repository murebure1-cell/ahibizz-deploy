import assert from "node:assert/strict";
import test from "node:test";
import { claimWelcomeHop, welcomeHopStorageKey } from "../src/lib/logo-hop";

function memory(initial?: string) {
  const values = new Map<string, string>();
  if (initial !== undefined) values.set(welcomeHopStorageKey, initial);
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

test("the welcome hop plays once per account on a device", () => {
  const storage = memory();
  assert.equal(claimWelcomeHop(storage, "a"), true);
  assert.equal(claimWelcomeHop(storage, "a"), false);
  assert.equal(claimWelcomeHop(storage, "b"), true);
  assert.equal(claimWelcomeHop(storage, "a"), false);
});

test("the welcome hop stays off when it could not be remembered", () => {
  assert.equal(claimWelcomeHop(null, "a"), false);
  assert.equal(claimWelcomeHop(memory(), ""), false);
  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => undefined,
  };
  assert.equal(claimWelcomeHop(blocked, "a"), false);
  const full = {
    getItem: () => null,
    setItem: () => {
      throw new Error("quota");
    },
  };
  assert.equal(claimWelcomeHop(full, "a"), false);
  assert.equal(claimWelcomeHop(memory("{broken"), "a"), false);
  assert.equal(claimWelcomeHop(memory('{"a":1}'), "a"), false);
});

test("only the most recent accounts are remembered", () => {
  const storage = memory();
  for (let index = 0; index < 25; index += 1) claimWelcomeHop(storage, `account-${index}`);
  const kept = JSON.parse(storage.values.get(welcomeHopStorageKey) ?? "[]") as string[];
  assert.equal(kept.length, 20);
  assert.equal(kept[0], "account-5");
  assert.equal(kept.at(-1), "account-24");
});
