import assert from "node:assert/strict";
import test from "node:test";
import {
  categoryIcon,
  homeCategories,
  homeCategoryTileLimit,
  homeCategoryTiles,
  homePlace,
} from "../src/lib/home";

test("selecting a home category keeps the chosen city in the search", () => {
  const [category] = homeCategories([{ id: "servisi", name: "Servisi", parentId: null }], "Tuzla");
  assert.ok(category);
  const href = new URL(category.href, "https://ahibizz.example");
  assert.equal(href.searchParams.get("mjesto"), "Tuzla");
  assert.equal(href.searchParams.get("categoryId"), "servisi");
});

test("home location accepts one bounded place and discards duplicate or control-character input", () => {
  assert.equal(homePlace(" Tuzla "), "Tuzla");
  assert.equal(homePlace("Živinice"), "Živinice");
  assert.equal(homePlace("a".repeat(200)).length, 100);
  for (const value of [undefined, null, [], ["Tuzla", "Sarajevo"], {}, "Tuzla\n", "\u0000Tuzla"])
    assert.equal(homePlace(value), "");
});

test("live home shortcuts retain every parent category and the live search contract", () => {
  const categories = [
    { id: "11111111-1111-4111-8111-111111111111", name: "Zdravlje", parentId: null },
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Masaža",
      parentId: "11111111-1111-4111-8111-111111111111",
    },
    { id: "33333333-3333-4333-8333-333333333333", name: "Dom i uređenje", parentId: null },
  ];
  const links = homeCategories(categories);
  assert.equal(links.length, 2);
  assert.equal(links[0]?.label, "Zdravlje");
  assert.equal(links[1]?.label, "Dom i uređenje");
  assert.equal(links[0]?.icon, "heart");
  assert.equal(links[1]?.icon, "home");
  for (const item of links) {
    const url = new URL(item.href, "https://app.example.invalid");
    assert.equal(url.pathname, "/pretraga");
    assert.deepEqual([...url.searchParams], [["categoryId", item.id]]);
    assert.ok(categories.some((category) => category.id === item.id && category.parentId === null));
  }
  assert.deepEqual(homeCategories([]), []);
  assert.equal(
    homeCategories(
      Array.from({ length: 20 }, (_, index) => ({
        id: String(index),
        name: String(index),
        parentId: null,
      })),
    ).length,
    20,
  );
});

test("home shortcuts distinguish hospitality and services without changing category destinations", () => {
  const links = homeCategories([
    { id: "food", name: "Ugostiteljski objekti", parentId: null },
    { id: "service", name: "Servisi", parentId: null },
    { id: "unknown", name: "Ostalo", parentId: null },
    { id: "stays", name: "Smještaj", parentId: null, accommodation: true },
  ]);
  assert.deepEqual(
    links.map(({ icon }) => icon),
    ["coffee", "wrench", "shop", "bed"],
  );
  assert.deepEqual(
    links.map(({ href }) => href),
    [
      "/pretraga?categoryId=food",
      "/pretraga?categoryId=service",
      "/pretraga?categoryId=unknown",
      "/pretraga?categoryId=stays",
    ],
  );
});

test("the categories of 2026-12-01 get their icons: auto services a car, the renamed one a heart", () => {
  assert.equal(categoryIcon("Auto-moto servisi"), "car");
  assert.equal(categoryIcon("Automehaničar"), "car");
  assert.equal(categoryIcon("Zdravlje i ljepota"), "heart");
  assert.equal(categoryIcon("Mesnice"), "knife");
  assert.equal(categoryIcon("Servisi"), "wrench");
  assert.equal(categoryIcon("Auto-moto servisi"), "car");
  assert.equal(categoryIcon("Ugostiteljski objekti"), "coffee");
});

test("the main categories of 2026-12-02 (migration 0076) get their own icons", () => {
  for (const [name, icon] of [
    ["Servisi", "wrench"],
    ["Zdravstvo", "medical"],
    ["Namirnice", "shop"],
    ["Popravke i lične usluge", "wrench"],
    ["Obrazovanje i djeca", "book"],
    ["Poslovne usluge", "doc"],
    ["IT i marketing", "chart"],
    ["Turizam i putovanja", "globe"],
    ["Transport i logistika", "route"],
    ["Sport i rekreacija", "walk"],
    ["Ljubimci i veterina", "paw"],
    ["Vjenčanja i događaji", "star"],
    ["Islamske potrebe", "moon"],
    ["Poljoprivreda", "sun"],
    ["Građevina i nekretnine", "layers"],
    ["Čišćenje i održavanje", "refresh"],
  ] as const)
    assert.equal(categoryIcon(name), icon, name);
});

test("the wide home tiles keep the fullest main categories with businesses, at most seven", () => {
  const categories = [
    ...Array.from({ length: 9 }, (_, index) => ({
      id: `c${index}`,
      name: `Kategorija ${String.fromCharCode(65 + index)}`,
      parentId: null,
    })),
    { id: "sub", name: "Podkategorija", parentId: "c0" },
    { id: "empty", name: "Prazna", parentId: null },
  ];
  const counts = new Map([
    ["c0", 4],
    ["c1", 9],
    ["c2", 4],
    ["c3", 1],
    ["c4", 2],
    ["c5", 7],
    ["c6", 3],
    ["c7", 5],
    ["c8", 1],
    ["sub", 40],
    ["empty", 0],
  ]);
  const tiles = homeCategoryTiles(categories, counts, "Tuzla");
  assert.equal(homeCategoryTileLimit, 7);
  assert.deepEqual(
    tiles.map(({ id, count }) => [id, count]),
    [
      ["c1", 9],
      ["c5", 7],
      ["c7", 5],
      ["c0", 4],
      ["c2", 4],
      ["c6", 3],
      ["c4", 2],
    ],
  );
  const href = new URL(tiles[0]?.href ?? "", "https://ahibizz.example");
  assert.equal(href.pathname, "/pretraga");
  assert.equal(href.searchParams.get("categoryId"), "c1");
  assert.equal(href.searchParams.get("mjesto"), "Tuzla");
  assert.equal(
    new URL(
      homeCategoryTiles(categories, counts)[0]?.href ?? "",
      "https://a.example",
    ).searchParams.has("mjesto"),
    false,
  );
  assert.deepEqual(homeCategoryTiles(categories, null), []);
  assert.deepEqual(homeCategoryTiles(categories, new Map()), []);
});
