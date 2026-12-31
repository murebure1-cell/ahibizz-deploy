import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import {
  type AdminSection,
  adminBusinessPath,
  adminListPath,
  adminMenu,
  adminMenuItem,
  adminPlace,
  adminReturnPath,
  adminSection,
  adminSectionPath,
  contentPaths,
  memberCardPath,
  readAdminBusiness,
  readAdminNavigation,
  reportPath,
  reviewReportsPath,
} from "../src/lib/admin-navigation";

const sections = [
  ["danas", "today"],
  ["odobrenja", "approvalQueue"],
  ["pregled", "businessQueue"],
  ["nalozi", "accounts"],
  ["djelatnosti", "businesses"],
  ["recenzije", "reviews"],
] as const;

test("known administrative panes round-trip through browser and server query parsing", () => {
  for (const [query, section] of sections) {
    const path = `/administracija?odjeljak=${query}`;
    assert.equal(adminSection(query), section);
    assert.equal(adminSectionPath(section), path);
    assert.equal(
      readAdminNavigation(new URL(path, "https://fixture.invalid").searchParams),
      section,
    );
    assert.equal(adminReturnPath(path), path);
  }
  assert.equal(adminReturnPath("/administracija"), "/administracija");
  assert.equal(adminReturnPath("/administracija/uvoz-prijava"), "/administracija/uvoz-prijava");
  assert.equal(adminReturnPath("/administracija/lokacije"), "/administracija/lokacije");
  assert.equal(adminReturnPath("/administracija/emailovi"), "/administracija/emailovi");
  assert.equal(adminReturnPath("/administracija/posta"), "/administracija/posta");
  assert.equal(adminReturnPath("/administracija/investitori"), "/administracija/investitori");
  assert.equal(adminReturnPath("/administracija/pretprijave"), "/administracija/pretprijave");
  assert.equal(adminReturnPath("/administracija/tacke-na-mapi"), "/administracija/tacke-na-mapi");
  assert.equal(adminReturnPath("/administracija/otvaranje"), "/administracija/otvaranje");
});

test("the warnings and inspection screens are return destinations as the screens build them", () => {
  const business = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
  const other = "7a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d";
  for (const path of [
    "/administracija/opomene",
    "/administracija/inspektori",
    "/administracija/opomene/nalog/user_ABC-123",
    `/administracija/opomene/opomena/${business}`,
    "/administracija/inspektori/user_ABC-123",
    `/administracija/opomene/nova?djelatnost=${business}`,
    `/administracija/opomene/nova?djelatnost=${business}&inspekcija=${other}`,
    `/administracija/opomene/nova?djelatnost=${business}&prijava=${other}`,
  ])
    assert.equal(adminReturnPath(path), path);
  for (const path of [
    "/administracija/opomene/",
    "/administracija/opomene?stanje=open",
    "/administracija/opomene/nalog/",
    "/administracija/opomene/nalog/a/b",
    "/administracija/opomene/opomena/not-a-uuid",
    "/administracija/inspektori/a%2Fb",
    "/administracija/opomene/nova",
    `/administracija/opomene/nova?djelatnost=${business}&inspekcija=${other}&prijava=${other}`,
    `/administracija/opomene/nova?djelatnost=${business}#other`,
    `/administracija/opomene/nova?djelatnost=${business}\n`,
  ])
    assert.equal(adminReturnPath(path), null, path);
});

test("the reported reviews screen is a return destination and nothing beside it", () => {
  assert.equal(reviewReportsPath, "/administracija/prijavljene-recenzije");
  assert.equal(adminReturnPath(reviewReportsPath), reviewReportsPath);
  for (const path of [
    "/administracija/prijavljene-recenzije/",
    "/administracija/prijavljene-recenzije?stanje=resolved",
    "/administracija/prijavljene-recenzije#x",
    "/administracija/prijavljene-recenzije/3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
  ])
    assert.equal(adminReturnPath(path), null, path);
});

test("content pages have their own closed paths and the old ones are no destinations", () => {
  assert.deepEqual(contentPaths, {
    home: "/sadrzaj",
    articles: "/sadrzaj/clanci",
    design: "/sadrzaj/izgled",
    designFrame: "/sadrzaj/izgled/pregled",
    categories: "/sadrzaj/kategorije",
    questions: "/sadrzaj/pitanja",
    translations: "/sadrzaj/prijevodi",
    offers: "/sadrzaj/akcije",
  });
  for (const path of ["/sadrzaj", "/sadrzaj/clanci", "/sadrzaj/izgled", "/sadrzaj/kategorije"])
    assert.equal(adminReturnPath(path), path);
  for (const path of [
    "/administracija/blog",
    "/administracija/izgled",
    "/administracija?odjeljak=kategorije",
    "/sadrzaj/",
    "/sadrzaj/izgled/pregled",
    "/sadrzaj/clanci?uredi=primjer",
    "/sadrzaj/nepoznato",
  ])
    assert.equal(adminReturnPath(path), null, path);
  assert.equal(adminSection("kategorije"), "today");
});

