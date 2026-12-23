import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  type AdminSection,
  adminBusinessPath,
  adminMenuItem,
  adminReturnPath,
  adminSection,
  adminSectionPath,
  adminToolMenuItem,
  contentPaths,
  readAdminBusiness,
  readAdminNavigation,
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
    ["odluke", "decisions"],
    ["sadrzaj", "content"],
    ["clanarine", "memberships"],
    ["statistika", "statistics"],
    ["upozorenja", "alerts"],
    ["sistem", "system"],
  ] as const;
  for (const [query, section] of added) {
    const path = `/administracija?odjeljak=${query}`;
    assert.equal(adminSection(query), section);
    assert.equal(adminSectionPath(section), path);
    assert.equal(adminReturnPath(path), path);
  }
  // "pregled" was the business review queue before the new menu and stays so.
  assert.equal(adminSection("pregled"), "businessQueue");
  // The six items of 2026-12-11: each old section lights up the item it now stands under.
  assert.equal(adminMenuItem("businessQueue"), "businesses");
  assert.equal(adminMenuItem("businesses"), "businesses");
  assert.equal(adminMenuItem("approvalQueue"), "members");
  assert.equal(adminMenuItem("accounts"), "members");
  assert.equal(adminMenuItem("reviews"), "content");
  assert.equal(adminMenuItem("today"), "today");
  assert.equal(adminMenuItem("decisions"), "today");
  assert.equal(adminMenuItem("alerts"), "today");
  assert.equal(adminMenuItem("memberships"), "numbers");
  assert.equal(adminMenuItem("statistics"), "numbers");
  assert.equal(adminMenuItem("system"), "system");
});

test("Otvori on a business in Odluke leads to that business in the review queue", () => {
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

test("each card in Odluke opens its own screen; a business opens itself", async () => {
  const { decisionHref } = await import("../src/components/admin/decision-actions");
  const id = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
  const row = {
    kind: "djelatnost",
    id,
    title: "Servis",
    detail: "Nova djelatnost",
    at: "2026-12-01T10:00:00.000Z",
    column: "novo",
    outcome: null,
    reason: null,
    readOnly: false,
    businessId: id,
    business: null,
  } as const;
  assert.equal(decisionHref(row), `/administracija?odjeljak=pregled&djelatnost=${id}`);
  assert.equal(
    decisionHref({ ...row, kind: "nalog", businessId: null }),
    "/administracija?odjeljak=nalozi",
  );
});

test("the administration's menu follows the drawing and each screen goes back to its group", () => {
  assert.equal(adminSection("pravila"), "rules");
  assert.equal(adminSectionPath("rules"), "/administracija?odjeljak=pravila");
  assert.equal(
    adminReturnPath("/administracija?odjeljak=pravila"),
    "/administracija?odjeljak=pravila",
  );
  assert.equal(adminMenuItem("rules"), "rules");
  const read = (path: string) => readFileSync(`src/${path}`, "utf8");
  const shell = read("components/admin/AdminShell.tsx");
  const labels = [...shell.matchAll(/label: "([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(labels, [
    "Danas",
    "Članovi",
    "Članarine i brojke",
    "Djelatnosti",
    "Prijave i pravila",
    "Sadržaj",
    "Alati",
  ]);
  const system = read("components/admin/AdminSystem.tsx");
  const titles = (name: string) => {
    const body = system.slice(system.indexOf(`export function ${name}`));
    return [...body.slice(0, body.indexOf("\n}\n")).matchAll(/title="([^"]+)"/g)].map((m) => m[1]);
  };
  assert.deepEqual(titles("AdminRules"), [
    "Nalazi i prijave",
    "Prijavljene recenzije",
    "Inspektori",
    "Zahtjevi i prijave",
  ]);
  assert.deepEqual(titles("AdminSystem"), [
    "Stanje sistema",
    "Email poruke",
    "Email o otvaranju",
    "Prijave investitora",
    "Odvojena administracija",
    "Pretprijave",
  ]);
  const content = titles("AdminContent");
  assert.ok(!content.includes("Sav sadržaj"));
  assert.equal(content.filter((title) => title === "Kategorije").length, 1);
  for (const file of [
    "app/(public)/administracija/opomene/page.tsx",
    "app/(public)/administracija/inspektori/page.tsx",
    "app/(public)/administracija/prijavljene-recenzije/page.tsx",
    "app/(public)/administracija/zahtjevi/page.tsx",
    "components/moderation/ModerationQueue.tsx",
    "components/moderation/Inspectors.tsx",
    "components/reviews/ReviewReports.tsx",
  ])
    assert.match(read(file), /adminSectionPath\("rules"\)/, file);
  for (const file of [
    "app/(public)/administracija/kategorije-djelatnosti/page.tsx",
    "app/(public)/administracija/tacke-na-mapi/page.tsx",
    "components/admin/BusinessCategory.tsx",
    "components/admin/MapPoints.tsx",
  ])
    assert.match(read(file), /adminSectionPath\("businesses"\)/, file);
  for (const file of ["lokacije", "uvoz-prijava"])
    assert.match(
      read(`app/(public)/administracija/${file}/page.tsx`),
      /const back = businessesBack;/,
    );
  // As drawn on "Računar": Pretprijave under Alati, Istaknute under Djelatnosti, Sponzorisano
  // under Članarine i brojke, and each page goes back to that group.
  assert.match(
    read("app/(public)/administracija/pretprijave/page.tsx"),
    /const back = systemBack;/,
  );
  assert.match(read("components/admin/HomeFeaturedAdmin.tsx"), /adminSectionPath\("businesses"\)/);
  assert.match(
    read("components/admin/SponsoredBannersAdmin.tsx"),
    /adminSectionPath\("memberships"\)/,
  );
});

test("tool pages light up their administration menu item; home and editors draw their own", () => {
  assert.equal(adminToolMenuItem("/administracija"), null);
  assert.equal(adminToolMenuItem("/administracija/naslovna"), null);
  assert.equal(adminToolMenuItem("/sadrzaj/izgled"), null);
  assert.equal(adminToolMenuItem("/sadrzaj/izgled/pregled"), null);
  assert.equal(adminToolMenuItem("/administracija/opomene/nova"), "rules");
  assert.equal(adminToolMenuItem("/administracija/inspektori/abc"), "rules");
  assert.equal(adminToolMenuItem("/administracija/uvoz-prijava"), "businesses");
  assert.equal(adminToolMenuItem("/administracija/otvaranje"), "system");
  assert.equal(adminToolMenuItem("/administracija/baner"), "content");
  assert.equal(adminToolMenuItem("/administracija/istaknute"), "businesses");
  assert.equal(adminToolMenuItem("/administracija/sponzorisano"), "numbers");
  assert.equal(adminToolMenuItem("/administracija/pretprijave"), "system");
  assert.equal(adminToolMenuItem("/sadrzaj"), "content");
  assert.equal(adminToolMenuItem("/sadrzaj/clanci"), "content");
  assert.equal(adminToolMenuItem("/administracija/nesto-novo"), "today");
  assert.equal(adminToolMenuItem("/nalog"), null);
});
