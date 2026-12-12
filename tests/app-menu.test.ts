import assert from "node:assert/strict";
import test from "node:test";
import { type AppMenuGroup, appMenuGroups, languagePath } from "../src/lib/app-menu";
import { moderationPaths } from "../src/lib/moderation";

const browser = { installed: false, playEdition: false, supportAvailable: true };
const labels = (groups: AppMenuGroup[], id: string) =>
  groups.find((group) => group.id === id)?.rows.map((row) => row.label) ?? null;
const hrefs = (groups: AppMenuGroup[]) =>
  groups.flatMap((group) => group.rows.map((row) => row.href)).filter(Boolean);

test("a guest gets the language and the public places, and nothing of an account", () => {
  const groups = appMenuGroups("guest", browser);
  assert.deepEqual(
    groups.map((group) => group.id),
    ["app", "ahibizz", "help"],
  );
  assert.deepEqual(labels(groups, "app"), ["Jezik"]);
  assert.ok(hrefs(groups).includes(languagePath));
  assert.ok(!hrefs(groups).some((href) => href?.startsWith("/nalog")));
  assert.ok(!hrefs(groups).includes("/administracija"));
});

test("a member gets the account rows and the two ways to delete", () => {
  const groups = appMenuGroups("member", browser);
  assert.deepEqual(
    groups.map((group) => group.id),
    ["account", "ahibizz", "help", "delete"],
  );
  assert.deepEqual(labels(groups, "account"), ["Postavke", "Jezik", "Obavijesti"]);
  assert.deepEqual(labels(groups, "delete"), ["Brisanje djelatnosti", "Brisanje profila"]);
  assert.ok(!hrefs(groups).includes("/administracija"));
});

test("only the owner sees the way into administration", () => {
  const groups = appMenuGroups("owner", browser);
  assert.deepEqual(labels(groups, "admin"), ["Upravljanje platformom", "Odvojena administracija"]);
  assert.ok(hrefs(groups).includes("/administracija"));
});

test("only a marked personal account gets the inspection row in the mobile menu", () => {
  const inspectionRows = (groups: AppMenuGroup[]) =>
    groups.flatMap((group) => group.rows).filter((row) => row.href === moderationPaths.inspection);
  assert.deepEqual(inspectionRows(appMenuGroups("member", { ...browser, inspector: true })), [
    { label: "Inspekcija", icon: "shield", href: moderationPaths.inspection },
  ]);
  assert.deepEqual(inspectionRows(appMenuGroups("member", { ...browser, inspector: false })), []);
  assert.deepEqual(
    inspectionRows(appMenuGroups("owner", { ...browser, administration: true, inspector: true })),
    [],
  );
});

test("on the web every row of a member's menu leads somewhere", () => {
  const rows = appMenuGroups("member", browser).flatMap((group) => group.rows);
  assert.deepEqual(
    rows.filter((row) => row.href === undefined).map((row) => row.label),
    [],
  );
});

test("Ahi zajednica opens its page on the web and leads nowhere in the Play edition", () => {
  const row = (playEdition: boolean) =>
    appMenuGroups("guest", { ...browser, playEdition })
      .flatMap((group) => group.rows)
      .find((item) => item.label === "AHI zajednica");
  assert.equal(row(false)?.href, "/zajednica");
  assert.equal(row(true)?.href, undefined);
});

test("Ahi investment opens its screen on the web and leads nowhere in the Play edition", () => {
  const row = (playEdition: boolean) =>
    appMenuGroups("guest", { ...browser, playEdition })
      .flatMap((group) => group.rows)
      .find((item) => item.label === "AHI Investment");
  assert.equal(row(false)?.href, "/ahi-investment");
  assert.equal(row(true)?.href, undefined);
  // Nothing in the Play edition's menu leads to the web page or to the screen before it.
  for (const access of ["guest", "member", "owner"] as const)
    assert.ok(
      !hrefs(appMenuGroups(access, { ...browser, playEdition: true })).some((href) =>
        /investment/.test(href ?? ""),
      ),
    );
});