test("unknown, duplicate and prototype query values cannot select another administrative pane", () => {
  for (const value of [
    undefined,
    null,
    [],
    ["naplata"],
    ["naplata", "kategorije"],
    {},
    "",
    "constructor",
    "__proto__",
    "toString",
    "NAPLATA",
    "naplata&next=elsewhere",
    "https://evil.invalid",
  ])
    assert.equal(adminSection(value), "today");
  for (const query of [
    "",
    "odjeljak=unknown",
    "odjeljak=naplata&odjeljak=naplata",
    "odjeljak=naplata&odjeljak=kategorije",
    "odjeljak=constructor",
    "odjeljak=__proto__",
    "odjeljak=naplata%26odjeljak%3Dkategorije",
  ])
    assert.equal(readAdminNavigation(new URLSearchParams(query)), "today");
});

test("login destinations accept only the exact closed administrative paths", () => {
  for (const value of [
    undefined,
    null,
    [],
    {},
    "https://fixture.invalid/administracija",
    "//evil.invalid/administracija",
    "/administracija/",
    "/administracija/uvoz-prijava/",
    "/administracija/uvoz-prijava?odjeljak=nalozi",
    "/administracija/uvoz-prijava#other",
    "/administracija/%75voz-prijava",
    "/administracija/uvoz-prijava\n",
    "/administracija/lokacije/",
    "/administracija/lokacije#other",
    "/administracija/lokacije?next=/nalog",
    "/administracija/emailovi?primjer=vanjski",
    "/administracija/emailovi/",
    "/administracija?odjeljak=unknown",
    "/administracija?odjeljak=constructor",
    "/administracija?odjeljak=__proto__",
    "/administracija?odjeljak=naplata&odjeljak=naplata",
    "/administracija?odjeljak=naplata&next=https://evil.invalid",
    "/administracija?odjeljak=%6eaplata",
    "/administracija?odjeljak=naplata#other",
    "/administracija#other",
    "/administracija?next=/nalog",
    "/administracija?odjeljak=naplata\n",
    "/administracija?odjeljak=naplata\r",
    "/administracija?odjeljak=naplata ",
  ])
    assert.equal(adminReturnPath(value), null, JSON.stringify(value));
});

test("after sign-in the landing editor, social posts and the separate account page are returned to", () => {
  for (const path of [
    "/administracija/naslovna",
    "/administracija/objave",
    "/administracija/odvojena",
  ]) {
    assert.equal(adminReturnPath(path), path);
    assert.equal(adminReturnPath(`${path}/`), null);
    assert.equal(adminReturnPath(`${path}?next=/nalog`), null);
  }
});

test("a pane selection produces a canonical address without old query values or anchors", () => {
  const previous = new URL(
    "/administracija?odjeljak=nalozi&next=https://evil.invalid#stale",
    "https://fixture.invalid",
  );
  const next = adminSectionPath(readAdminNavigation(previous.searchParams));
  assert.equal(next, "/administracija?odjeljak=nalozi");
  for (const value of ["constructor", "__proto__", "//evil.invalid", "billing&role=owner"])
    assert.equal(adminSectionPath(value as AdminSection), "/administracija?odjeljak=danas");
});

test("the wider administration's sections have their own values and old links keep their meaning", () => {
  const added = [
    ["sadrzaj", "content"],
    ["clanarine", "memberships"],
    ["uplate", "payments"],
    ["pomoc", "aid"],
    ["statistika", "statistics"],
    ["dnevnik", "log"],
    ["sistem", "system"],
    ["vise", "more"],
  ] as const;
  for (const [query, section] of added) {
    const path = `/administracija?odjeljak=${query}`;
    assert.equal(adminSection(query), section);
    assert.equal(adminSectionPath(section), path);
    assert.equal(adminReturnPath(path), path);
  }
  // Odluke and Upozorenja became Danas on 2026-12-23; the links in mails already sent still open.
  for (const query of ["odluke", "upozorenja"]) {
    assert.equal(adminSection(query), "today");
    assert.equal(
      adminReturnPath(`/administracija?odjeljak=${query}`),
      `/administracija?odjeljak=${query}`,
    );
  }
  // "pregled" was the business review queue before the new menu and stays so.
  assert.equal(adminSection("pregled"), "businessQueue");
  // Each older section lights up the item it now stands under.
  assert.equal(adminMenuItem("businessQueue"), "businesses");
  assert.equal(adminMenuItem("approvalQueue"), "members");
  assert.equal(adminMenuItem("accounts"), "members");
  assert.equal(adminMenuItem("reviews"), "content");
  assert.equal(adminMenuItem("log"), "rules");
  assert.equal(adminMenuItem("payments"), "numbers");
});

