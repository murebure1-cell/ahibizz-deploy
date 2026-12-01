import assert from "node:assert/strict";
import test from "node:test";
import {
  type AdminSection,
  adminMenuItem,
  adminReturnPath,
  adminSection,
  adminSectionPath,
  contentPaths,
  readAdminNavigation,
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
  assert.equal(adminReturnPath("/administracija/otvaranje"), "/administracija/otvaranje");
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
  assert.equal(adminMenuItem("businessQueue"), "people");
  assert.equal(adminMenuItem("approvalQueue"), "people");
  assert.equal(adminMenuItem("reviews"), "content");
  assert.equal(adminMenuItem("today"), "today");
  assert.equal(adminMenuItem("alerts"), "alerts");
});
