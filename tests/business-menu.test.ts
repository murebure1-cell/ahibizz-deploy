import assert from "node:assert/strict";
import test from "node:test";
import { isPdf, menuPrice, parseMenuPrice, readBusinessMenu } from "../src/lib/business-menu";

test("menu input is normalised and anything else is refused", () => {
  assert.deepEqual(
    readBusinessMenu({
      items: [
        { name: "  Begova   čorba ", priceCents: 700 },
        { name: "Sahan", priceCents: null },
      ],
      meat: [{ kind: "Piletina", supplier: "Mesnica Tabaković" }],
    }),
    {
      items: [
        { name: "Begova čorba", priceCents: 700 },
        { name: "Sahan", priceCents: null },
      ],
      meat: [{ kind: "Piletina", supplier: "Mesnica Tabaković" }],
    },
  );
  for (const wrong of [
    null,
    { items: [], meat: {} },
    { items: [{ name: "", priceCents: 1 }], meat: [] },
    { items: [{ name: "x", priceCents: -1 }], meat: [] },
    { items: [{ name: "x", priceCents: 1.5 }], meat: [] },
    { items: [], meat: [{ kind: "Piletina", supplier: "" }] },
    { items: Array.from({ length: 61 }, () => ({ name: "x", priceCents: 1 })), meat: [] },
  ])
    assert.throws(() => readBusinessMenu(wrong));
});

test("prices read and print as KM", () => {
  assert.equal(parseMenuPrice("7"), 700);
  assert.equal(parseMenuPrice("16,50 KM"), 1650);
  assert.equal(parseMenuPrice("16.5"), 1650);
  assert.equal(parseMenuPrice(""), null);
  assert.equal(parseMenuPrice("abc"), undefined);
  assert.equal(menuPrice(700), "7 KM");
  assert.equal(menuPrice(1650), "16,50 KM");
});

test("a dish may carry a group, a description, a picture and its meat; old rows stay as they are", () => {
  const supplier = "8F3C1A52-1B2C-4D3E-8F40-123456789ABC";
  const old = {
    items: [{ name: "Sahan", priceCents: 900 }],
    meat: [{ kind: "Piletina", supplier: "Mesnica" }],
  };
  // A row from before 0121 gains no key.
  assert.deepEqual(readBusinessMenu(old), old);
  assert.deepEqual(
    readBusinessMenu({
      items: [
        {
          name: "Ćevapi, 10 komada",
          priceCents: 1200,
          group: " Roštilj ",
          description: "U somunu,  luk, kajmak",
          photoSlot: 2,
          meat: {
            kind: "Junetina",
            supplier: "Mesnica Kamenica",
            supplierBusinessId: supplier,
            confirmed: true,
          },
        },
        {
          name: "Čaj",
          priceCents: null,
          group: null,
          description: null,
          photoSlot: null,
          meat: null,
        },
      ],
      meat: [
        {
          kind: "Crveno meso",
          supplier: "Mesnica Kamenica",
          supplierBusinessId: null,
          confirmed: true,
        },
      ],
    }),
    {
      items: [
        {
          name: "Ćevapi, 10 komada",
          priceCents: 1200,
          group: "Roštilj",
          description: "U somunu, luk, kajmak",
          photoSlot: 2,
          // `confirmed` is the server's to say: it is never taken from the owner.
          meat: {
            kind: "Junetina",
            supplier: "Mesnica Kamenica",
            supplierBusinessId: supplier.toLowerCase(),
          },
        },
        { name: "Čaj", priceCents: null },
      ],
      meat: [{ kind: "Crveno meso", supplier: "Mesnica Kamenica" }],
    },
  );
  const item = { name: "x", priceCents: 1 };
  for (const wrong of [
    { group: "" },
    { group: "g".repeat(41) },
    { description: "d".repeat(121) },
    { photoSlot: 0 },
    { photoSlot: 9 },
    { photoSlot: 1.5 },
    { meat: { kind: "Junetina" } },
    { meat: { kind: "Junetina", supplier: "Mesnica", supplierBusinessId: "mesnica" } },
  ])
    assert.throws(
      () => readBusinessMenu({ items: [{ ...item, ...wrong }], meat: [] }),
      JSON.stringify(wrong),
    );
  assert.throws(() =>
    readBusinessMenu({ items: [], meat: [{ kind: "a", supplier: "b", supplierBusinessId: 7 }] }),
  );
});

test("only a file that starts with %PDF- is taken as a PDF", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  assert.equal(isPdf(bytes("%PDF-1.7\n...")), true);
  assert.equal(isPdf(bytes("%PDF")), false);
  assert.equal(isPdf(bytes(" %PDF-1.7")), false);
  assert.equal(isPdf(bytes("<html>%PDF-</html>")), false);
  assert.equal(isPdf(new Uint8Array()), false);
});