test("a business in Danas leads to that business in the review queue", () => {
  const id = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
  const path = adminBusinessPath(id);
  assert.equal(path, `/administracija?odjeljak=pregled&djelatnost=${id}`);
  const params = new URL(path, "https://ahibizz.invalid").searchParams;
  assert.equal(readAdminNavigation(params), "businessQueue");
  assert.equal(readAdminBusiness(params), id);
  assert.equal(adminReturnPath(path), path);
  for (const bad of [
    `/administracija?odjeljak=nalozi&djelatnost=${id}`,
    "/administracija?odjeljak=pregled&djelatnost=nije-id",
    `/administracija?odjeljak=pregled&djelatnost=${id}&x=1`,
    `/administracija?odjeljak=pregled&djelatnost=${id.toUpperCase()}`,
  ])
    assert.equal(adminReturnPath(bad), null, bad);
  for (const query of ["djelatnost=x", `djelatnost=${id}&djelatnost=${id}`, ""])
    assert.equal(readAdminBusiness(new URLSearchParams(query)), null, query);
});

test("a filtered list, one member and one report are places to come back to after signing in", () => {
  const id = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
  for (const path of [
    adminListPath("accounts", "nacrt"),
    adminListPath("businesses", "bez-tacke"),
    `${adminSectionPath("log")}&prikaz=promjene`,
    "/administracija?odjeljak=clanarine&prikaz=istice",
    "/administracija?odjeljak=uplate&prikaz=provjera",
    "/administracija?odjeljak=uplate&clan=user_ABC-123",
    memberCardPath("user_1"),
    reportPath(id),
    contentPaths.questions,
    contentPaths.translations,
    contentPaths.offers,
  ])
    assert.equal(adminReturnPath(path), path, path);
  for (const bad of [
    "/administracija?odjeljak=sistem&prikaz=promjene",
    "/administracija?odjeljak=nalozi&clan=user_ABC-123",
    "/administracija?odjeljak=uplate&clan=../nalog",
    "/administracija?odjeljak=nalozi&prikaz=//evil.invalid",
    "/administracija/clanovi/a/b",
    "/administracija/zahtjevi?zahtjev=nije-id",
  ])
    assert.equal(adminReturnPath(bad), null, bad);
});

test("the administration's menu follows the drawing, and its parts are the way to each page", () => {
  assert.deepEqual(
    adminMenu.map((item) => item.label),
    [
      "Danas",
      "Članovi",
      "Djelatnosti",
      "Prijave i pravila",
      "Pošta",
      "Članarine i brojke",
      "Sadržaj",
      "Sistem",
    ],
  );
  assert.deepEqual(
    Object.fromEntries(adminMenu.map((item) => [item.id, item.parts.map((part) => part.label)])),
    {
      today: [],
      members: ["Svi članovi", "Pretprijave", "Investitori"],
      businesses: ["Spisak", "Kategorije", "Mapa i lokacije", "Istaknuto na početnoj", "Uvoz"],
      rules: ["Čeka", "Opomene", "Recenzije", "Inspektori", "Dnevnik odluka"],
      mail: [],
      numbers: ["Članarine", "Krediti i uplate", "Pomoć udruženja", "Plaćena mjesta", "Statistika"],
      content: [],
      system: [],
    },
  );
  // The older address of "Prijave i pravila" keeps its meaning; the screen has its own page.
  assert.equal(adminSection("pravila"), "rules");
  assert.equal(adminSectionPath("rules"), "/administracija/zahtjevi");
  // Each part leads to a page that lights up that very part, and signing in comes back to it.
  for (const item of adminMenu) {
    for (const { href } of item.parts.length ? item.parts : [item]) {
      const { pathname, searchParams } = new URL(href, "https://ahibizz.invalid");
      const place = adminPlace(pathname, searchParams);
      assert.equal(place?.item, item.id, href);
      if (item.parts.length) assert.equal(place?.part, href, href);
      assert.equal(adminReturnPath(href), href);
    }
  }
});

test("every page of the administration and of the content lights up its place in the menu", () => {
  const place = (address: string) => {
    const { pathname, searchParams } = new URL(address, "https://ahibizz.invalid");
    return adminPlace(pathname, searchParams)?.item ?? null;
  };
  assert.equal(place("/administracija"), "today");
  assert.equal(place("/administracija?odjeljak=odobrenja"), "members");
  assert.equal(place("/administracija?odjeljak=pregled"), "businesses");
  assert.equal(place("/administracija/clanovi/user_1"), "members");
  assert.equal(place("/administracija/opomene/nova"), "rules");
  assert.equal(place("/administracija/inspektori/abc"), "rules");
  assert.equal(place("/administracija/posta"), "mail");
  assert.equal(place("/administracija/lokacije"), "businesses");
  assert.equal(place("/administracija/otvaranje"), "system");
  assert.equal(place("/administracija/naslovna"), "content");
  assert.equal(place("/sadrzaj/kategorije"), "businesses");
  assert.equal(place("/sadrzaj/clanci"), "content");
  assert.equal(place("/administracija/nesto-novo"), "today");
  // The preview the home's editor draws in its frame has no menu around it.
  assert.equal(place("/sadrzaj/izgled/pregled"), null);
  assert.equal(place("/nalog"), null);
  // No page falls to Danas because nobody named it.
  const pages = ["administracija", "sadrzaj"].flatMap((folder) =>
    readdirSync(`src/app/(public)/${folder}`, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `/${folder}/${entry.name}`),
  );
  assert.ok(pages.length > 20);
  for (const page of pages) assert.notEqual(place(page), "today", page);
});