test("donating and installing follow the edition and the device", () => {
  const help = (options: typeof browser) => labels(appMenuGroups("guest", options), "help") ?? [];
  assert.ok(help(browser).includes("Doniraj"));
  assert.ok(help(browser).includes("Instaliraj aplikaciju"));
  assert.ok(!help({ ...browser, installed: true }).includes("Instaliraj aplikaciju"));
  assert.ok(!help({ ...browser, supportAvailable: false }).includes("Doniraj"));
  // The Play edition offers neither: the store installs it and payments are not part of it.
  const play = help({ ...browser, playEdition: true });
  assert.ok(!play.includes("Doniraj") && !play.includes("Instaliraj aplikaciju"));
});

test("every place is listed once", () => {
  for (const access of ["guest", "member", "owner"] as const) {
    const all = hrefs(appMenuGroups(access, browser));
    // Deleting a business starts in the list of businesses, which the profile also opens.
    assert.equal(new Set(all).size, all.length, access);
  }
});

test("the administration account gets no personal rows and no deleting", () => {
  const groups = appMenuGroups("owner", { ...browser, administration: true });
  assert.deepEqual(
    groups.map((group) => group.id),
    ["account", "ahibizz", "admin", "help"],
  );
  assert.deepEqual(labels(groups, "account"), ["Postavke", "Jezik"]);
  assert.ok(hrefs(groups).includes("/administracija"));
  for (const href of ["/nalog?odjeljak=sacuvani", "/brisanje-naloga", "/nalog/obavijesti"])
    assert.ok(!hrefs(groups).includes(href), href);
  // The mark is read only for a signed-in account; a member's and the founder's menus are as before.
  assert.deepEqual(
    appMenuGroups("guest", { ...browser, administration: true }).map((group) => group.id),
    ["app", "ahibizz", "help"],
  );
  assert.deepEqual(
    appMenuGroups("owner", browser).map((group) => group.id),
    ["account", "ahibizz", "admin", "help", "delete"],
  );
});

test("the business owner's Meni puts the owner's places first, Reel publishing among them", () => {
  const groups = appMenuGroups("member", { ...browser, host: true });
  assert.deepEqual(
    groups.map((group) => group.id),
    ["host", "account", "help"],
  );
  assert.deepEqual(
    groups[0]?.rows.map((row) => row.href),
    [
      "/nalog?odjeljak=djelatnosti",
      "/nalog?odjeljak=djelatnosti&novo=1",
      "/nalog/analitika",
      "/nalog/reels",
      undefined,
      "/nalog/marketing",
      "/nalog/pozovi",
    ],
  );
  assert.deepEqual(labels(groups, "account"), ["Postavke naloga", "Jezik i izgled"]);
  assert.ok(!groups.some((group) => group.id === "ahibizz" || group.id === "delete"));
  // A guest and the administration account have no owner's mode.
  for (const groupsWithout of [
    appMenuGroups("guest", { ...browser, host: true }),
    appMenuGroups("owner", { ...browser, host: true, administration: true }),
    appMenuGroups("member", browser),
  ])
    assert.ok(!groupsWithout.some((group) => group.id === "host"));
});

test("the owner's Meni leads to sponsored placement, the credits and the card only when they exist", () => {
  const off = appMenuGroups("member", { ...browser, host: true });
  const sponsored = off[0]?.rows.find((row) => row.label === "Sponzorisano");
  assert.equal(sponsored?.href, undefined);
  assert.ok(!hrefs(off).includes("/naplata/krediti"));
  assert.ok(!hrefs(off).includes("/nalog/kartica"));
  const on = appMenuGroups("owner", {
    ...browser,
    host: true,
    sponsored: true,
    memberCard: true,
    inspector: true,
  });
  assert.deepEqual(
    on.map((group) => group.id),
    ["host", "account", "admin", "help"],
  );
  assert.deepEqual(labels(on, "host")?.slice(4, 6), ["Sponzorisano", "Ahi krediti"]);
  assert.ok(hrefs(on).includes("/naplata/sponzorisano"));
  assert.ok(hrefs(on).includes("/naplata/krediti"));
  assert.deepEqual(labels(on, "account"), [
    "Postavke naloga",
    "Moja članska kartica",
    "Jezik i izgled",
    "Inspekcija",
  ]);
  const all = hrefs(on);
  assert.equal(new Set(all).size, all.length);
});
