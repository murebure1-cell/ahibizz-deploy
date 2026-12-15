import assert from "node:assert/strict";
import test from "node:test";
import { placeGroups } from "../src/lib/app-menu";
import { headerCurrentDestination, headerDestinations } from "../src/lib/header-navigation";

const browser = { installed: false, playEdition: false, supportAvailable: true };

test("guest menu contains public destinations and members can reach their inbox", () => {
  const guest = headerDestinations("guest", {});
  assert.deepEqual(
    guest.primary.map((item) => item.href),
    ["/pocetna", "/pretraga", "/ljudi"],
  );
  assert.deepEqual(
    guest.business.map((item) => item.href),
    [],
  );
  for (const access of ["member", "owner"] as const) {
    const { primary, business } = headerDestinations(access, {});
    assert.deepEqual(
      primary.map((item) => item.href),
      ["/pocetna", "/pretraga", "/ljudi", "/nalog", "/nalog?odjeljak=poruke"],
    );
    assert.deepEqual(
      business.map((item) => item.href),
      [],
    );
  }
  const unknown = headerDestinations("unknown", {});
  assert.ok(unknown.primary.some((item) => item.href === "/nalog"));
  assert.equal(
    unknown.primary.some((item) => item.href.includes("poruke")),
    false,
  );
});

test("Play menu hides external billing and installation while retaining privacy", () => {
  // The drop-down's places come from lib/app-menu.ts, as on "Moj profil".
  const places = (options: typeof browser) =>
    placeGroups(options).flatMap((group) => group.rows.map((row) => row.href));
  const play = places({ ...browser, playEdition: true });
  assert.ok(play.includes("/privatnost"));
  for (const access of ["unknown", "guest", "member", "owner"] as const) {
    const { primary, business } = headerDestinations(access, {});
    assert.deepEqual(business, []);
    assert.ok(
      [...primary.map((item) => item.href), ...play].every(
        (href) => !["/oglasavanje", "/paketi", "/podrzi", "/instaliraj"].includes(href ?? ""),
      ),
    );
  }
  assert.ok(!places({ ...browser, installed: true }).includes("/instaliraj"));
  assert.ok(!places({ ...browser, supportAvailable: false }).includes("/podrzi"));
  // The directory search has one name everywhere.
  assert.equal(headerDestinations("guest", {}).primary[1]?.label, "Djelatnosti");
});

test("header selection follows profiles, account subsections and back navigation", () => {
  for (const [path, search, selected] of [
    ["/nalog", "odjeljak=poruke&osoba=test", "/nalog?odjeljak=poruke"],
    ["/nalog", "odjeljak=poruke&odjeljak=postavke", "/nalog"],
    ["/nalog", "odjeljak=postavke", "/nalog?odjeljak=postavke"],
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

test("the administration account's menu has no inbox and no personal account", () => {
  const { primary } = headerDestinations("owner", { ...browser, administration: true });
  assert.deepEqual(
    primary.map((item) => item.href),
    ["/pocetna", "/pretraga", "/ljudi"],
  );
  // The mark only counts for the owner role; a member keeps everything.
  assert.deepEqual(
    headerDestinations("member", { ...browser, administration: true }).primary.map(
      (item) => item.href,
    ),
    ["/pocetna", "/pretraga", "/ljudi", "/nalog", "/nalog?odjeljak=poruke"],
  );
});
