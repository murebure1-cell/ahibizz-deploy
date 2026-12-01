import assert from "node:assert/strict";
import test from "node:test";
import { accountInitials } from "../src/components/WebTopMenu";
import {
  dockDestinations,
  navigation,
  webMenuCurrent,
  webMenuDestinations,
} from "../src/lib/header-navigation";

test("the web menu shows a guest four destinations and an account six", () => {
  for (const access of ["guest", "unknown"] as const)
    assert.deepEqual(
      webMenuDestinations(access).map((item) => item.href),
      ["/pocetna", "/pretraga", "/mapa", "/reels"],
    );
  for (const access of ["member", "owner"] as const)
    assert.deepEqual(
      webMenuDestinations(access).map((item) => item.href),
      [
        "/pocetna",
        "/pretraga",
        "/mapa",
        "/reels",
        "/nalog?odjeljak=poruke",
        "/nalog?odjeljak=termini",
      ],
    );
  assert.deepEqual(
    webMenuDestinations("member").map((item) => item.label),
    ["Početna", "Pretraga", "Mapa", "Reels", "Poruke", "Moji termini"],
  );
});

test("the phone dock keeps its five destinations in the same order", () => {
  assert.deepEqual(
    dockDestinations.map(({ href, label, icon }) => [href, label, icon]),
    [
      ["/pocetna", "Početna", "home"],
      ["/pretraga", "Pretraga", "search"],
      ["/nalog?odjeljak=djelatnosti&novo=1", "Objavi", "plus"],
      ["/nalog?odjeljak=poruke", "Poruke", "message"],
      ["/nalog", "Moj nalog", "user"],
    ],
  );
  assert.equal(navigation.publish, "/nalog?odjeljak=djelatnosti&novo=1");
});

test("the web menu marks the page's own destination", () => {
  for (const [path, search, current] of [
    ["/", "", "/pocetna"],
    ["/pocetna", "", "/pocetna"],
    ["/pretraga", "q=frizer", "/pretraga"],
    ["/djelatnosti/x", "", "/pretraga"],
    ["/mapa", "", "/mapa"],
    ["/mapa", "grad=Sarajevo", "/mapa"],
    ["/reels", "", "/reels"],
    ["/reels/x", "", "/reels"],
    ["/nalog", "odjeljak=poruke&osoba=test", "/nalog?odjeljak=poruke"],
    ["/nalog", "odjeljak=termini", "/nalog?odjeljak=termini"],
    ["/nalog", "odjeljak=termini&prikaz=historija", "/nalog?odjeljak=termini"],
    ["/nalog", "", null],
    ["/nalog", "odjeljak=postavke", null],
    ["/ljudi", "", null],
    ["/mapanje", "", null],
    ["/privatnost", "", null],
  ] as const)
    assert.equal(webMenuCurrent(path, new URLSearchParams(search)), current, `${path}?${search}`);
});

test("the avatar shows up to two initials of the account's name", () => {
  assert.equal(accountInitials("Amir Tabaković"), "AT");
  assert.equal(accountInitials("  šejla  "), "Š");
  assert.equal(accountInitials("Ana Marija Kovač"), "AM");
  assert.equal(accountInitials(""), "");
});
