import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { accountInitials } from "../src/components/WebTopMenu";
import { headerMenuRequest } from "../src/lib/header-access";
import {
  administrationDockDestinations,
  dockDestinations,
  dockDestinationsFor,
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

test("the header accepts a confirmed personal or administration account and no missing kind", async () => {
  const account = {
    id: "owner",
    role: "owner",
    name: "AhiBizz",
    approval: "approved",
    emailVerified: true,
    appearance: "dark",
  };
  const request = () => headerMenuRequest({ signal: new AbortController().signal });
  const original = globalThis.fetch;
  try {
    for (const administration of [true, false]) {
      globalThis.fetch = async () => Response.json({ account: { ...account, administration } });
      const result = await request();
      assert.ok(typeof result === "object");
      assert.equal(result.administration, administration);
    }
    globalThis.fetch = async () => Response.json({ account });
    assert.equal(await request(), "unknown");
    globalThis.fetch = async () => new Response(null, { status: 503 });
    assert.equal(await request(), "failed");
  } finally {
    globalThis.fetch = original;
  }
});

test("the web bar keeps the last account when a later read fails", () => {
  const header = readFileSync(new URL("../src/components/SiteHeader.tsx", import.meta.url), "utf8");
  // A failed refresh (window focus, a server fault) must not take Poruke, Moji termini, the bell
  // and the avatar away; only an answer that names no usable account clears the last one.
  const rule = header.slice(
    header.indexOf("const [known, setKnown]"),
    header.indexOf("const webAccount ="),
  );
  assert.ok(rule.includes("if (account && known !== account) setKnown(account);"));
  assert.ok(rule.includes('else if (summary === "guest" && known !== "guest") setKnown("guest");'));
  assert.ok(rule.includes('else if (summary === "unknown" && known !== null) setKnown(null);'));
  assert.ok(!rule.includes('"failed"') && !rule.includes('"loading"'));
  assert.equal(rule.match(/setKnown\(/g)?.length, 3);
});

test("the administration account sees the administration, not its own messages or publishing", () => {
  assert.deepEqual(
    webMenuDestinations("owner", true).map((item) => item.href),
    ["/pocetna", "/pretraga", "/mapa", "/reels", "/administracija", "/sadrzaj"],
  );
  // Only the owner role can be the administration account.
  assert.deepEqual(
    webMenuDestinations("member", true).map((item) => item.href),
    webMenuDestinations("member").map((item) => item.href),
  );
  assert.deepEqual(
    administrationDockDestinations.map(({ href }) => href),
    ["/pocetna", "/pretraga", "/administracija", "/sadrzaj", "/nalog?odjeljak=postavke"],
  );
  assert.equal(dockDestinationsFor(false), dockDestinations);
  assert.equal(dockDestinationsFor(true), administrationDockDestinations);
  for (const href of [navigation.publish, navigation.messages, navigation.appointments])
    assert.ok(!administrationDockDestinations.some((item) => item.href === href), href);
  assert.equal(webMenuCurrent("/sadrzaj/clanci", new URLSearchParams()), "/sadrzaj");
  assert.equal(
    webMenuCurrent("/administracija/odvojena", new URLSearchParams()),
    "/administracija",
  );
});

test("the header passes the administration mark to the menu, the dock and the account menu", () => {
  const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  assert.match(read("app/api/account/menu/route.ts"), /administration: kind === "administration"/);
  assert.match(read("components/SiteHeader.tsx"), /shareAdministrationAccount\(administration\)/);
  assert.match(read("components/SiteHeader.tsx"), /signedIn && !administration/);
  assert.match(read("components/MobileDock.tsx"), /dockDestinationsFor\(administration\)/);
  assert.match(
    read("components/SiteHeader.tsx"),
    /\(account \|\| webAccount\) && !administration && \(\s*<Link\s+className="header-action header-bell"/,
  );
  const quickMenu = read("components/account/AccountQuickMenu.tsx");
  assert.match(
    quickMenu,
    /props\.account\.administration \? \(\s*<AdministrationQuickMenu .*?\/>\s*\) : \(\s*<PersonalQuickMenu/,
  );
  assert.match(
    quickMenu,
    /function PersonalQuickMenu[\s\S]*?useActivityWatch\(account.id, announce\)/,
  );
  assert.doesNotMatch(
    quickMenu.slice(quickMenu.indexOf("function AdministrationQuickMenu")),
    /useActivityWatch\(|useInspector\(/,
  );
  const menu = read("app/(public)/meni/page.tsx");
  assert.match(menu, /let account: MenuAccount \| null = null/);
  assert.match(menu, /await service\.readNavigation\(request\)/);
  assert.match(menu, /if \(kind === "personal"\)\s+packageId = await service\.overview/);
  const page = read("app/(public)/nalog/page.tsx");
  assert.match(
    page,
    /administration && initialSection !== "settings"\) redirect\("\/administracija"\)/,
  );
});
