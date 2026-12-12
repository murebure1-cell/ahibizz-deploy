import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { accountInitials } from "../src/components/navigation/account-counts";
import { adminSectionPath } from "../src/lib/admin-navigation";
import {
  adminEntries,
  adminEntryCurrent,
  adminGroups,
  adminMenuGroups,
  adminTabCurrent,
  adminTabs,
} from "../src/lib/admin-tabs";
import { ownerCalendarPath } from "../src/lib/business-today";
import { headerMenuRequest } from "../src/lib/header-access";
import {
  administrationArea,
  hostTabs,
  navigation,
  type TabDestination,
  tabMode,
  tabRoot,
  userTabs,
} from "../src/lib/header-navigation";

const tabs = (list: readonly TabDestination[]) =>
  list.map(({ id, href, label, icon }) => [id, href, label, icon]);

test("the phone's bar is Airbnb's five tabs, and the dock's Objavi is gone", () => {
  assert.deepEqual(tabs(userTabs), [
    ["explore", "/pocetna", "Istraži", "search"],
    ["saved", "/nalog?odjeljak=sacuvani", "Sačuvano", "heart"],
    ["appointments", "/nalog?odjeljak=termini", "Termini", "calendar"],
    ["messages", "/nalog?odjeljak=poruke", "Poruke", "message"],
    ["profile", "/nalog", "Profil", "user"],
  ]);
  assert.ok(!("publish" in navigation));
  for (const list of [userTabs, hostTabs()])
    assert.ok(!list.some((tab) => tab.href === "/nalog?odjeljak=djelatnosti&novo=1"));
  // A guest sees the same bar; the server sends the four account tabs to sign-in, not the bar.
  for (const tab of userTabs.slice(1)) assert.ok(tab.href.startsWith("/nalog"), tab.id);
});

test("the business owner's bar maps each tab to the part of the account doing that work", () => {
  assert.deepEqual(tabs(hostTabs()), [
    ["today", "/nalog?odjeljak=pregled", "Danas", "clipboard"],
    // Without a known business Kalendar opens Danas.
    ["calendar", "/nalog?odjeljak=pregled", "Kalendar", "calendar"],
    ["businesses", "/nalog?odjeljak=djelatnosti", "Djelatnosti", "shop"],
    ["messages", "/nalog?odjeljak=poruke", "Poruke", "message"],
    ["hostMenu", "/meni?nacin=vlasnik", "Meni", "menu"],
  ]);
  const id = "11111111-2222-4333-8444-555555555555";
  assert.equal(
    hostTabs({ businessId: id, kind: "service" })[1]?.href,
    ownerCalendarPath({ businessId: id, kind: "service" }),
  );
  for (const tab of [...userTabs, ...hostTabs()])
    assert.equal(
      tabMode(tab.id),
      tab.id === "messages" ? null : userTabs.includes(tab) ? "user" : "host",
    );
});

test("the bar stands on the root of each tab only", () => {
  const id = "11111111-2222-4333-8444-555555555555";
  for (const [path, search, root] of [
    ["/", "", "explore"],
    ["/pocetna", "", "explore"],
    ["/pretraga", "q=frizer", "explore"],
    ["/mapa", "grad=Sarajevo", "explore"],
    ["/nalog", "odjeljak=sacuvani", "saved"],
    ["/sacuvane-pretrage", "", "saved"],
    ["/blog", "sacuvano=1", "saved"],
    ["/nalog", "odjeljak=termini", "appointments"],
    ["/nalog", "odjeljak=termini&prikaz=historija", "appointments"],
    ["/nalog", "odjeljak=poruke", "messages"],
    ["/nalog", "odjeljak=poruke&osoba=test", "messages"],
    ["/nalog", "", "profile"],
    ["/nalog", "odjeljak=pregled", "today"],
    ["/nalog", `odjeljak=djelatnosti&kalendar=service&djelatnost=${id}`, "calendar"],
    ["/nalog", "odjeljak=djelatnosti", "businesses"],
    ["/meni", "nacin=vlasnik", "hostMenu"],
    // A business, a step-by-step flow and every screen pushed over a root go without it.
    ["/djelatnosti/x", "", null],
    ["/nalog", "odjeljak=djelatnosti&novo=1", null],
    ["/nalog", "odjeljak=postavke", null],
    ["/nalog", "odjeljak=termini&odjeljak=poruke", null],
    ["/nalog/reels", "", null],
    ["/mapa", "", null],
    ["/meni", "", null],
    ["/blog", "", null],
    ["/reels", "", null],
    ["/ljudi", "", null],
    ["/privatnost", "", null],
    ["/administracija", "", null],
  ] as const)
    assert.equal(tabRoot(path, new URLSearchParams(search)), root, `${path}?${search}`);
});

