import assert from "node:assert/strict";
import test from "node:test";
import { previousIs } from "../src/lib/back-navigation";
import { unavailableCause } from "../src/server/unavailable-log";

test("a 503's logged cause names the kind and database code, never a value", () => {
  assert.equal(
    unavailableCause(new Error("timeout exceeded when trying to connect")),
    "Error timeout exceeded when trying to connect",
  );
  const lock = Object.assign(new Error('canceling statement due to lock timeout on "x@y.ba"'), {
    code: "55P03",
  });
  assert.equal(unavailableCause(lock), "Error 55P03");
  assert.equal(unavailableCause(new TypeError("secret user@example.com")), "TypeError");
  assert.equal(
    unavailableCause(Object.assign(new Error("x"), { code: "bad code; drop" })),
    "Error",
  );
  assert.equal(unavailableCause("text"), "string");
});

test("a back link steps back only to the page shown just before", () => {
  assert.equal(previousIs("/nalog", "/nalog"), true);
  assert.equal(previousIs("/nalog", "/nalog?odjeljak=postavke"), false);
  assert.equal(previousIs("/nalog?odjeljak=postavke", "/nalog"), false);
  assert.equal(previousIs("/pretraga?q=a", "/pretraga?q=a"), true);
  assert.equal(previousIs("/nalog", "/meni"), false);
  assert.equal(previousIs("/nalog", null), false);
});
