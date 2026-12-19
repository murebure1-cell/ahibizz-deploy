import assert from "node:assert/strict";
import test from "node:test";
import { offerItemLimits } from "../src/lib/offer-items";
import { offerItemInput } from "../src/server/offer-items";

const product = {
  expectedVersion: 0,
  kind: "product",
  name: "Stolica od hrastovine",
  description: "Ručno rađena stolica, lakirana, za kuhinju.",
  photoSlots: [2, 1],
  priceMinor: 12000,
  priceUnit: "piece",
  enabled: true,
};
const seat = "8f3c1a52-1b2c-4d3e-8f40-123456789abc";

test("a product needs a description of at least 20 characters and has no targets", () => {
  assert.deepEqual(offerItemInput(product).photoSlots, [2, 1]);
  assert.deepEqual(offerItemInput(product).appliesTo, []);
  for (const wrong of [
    { description: "Prekratko" },
    { photoSlots: [1, 1] },
    { photoSlots: [9] },
    { photoSlots: [1, 2, 3, 4, 5, 6, 7, 8, 1] },
    { priceUnit: "week" },
    { kind: "service" },
    { appliesTo: [seat] },
    { surprise: true },
    { expectedVersion: 1 },
  ])
    assert.throws(() => offerItemInput({ ...product, ...wrong }), { code: "INVALID_OFFER_ITEM" });
});

test("an add-on names the vehicles, rooms or services it goes with", () => {
  const addon = offerItemInput({ ...product, kind: "addon", priceUnit: "day", appliesTo: [seat] });
  assert.deepEqual([addon.kind, addon.appliesTo], ["addon", [seat]]);
  assert.throws(() => offerItemInput({ ...product, kind: "addon", appliesTo: [seat, seat] }));
  assert.throws(() => offerItemInput({ ...product, kind: "addon", appliesTo: ["vozilo"] }));
});

test("products and add-ons together: Basic 3, Startup 10, Business 20 per business", () => {
  assert.deepEqual(offerItemLimits, { basic: 3, startup: 10, business: 20 });
});

test("a product may say how much the price is for; an add-on may not", () => {
  assert.equal(offerItemInput({ ...product, quantity: " 50   ml " }).quantity, "50 ml");
  assert.equal(offerItemInput({ ...product, quantity: null }).quantity, null);
  // Not sent: the stored value is kept, so the key is absent.
  assert.equal(Object.hasOwn(offerItemInput(product), "quantity"), false);
  for (const quantity of ["", "   ", "k".repeat(41), 50])
    assert.throws(() => offerItemInput({ ...product, quantity }), { code: "INVALID_OFFER_ITEM" });
  const addon = { ...product, kind: "addon", priceUnit: "day", appliesTo: [seat] };
  assert.throws(() => offerItemInput({ ...addon, quantity: "2 kom" }), {
    code: "INVALID_OFFER_ITEM",
  });
  assert.equal(offerItemInput({ ...addon, quantity: null }).quantity, null);
});