test("the administration and the content have six entries, the phone's four and Meni", () => {
  // The owner's "6 ulaza" of 2026-12-12 (docs/DEFINICIJA.md, part 8).
  assert.deepEqual(
    adminEntries.map(({ id, href, label }) => [id, href, label]),
    [
      ["today", "/administracija?odjeljak=danas", "Danas"],
      ["members", "/administracija?odjeljak=nalozi", "Članovi"],
      ["businesses", "/administracija?odjeljak=djelatnosti", "Djelatnosti"],
      ["content", "/sadrzaj", "Sadržaj"],
      ["numbers", "/administracija?odjeljak=clanarine", "Članarine i brojke"],
      ["system", "/administracija?odjeljak=sistem", "Alati"],
    ],
  );
  assert.deepEqual(
    adminTabs.map((tab) => tab.id),
    ["today", "members", "businesses", "content"],
  );
  const menu = adminMenuGroups.flatMap((group) => group.items.map((item) => item.href));
  // One place per item: Meni repeats nothing, and nothing of the phone's bar.
  assert.equal(new Set(menu).size, menu.length);
  for (const tab of adminTabs) assert.ok(!menu.includes(tab.href), tab.href);
  // Članarine i brojke and Alati, which the bar has not, stand in Meni whole.
  for (const id of ["numbers", "system"]) {
    const entry = adminEntries.find((item) => item.id === id);
    assert.ok(entry && menu.includes(entry.href), id);
  }
  // Every section and page stays reachable: an entry, Meni or a sub-tab of its entry's group.
  const reachable = new Set([
    ...adminEntries.map((tab) => tab.href),
    ...menu,
    ...adminGroups.flatMap((group) =>
      group.items.flatMap((item) => [item.href, ...(item.also ?? [])]),
    ),
  ]);
  for (const section of [
    "today",
    "decisions",
    "approvalQueue",
    "businessQueue",
    "accounts",
    "businesses",
    "content",
    "reviews",
    "memberships",
    "statistics",
    "alerts",
    "system",
  ] as const)
    assert.ok(reachable.has(adminSectionPath(section)), section);
  const pages = readdirSync(new URL("../src/app/(public)/administracija/", import.meta.url), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("["))
    .map((entry) => `/administracija/${entry.name}`);
  for (const page of pages) assert.ok(reachable.has(page), page);
  for (const page of ["/sadrzaj/clanci", "/sadrzaj/izgled", "/sadrzaj/kategorije"])
    assert.ok(reachable.has(page), page);
  // Every group lights one of the six entries.
  const entries = new Set(adminEntries.map((tab) => tab.id));
  for (const group of adminGroups) assert.ok(entries.has(group.entry), group.id);
  for (const [path, search, entry, tab] of [
    ["/administracija", "", "today", "today"],
    ["/administracija", "odjeljak=odluke", "today", "today"],
    ["/administracija", "odjeljak=upozorenja", "today", "today"],
    ["/administracija", "odjeljak=nalozi", "members", "members"],
    ["/administracija", "odjeljak=odobrenja", "members", "members"],
    ["/administracija", "odjeljak=djelatnosti", "businesses", "businesses"],
    ["/administracija", "odjeljak=pregled", "businesses", "businesses"],
    ["/administracija", "odjeljak=sadrzaj", "content", "content"],
    ["/administracija", "odjeljak=statistika", "numbers", "menu"],
    ["/administracija", "odjeljak=sistem", "system", "menu"],
    ["/administracija/opomene", "", "businesses", "businesses"],
    ["/administracija/opomene/izdate", "", "businesses", "businesses"],
    ["/administracija/uvoz-prijava", "", "businesses", "businesses"],
    ["/administracija/naslovna", "", "content", "content"],
    ["/administracija/sponzorisano", "", "content", "content"],
    ["/administracija/objave", "", "content", "content"],
    ["/administracija/inspektori", "", "system", "menu"],
    ["/administracija/zahtjevi", "", "system", "menu"],
    ["/administracija/emailovi", "", "system", "menu"],
    ["/sadrzaj", "", "content", "content"],
    ["/sadrzaj/clanci", "", "content", "content"],
    ["/pocetna", "", null, null],
  ] as const) {
    const query = new URLSearchParams(search);
    assert.equal(adminEntryCurrent(path, query), entry, `${path}?${search}`);
    assert.equal(adminTabCurrent(path, query), tab, `${path}?${search}`);
  }
  assert.ok(administrationArea("/administracija/odvojena"));
  assert.ok(administrationArea("/sadrzaj/izgled"));
  assert.ok(!administrationArea("/sadrzajni"));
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

test("the header reads the inspector mark with the account and an answer without it as none", async () => {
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
      globalThis.fetch = async () => Response.json({ account: { ...account, inspector: sent } });
      const result = await request();
      assert.ok(typeof result === "object", String(sent));
      assert.equal(result.inspector, shown, String(sent));
    }
    // The administration account never shows "Inspekcija", whatever the answer says.
    globalThis.fetch = async () =>
      Response.json({
        account: { ...account, role: "owner", administration: true, inspector: true },
      });
    const administration = await request();
    assert.ok(typeof administration === "object");
    assert.equal(administration.inspector, false);
  } finally {
    globalThis.fetch = original;
  }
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
  assert.ok(route.includes("const { profile, kind, inspector } = await service.readNavigation("));
  assert.ok(route.includes('inspector: inspector && kind === "personal",'));
  const page = readFileSync(new URL("app/(public)/nalog/page.tsx", root), "utf8");
  assert.ok(page.includes("inspector={inspector && !administration}"));
  const overview = readFileSync(new URL("components/account/AccountOverview.tsx", root), "utf8");
  assert.ok(overview.includes("inspector={inspector && !administrator}"));
});

