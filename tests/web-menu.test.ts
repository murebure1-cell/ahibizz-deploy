import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { accountInitials } from "../src/components/WebTopMenu";
import {
  dockAccountShown,
  headerMenuRequest,
  shareDockAccount,
  subscribeDockAccount,
} from "../src/lib/header-access";
import {
  administrationDockDestinations,
  dockDestinations,
  dockDestinationsFor,
  navigation,
  webMenuCurrent,
  webMenuDestinations,
} from "../src/lib/header-navigation";

test("the web menu shows a guest and a member the same four destinations", () => {
  // What is a member's own stands in her side menu and under her initials (drawing of 2026-12-23).
  for (const access of ["guest", "unknown", "member", "owner"] as const)
    assert.deepEqual(
      webMenuDestinations(access).map((item) => [item.href, item.label]),
      [
        ["/pocetna", "Početna"],
        ["/pretraga", "Djelatnosti"],
        ["/mapa", "Mapa"],
        ["/reels", "Reels"],
      ],
      access,
    );
});

test("the phone dock has the five destinations of the iPhone drawing", () => {
  assert.deepEqual(
    dockDestinations.map(({ href, label, icon }) => [href, label, icon]),
    [
      ["/pocetna", "Početna", "home"],
      ["/ljudi", "Ljudi", "people"],
      ["/pretraga", "Djelatnosti", "search"],
      ["/nalog?odjeljak=poruke", "Poruke", "message"],
      ["/nalog", "Moj profil", "user"],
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
    ["/nalog", "odjeljak=poruke&osoba=test", null],
    ["/nalog", "odjeljak=termini", null],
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

test("the header reads the account's marks with it and an answer without them as none", async () => {
  const account = {
    id: "member",
    role: "member",
    name: "Amir",
    approval: "approved",
    emailVerified: true,
    appearance: "dark",
    administration: false,
  };
  const request = () => headerMenuRequest({ signal: new AbortController().signal });
  const original = globalThis.fetch;
  try {
    for (const [sent, shown] of [
      [true, true],
      [false, false],
      [undefined, false],
      [null, false],
      ["true", false],
      [1, false],
    ] as const) {
      globalThis.fetch = async () =>
        Response.json({ account: { ...account, inspector: sent, founder: sent } });
      const result = await request();
      assert.ok(typeof result === "object", String(sent));
      assert.equal(result.inspector, shown, String(sent));
      assert.equal(result.founder, shown, String(sent));
    }
    // The administration account never shows "Inspekcija" or a way into itself, whatever it says.
    globalThis.fetch = async () =>
      Response.json({
        account: {
          ...account,
          role: "owner",
          administration: true,
          inspector: true,
          founder: true,
          photo: 7,
        },
      });
    const administration = await request();
    assert.ok(typeof administration === "object");
    assert.equal(administration.inspector, false);
    assert.equal(administration.founder, false);
    assert.equal(administration.photo, null);
  } finally {
    globalThis.fetch = original;
  }
});

test("the phone dock takes the person's picture from the header's read, and a new one at once", () => {
  shareDockAccount({ administration: false, photo: "/slika?v=1" });
  const shown = dockAccountShown();
  let told = 0;
  const stop = subscribeDockAccount(() => told++);
  shareDockAccount({ administration: false, photo: "/slika?v=1" });
  assert.equal(dockAccountShown(), shown);
  shareDockAccount({ photo: null });
  assert.deepEqual(dockAccountShown(), { administration: false, photo: null });
  assert.equal(told, 1);
  stop();
});

test("a member's menu learns the inspector mark from one account read and never asks the inspector's list", async () => {
  // The account menu asked GET /api/inspection/tasks on every page to learn the mark, and every
  // ordinary member got a 403 in the console. The one read of the menu is /api/account/menu.
  const asked: string[] = [];
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (input) => {
      asked.push(String(input));
      return Response.json({
        account: {
          id: "member",
          role: "member",
          name: "Amir",
          approval: "approved",
          emailVerified: true,
          appearance: "dark",
          administration: false,
          inspector: false,
        },
      });
    };
    const result = await headerMenuRequest({ signal: new AbortController().signal });
    assert.ok(typeof result === "object");
    assert.equal(result.inspector, false);
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(asked, ["/api/account/menu"]);
  // Nothing but the inspector's own screens can ask that list: the hook that did is gone, the
  // address is written in one place and its client is made only by those screens.
  const root = new URL("../src/", import.meta.url);
  const files = readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.tsx?$/.test(file));
  const holding = (text: string) =>
    files.filter((file) => readFileSync(new URL(file, root), "utf8").includes(text)).sort();
  assert.ok(!existsSync(new URL("components/moderation/useInspector.ts", root)));
  assert.deepEqual(holding("useInspector"), []);
  assert.deepEqual(holding('"/api/inspection/tasks"'), ["lib/moderation.ts"]);
  const clients = holding("createInspectionApi(").filter((file) => file !== "lib/moderation.ts");
  assert.ok(clients.length > 0);
  for (const file of clients)
    assert.match(file, /^components\/moderation\/Inspection[A-Za-z]*\.tsx$/, file);
  const quickMenu = readFileSync(new URL("components/account/AccountQuickMenu.tsx", root), "utf8");
  assert.ok(quickMenu.includes("const { inspector } = account;"));
  assert.match(
    quickMenu,
    /\{inspector &&\s+link\(\{ href: moderationPaths\.inspection, label: msg\("Inspekcija"\)/,
  );
  assert.ok(
    !quickMenu.slice(quickMenu.indexOf("function AdministrationQuickMenu")).includes("inspector"),
  );
  for (const file of [
    "components/account/AccountQuickMenu.tsx",
    "components/account/AccountOverview.tsx",
    "components/SiteHeader.tsx",
  ])
    assert.doesNotMatch(
      readFileSync(new URL(file, root), "utf8"),
      /fetch\([^)]*inspection|InspectionApi/,
      file,
    );
  // The server says it with the account: the menu's route and the /nalog page pass the same read.
  const route = readFileSync(new URL("app/api/account/menu/route.ts", root), "utf8");
  assert.match(
    route,
    /const \{ profile, kind, inspector, founder, photoVersion \} = await service\.readNavigation\(/,
  );
  assert.ok(route.includes('inspector: inspector && kind === "personal",'));
  assert.ok(route.includes('founder: founder && kind === "personal",'));
  const page = readFileSync(new URL("app/(public)/nalog/page.tsx", root), "utf8");
  assert.ok(page.includes("inspector={inspector && !administration}"));
  const overview = readFileSync(new URL("components/account/AccountOverview.tsx", root), "utf8");
  assert.ok(overview.includes("inspector={inspector && !administrator}"));
});

test("the web bar keeps the last account when a later read fails", () => {
  const header = readFileSync(new URL("../src/components/SiteHeader.tsx", import.meta.url), "utf8");
  // A failed refresh (window focus, a server fault) must not take publishing, the bell and the
  // avatar away; only an answer that names no usable account clears the last one.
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
  for (const href of [navigation.publish, navigation.messages, "/nalog?odjeljak=termini"])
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
  assert.match(
    read("components/SiteHeader.tsx"),
    /shareDockAccount\(\{ administration, photo \}\)/,
  );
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
    /useActivityWatch\(|inspector/,
  );
  const menu = read("app/(public)/meni/page.tsx");
  assert.match(menu, /let account: MenuAccount \| null = null/);
  assert.match(menu, /await service\.readNavigation\(await headers\(\)\)/);
  assert.match(menu, /if \(kind === "administration"\) account = /);
  const page = read("app/(public)/nalog/page.tsx");
  assert.match(
    page,
    /administration && initialSection !== "settings"\) redirect\("\/administracija"\)/,
  );
});

test("a member's phone header has no menu, and the web account menu opens Moj profil", () => {
  const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const header = read("components/SiteHeader.tsx");
  assert.match(
    header,
    /className="header-action menu-link"\s+data-member=\{signedIn && !administration \? "" : undefined\}/,
  );
  const css = read("app/globals.css");
  assert.match(css, /\.header-action\.menu-link\[data-member\]/);
  // The administration has a frame of its own; the site's header and footer do not stand in it.
  assert.match(read("components/admin/AdminShell.tsx"), /data-admin-shell=""/);
  assert.match(
    css,
    /body:has\(\[data-admin-shell\]\) :is\(\.site-header, \.site-footer\) \{\s*display: none;/,
  );
  assert.match(
    read("components/account/AccountQuickMenu.tsx"),
    /<Link href="\/nalog" className=\{styles\.profile\}/,
  );
  // One name for the directory search: the dock, the web bar and the administration's dock.
  for (const list of [
    dockDestinations,
    webMenuDestinations("member"),
    administrationDockDestinations,
  ])
    assert.equal(list.find((item) => item.href === navigation.search)?.label, "Djelatnosti");
});

test("what a member's web bar no longer holds stands under her initials", () => {
  const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const quickMenu = read("components/account/AccountQuickMenu.tsx");
  const personal = quickMenu.slice(
    quickMenu.indexOf("function PersonalQuickMenu"),
    quickMenu.indexOf("function AdministrationQuickMenu"),
  );
  assert.match(personal, /label: msg\("Poruke"\)[\s\S]{0,80}<UnreadThreads /);
  assert.match(personal, /path\.appointments, label: msg\("Aktuelni termini"\)/);
  assert.match(personal, /<AccountSwitch currentId=\{account\.id\}/);
  assert.match(
    personal,
    /\{account\.founder &&\s+account\.role !== "owner" &&\s+link\(\{\s+href: "\/prijava\?administracija=1"/,
  );
  const footer = quickMenu.slice(quickMenu.indexOf("export function AccountMenuFooter"));
  assert.match(footer, /<LanguagePicker /);
  assert.match(footer, /\{!account\.administration && \([\s\S]*?<ThemeSwitch account \/>/);
});
