import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { type AppMenuGroup, appMenuGroups, languagePath, placeGroups } from "../src/lib/app-menu";

const browser = { installed: false, playEdition: false, supportAvailable: true };
const labels = (groups: AppMenuGroup[], id: string) =>
  groups.find((group) => group.id === id)?.rows.map((row) => row.label) ?? null;
const hrefs = (groups: AppMenuGroup[]) =>
  groups.flatMap((group) => group.rows.map((row) => row.href)).filter(Boolean);

test("the places outside the account stand in the drawn order", () => {
  const groups = placeGroups(browser);
  assert.deepEqual(
    groups.map((group) => [group.id, group.title]),
    [
      ["ahibizz", "AhiBizz"],
      ["help", "Pomoć i pravila"],
    ],
  );
  assert.deepEqual(labels(groups, "ahibizz"), [
    "Mapa svijeta",
    "Akcije",
    "Reels",
    "Blog",
    "AHI zajednica",
    "AHI Investment",
  ]);
  assert.deepEqual(labels(groups, "help"), [
    "Pomoć i kontakt",
    "O AhiBizzu",
    "Pravila zajednice",
    "Privatnost",
    "Instaliraj aplikaciju",
    "Doniraj",
  ]);
  // Ljudi is in the dock, and help and contact are one row.
  assert.ok(!hrefs(groups).includes("/ljudi"));
  assert.ok(!hrefs(groups).includes("/pomoc#kontakt"));
});

test("a guest's menu ends with the language and holds nothing of an account", () => {
  const groups = appMenuGroups("guest", browser);
  assert.deepEqual(
    groups.map((group) => group.id),
    ["ahibizz", "help", "appearance"],
  );
  assert.deepEqual(labels(groups, "appearance"), ["Jezik"]);
  assert.ok(hrefs(groups).includes(languagePath));
  assert.ok(!hrefs(groups).some((href) => href?.startsWith("/nalog")));
  assert.ok(!hrefs(groups).includes("/administracija"));
  assert.ok(!hrefs(groups).includes("/brisanje-naloga"));
});

test("the administration account's menu has no personal rows, no deleting and no Postavke", () => {
  const groups = appMenuGroups("administration", browser);
  assert.deepEqual(
    groups.map((group) => group.id),
    ["ahibizz", "help"],
  );
  for (const href of ["/nalog?odjeljak=postavke", "/brisanje-naloga", "/nalog/obavijesti"])
    assert.ok(!hrefs(groups).includes(href), href);
});

test("Ahi zajednica and Ahi investment open their pages on the web and nothing in Play", () => {
  const row = (playEdition: boolean, label: string) =>
    appMenuGroups("guest", { ...browser, playEdition })
      .flatMap((group) => group.rows)
      .find((item) => item.label === label);
  assert.equal(row(false, "AHI zajednica")?.href, "/zajednica");
  assert.equal(row(true, "AHI zajednica")?.href, undefined);
  assert.equal(row(false, "AHI Investment")?.href, "/ahi-investment");
  assert.equal(row(true, "AHI Investment")?.href, undefined);
  for (const access of ["guest", "administration"] as const)
    assert.ok(
      !hrefs(appMenuGroups(access, { ...browser, playEdition: true })).some((href) =>
        /investment/.test(href ?? ""),
      ),
    );
});

test("donating and installing follow the edition and the device", () => {
  const help = (options: typeof browser) => labels(placeGroups(options), "help") ?? [];
  assert.ok(help(browser).includes("Doniraj"));
  assert.ok(help(browser).includes("Instaliraj aplikaciju"));
  assert.ok(!help({ ...browser, installed: true }).includes("Instaliraj aplikaciju"));
  assert.ok(!help({ ...browser, supportAvailable: false }).includes("Doniraj"));
  const play = help({ ...browser, playEdition: true });
  assert.ok(!play.includes("Doniraj") && !play.includes("Instaliraj aplikaciju"));
});

test("every place is listed once", () => {
  for (const access of ["guest", "administration"] as const) {
    const all = hrefs(appMenuGroups(access, browser));
    assert.equal(new Set(all).size, all.length, access);
  }
});

test("a signed-in member is sent from the menu to Moj profil, after the opening gate", () => {
  const page = readFileSync("src/app/(public)/meni/page.tsx", "utf8");
  const body = page.slice(page.indexOf("export default async function MenuPage"));
  assert.match(body, /^export default async function MenuPage\(\) \{\s+await requireOpen\(\);/);
  assert.match(body, /if \(kind === "administration"\) account = /);
  assert.match(body, /if \(member\) redirect\("\/nalog"\);/);
  // The redirect is outside the try, whose catch would swallow it.
  assert.ok(body.indexOf('redirect("/nalog")') > body.indexOf("} catch {"));
});

test("Moj profil holds the member's groups in the drawn order, and the menu's rows only once", () => {
  const overview = readFileSync("src/components/account/AccountOverview.tsx", "utf8");
  const summary = overview.slice(overview.indexOf("export function AccountSummary"));
  const order = [
    'title={t("Moje djelatnosti")}',
    'title={t("Moj AhiBizz")}',
    'title={t("Poslovanje")}',
    'title={t("Članarina")}',
    'title={t("Uloge")}',
    "places.map(",
    'title={t("Nalog")}',
    'title={t("Odjava")}',
  ].map((text) => summary.indexOf(text));
  assert.ok(
    order.every((at, index) => at > 0 && (index === 0 || at > (order[index - 1] ?? 0))),
    String(order),
  );
  // Business rows only with a business; Poruke are in the dock and deleting is in Postavke.
  assert.match(summary, /\{hasBusiness && \(\s*<RowGroup title=\{t\("Poslovanje"\)\}>/);
  assert.doesNotMatch(summary, /title=\{t\("Poruke"\)\}/);
  assert.doesNotMatch(summary, /brisanje-naloga/);
  // The free months are said only when the account has them.
  assert.match(
    summary,
    /const freeBasic = facts\?\.package === "basic" && Boolean\(facts\.freeUntil\)/,
  );
  assert.match(summary, /sub=\{freeBasic \? t\("Besplatno 12 mjeseci uz Basic"\) : undefined\}/);
});

test("Postavke end with deleting the account alone, and sign-out is not there", () => {
  const settings = readFileSync("src/components/account/AccountSettings.tsx", "utf8");
  assert.doesNotMatch(settings, /onLogout|t\("Odjava"\)/);
  const privacy = settings.indexOf('<RowGroup title={t("Privatnost i sigurnost")}>');
  const deleting = settings.indexOf('title={t("Brisanje naloga")}');
  assert.ok(privacy > 0 && deleting > privacy);
  assert.ok(settings.lastIndexOf("<RowGroup") < deleting);
  // The order of the Play app: the look, the account with verification, notifications, privacy.
  const order = ["Izgled", "Račun", "Verifikacija profila", "Obavijesti", "Privatnost i sigurnost"];
  const places = order.map((text) => settings.indexOf(`{t("${text}")}`));
  assert.ok(places.every((place, index) => place > (places[index - 1] ?? 0)));
});
