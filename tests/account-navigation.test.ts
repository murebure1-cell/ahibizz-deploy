import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import test from "node:test";
import { type AccountMenuItem, accountMenu, accountPlace } from "../src/lib/account-navigation";

const app = join(import.meta.dirname, "../src/app/(public)");
const items = accountMenu.flatMap((group) => group.items);
function place(address: string): AccountMenuItem | null {
  const url = new URL(address, "https://ahibizz.test");
  return accountPlace(url.pathname, url.searchParams);
}
function pagesUnder(folder: string): string[] {
  return readdirSync(join(app, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.name === "page.tsx")
    .map((entry) => `/${relative(app, entry.parentPath).split(sep).join("/")}`);
}

test("the account menu has the drawn items in the drawn order, and each lights up at its own address", () => {
  assert.deepEqual(
    accountMenu.map((group) => [group.title, ...group.items.map((item) => item.label)]),
    [
      [undefined, "Pregled", "Poruke", "Termini i rezervacije"],
      ["Posao", "Moje djelatnosti", "Istakni se", "Statistika", "Članarina i krediti"],
      ["Lično", "Moj profil", "Sačuvano", "Prijatelji", "Postavke"],
    ],
  );
  for (const item of items) assert.equal(place(item.href), item.id, item.href);
});

test("every page of the member's own area stands under one item, in the account's frame", () => {
  const pages = ["nalog", "naplata", "sacuvane-pretrage", "blokirani-korisnici"].flatMap(
    (folder) => {
      // The frame comes from the folder's layout; the gate of a closed app stays its first step.
      assert.match(
        readFileSync(join(app, folder, "layout.tsx"), "utf8"),
        /await requireOpen\(\);\s*return <AccountLayout>\{children\}<\/AccountLayout>;/,
        folder,
      );
      return pagesUnder(folder);
    },
  );
  assert.ok(pages.length > 25);
  // The sign-in hand-off to the phone app is a whole screen of its own.
  assert.deepEqual(
    pages.filter((page) => place(page) === null),
    ["/nalog/aplikacija"],
  );
  assert.equal(place("/nalog/akcije/kasa?djelatnost=1"), "businesses");
  assert.equal(place("/naplata/krediti/povratak?narudzba=1"), "membership");
  assert.equal(place("/naplata/sponzorisano"), "promotion");
  assert.equal(place("/nalog/obavijesti"), "overview");
  assert.equal(place("/nalog/pitanja"), "messages");
  assert.equal(place("/nalog/obavijesti/postavke"), "settings");
});

test("a section keeps its item with everything its address adds; other pages have none", () => {
  assert.equal(place("/nalog?odjeljak=termini&prikaz=historija"), "appointments");
  assert.equal(place("/nalog?odjeljak=djelatnosti&novo=1"), "businesses");
  assert.equal(place("/nalog?odjeljak=poruke&osoba=person_1"), "messages");
  assert.equal(place("/nalog?odjeljak=pregled"), "overview");
  for (const other of ["/", "/pretraga", "/inspekcija", "/administracija", "/nalog/nepoznato"])
    assert.equal(place(other), null, other);
});