test("the web bar keeps the last account when a later read fails", () => {
  const header = readFileSync(new URL("../src/components/SiteHeader.tsx", import.meta.url), "utf8");
  // A failed refresh (window focus, a server fault) must not take the bell, the switch between
  // modes and the initials away; only an answer that names no usable account clears the last one.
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

test("the header passes the administration mark to the menu, the bar and the account menu", () => {
  const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  assert.match(read("app/api/account/menu/route.ts"), /administration: kind === "administration"/);
  const header = read("components/SiteHeader.tsx");
  assert.match(header, /const personal = signedIn && webAccount !== null && !administration;/);
  assert.match(header, /shareHeaderAccount\(shared\)/);
  // Only a personal account gets the bell, the switch between modes and its own places.
  assert.match(
    header,
    /\{personal && \(\s*<Link\s+className=\{styles\.round\}\s+href=\{accountShortcuts\.notifications\}/,
  );
  assert.match(header, /!personal \|\| adminArea\s+\? null/);
  // The administration account's bar is the administration's, wherever a bar shows.
  assert.match(
    read("components/navigation/TabBar.tsx"),
    /const adminBar = adminArea \|\| \(account\?\.administration === true && root !== null\);/,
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
  assert.match(menu, /await service\.readNavigation\(request\)/);
  assert.match(menu, /if \(kind === "personal"\)\s+packageId = await service\.overview/);
  const page = read("app/(public)/nalog/page.tsx");
  assert.match(
    page,
    /administration && initialSection !== "settings"\) redirect\("\/administracija"\)/,
  );
});
