import assert from "node:assert/strict";
import test from "node:test";
import {
  type HeaderMenuGroup,
  headerCurrentDestination,
  headerMenuGroups,
} from "../src/lib/header-navigation";

const browser = { installed: false, playEdition: false, supportAvailable: true };
const ids = (groups: HeaderMenuGroup[]) => groups.map((group) => group.id);
const hrefs = (groups: HeaderMenuGroup[], id?: string) =>
  groups
    .filter((group) => id === undefined || group.id === id)
    .flatMap((group) => group.items.map((item) => item.href));

test("the computer's profile menu: a guest signs in, a member keeps AhiBizz's places and help", () => {
  const guest = headerMenuGroups("guest", browser);
  assert.deepEqual(ids(guest), ["access", "explore", "help"]);
  assert.deepEqual(hrefs(guest, "access"), ["/prijava", "/registracija"]);
  assert.deepEqual(hrefs(guest, "explore"), ["/mapa", "/ljudi", "/reels", "/blog"]);
  // An account that could not be read yet gets the public places, never sign-in or personal ones.
  assert.deepEqual(ids(headerMenuGroups("unknown", browser)), ["explore", "help"]);
  for (const access of ["member", "owner"] as const) {
    const groups = headerMenuGroups(access, browser);
    assert.deepEqual(hrefs(groups, "explore"), ["/mapa", "/ljudi", "/reels", "/blog"]);
    assert.ok(!hrefs(groups).includes("/prijava"), access);
  }
  assert.ok(!hrefs(headerMenuGroups("member", browser)).includes("/administracija"));
  assert.deepEqual(hrefs(headerMenuGroups("owner", browser), "administration"), [
    "/administracija",
  ]);
});

test("the profile menu repeats nothing the header or the bar carries", () => {
  // Istraži is the logo and the search pill, the account's places are its own rows
  // (AccountQuickMenu) and notifications are the bell (docs/DEFINICIJA.md, part 8).
  for (const access of ["guest", "unknown", "member", "owner"] as const)
    for (const mode of ["user", "host"] as const) {
      const all = hrefs(headerMenuGroups(access, { ...browser, mode }));
      for (const href of ["/pocetna", "/pretraga", "/nalog", "/nalog?odjeljak=poruke"])
        assert.ok(!all.includes(href), `${access} ${mode} ${href}`);
      assert.ok(!all.some((href) => href.startsWith("/nalog/obavijesti")), access);
      assert.equal(new Set(all).size, all.length, `${access} ${mode}: one place per item`);
    }
});

test("in the business owner's mode the places of AhiBizz stay with the customer", () => {
  assert.ok(!ids(headerMenuGroups("member", { ...browser, mode: "host" })).includes("explore"));
  // A guest has no owner's mode.
  assert.ok(ids(headerMenuGroups("guest", { ...browser, mode: "host" })).includes("explore"));
});

test("Play menu hides external billing and installation while retaining privacy", () => {
  for (const access of ["unknown", "guest", "member", "owner"] as const) {
    const all = hrefs(headerMenuGroups(access, { ...browser, playEdition: true }));
    assert.ok(all.includes("/privatnost"));
    assert.ok(
      all.every((href) => !["/oglasavanje", "/paketi", "/podrzi", "/instaliraj"].includes(href)),
    );
  }
  assert.ok(
    !hrefs(headerMenuGroups("member", { ...browser, installed: true })).includes("/instaliraj"),
  );
  assert.ok(
    !hrefs(headerMenuGroups("guest", { ...browser, supportAvailable: false })).includes("/podrzi"),
  );
});

test("header selection follows profiles, account subsections and back navigation", () => {
  for (const [path, search, selected] of [
    ["/nalog", "odjeljak=poruke&osoba=test", "/nalog?odjeljak=poruke"],
    ["/nalog", "odjeljak=poruke&odjeljak=postavke", "/nalog"],
    ["/nalog", "odjeljak=postavke", "/nalog?odjeljak=postavke"],
    ["/nalog", "odjeljak=pregled", "/nalog?odjeljak=pregled"],
    ["/ljudi/test", "", "/ljudi"],
    ["/djelatnosti/test", "", "/pretraga"],
    ["/administracija/uvoz-prijava", "", "/administracija"],
    ["/privatnost", "", "/privatnost"],
    // The directory home is one destination at both of its addresses.
    ["/", "", "/pocetna"],
    ["/pocetna", "", "/pocetna"],
  ] as const)
    assert.equal(headerCurrentDestination(path, new URLSearchParams(search)), selected);
});

test("the administration account's menu has the administration and no personal places", () => {
  const groups = headerMenuGroups("owner", { ...browser, administration: true });
  assert.deepEqual(hrefs(groups, "administration"), ["/administracija", "/sadrzaj"]);
  assert.ok(!hrefs(groups).some((href) => href.startsWith("/nalog")));
  // The mark only counts for the owner role; a member keeps everything.
  assert.deepEqual(
    headerMenuGroups("member", { ...browser, administration: true }),
    headerMenuGroups("member", browser),
  );
  // The administration account has no owner's mode either.
  assert.ok(
    ids(headerMenuGroups("owner", { ...browser, administration: true, mode: "host" })).includes(
      "explore",
    ),
  );
});
