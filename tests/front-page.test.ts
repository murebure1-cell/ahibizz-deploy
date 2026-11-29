import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fromInstalledApp, frontPage, homePath, homePlacePath } from "../src/lib/front-page";
import { headerDestinations } from "../src/lib/header-navigation";
import { translate } from "../src/lib/i18n/translate";
import {
  businessLimitText,
  chargingNotice,
  communityPage,
  ecosystemPage,
  landingMenu,
  landingPaths,
  landingQuestions,
  landingSections,
  reelsText,
} from "../src/lib/landing";
import { localNumber } from "../src/lib/number-format";
import {
  packageBusinessLimit,
  packageFreeMonths,
  packageIds,
  packageMonthlyPrice,
  packageName,
  packageReels,
} from "../src/lib/packages";
import { reelClosePath } from "../src/lib/reel-navigation";

const guest = { playEdition: false, installedApp: false, signedIn: false };

test("only a guest in a browser gets the landing page at the front address", () => {
  assert.equal(frontPage(guest), "landing");
  assert.equal(frontPage({ ...guest, signedIn: true }), "home");
  assert.equal(frontPage({ ...guest, installedApp: true }), "home");
  assert.equal(frontPage({ ...guest, playEdition: true }), "home");
  assert.equal(frontPage({ playEdition: true, installedApp: true, signedIn: true }), "home");
});

test("the installed app is known by its start address and by nothing else", () => {
  assert.equal(fromInstalledApp("pwa"), true);
  assert.equal(fromInstalledApp(["web", "pwa"]), true);
  for (const other of [
    undefined,
    null,
    "",
    "PWA",
    "pwa ",
    "web",
    [],
    ["web"],
    1,
    { source: "pwa" },
  ])
    assert.equal(fromInstalledApp(other), false);
});

test("the way into the app from the landing page, and the app's own Početna, is the directory home", () => {
  assert.equal(homePath, "/pocetna");
  assert.equal(landingPaths.enter, homePath);
  for (const access of ["guest", "unknown", "member", "owner"] as const)
    assert.equal(
      headerDestinations(access, { installed: false, playEdition: false, supportAvailable: true })
        .primary[0]?.href,
      homePath,
    );
});

test("the landing menu jumps within the landing page and leads back to it from the other pages", () => {
  const ids = Object.values(landingSections);
  assert.deepEqual(
    landingMenu(true).map((item) => item.href),
    [...ids.map((id) => `#${id}`), "/ekosistem", "/zajednica"],
  );
  assert.deepEqual(
    landingMenu(false).map((item) => item.href),
    [...ids.map((id) => `/#${id}`), "/ekosistem", "/zajednica"],
  );
});

test("a signed-in visitor on the pages beside the landing page gets no links into it", () => {
  assert.deepEqual(
    landingMenu(false, true).map((item) => item.href),
    ["/ekosistem", "/zajednica"],
  );
  // The landing page itself is only ever shown to a guest; its menu stays whole.
  assert.equal(landingMenu(true, true).length, 6);
});

test("the directory home's place picker stays in the directory home", () => {
  assert.equal(homePlacePath(), "/pocetna");
  assert.equal(homePlacePath("Sarajevo"), "/pocetna?mjesto=Sarajevo");
  assert.equal(homePlacePath("Novi Pazar"), "/pocetna?mjesto=Novi+Pazar");
  // "/" shows a guest the landing page, so nothing inside the app may lead there.
  for (const file of [
    "src/components/home/HomeNearby.tsx",
    "src/components/menu/AppMenu.tsx",
    "src/app/(public)/reels/page.tsx",
  ])
    assert.doesNotMatch(
      readFileSync(new URL(`../${file}`, import.meta.url), "utf8"),
      /"\/"|`\/\?/,
      file,
    );
});

test("the package facts are the owner's terms of 2026-11-25", () => {
  assert.deepEqual(
    packageIds.map((id) => [
      packageName(id),
      packageMonthlyPrice(id),
      packageFreeMonths(id),
      packageBusinessLimit(id),
      packageReels(id),
    ]),
    [
      ["Basic", 19.9, 12, 1, { count: 1, per: "week" }],
      ["Startup", 39.9, 0, 3, { count: 3, per: "week" }],
      ["Business", 79.9, 0, 10, { count: 1, per: "day" }],
    ],
  );
});

test("a price is a number formatted for the reader, never part of a sentence", () => {
  const price = (locale: "bs" | "en" | "de" | "ar" | "tr") =>
    translate(locale, "{amount} KM", {
      amount: localNumber(locale, packageMonthlyPrice("basic"), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    });
  assert.equal(price("bs"), "19,90 KM");
  assert.equal(price("en"), "19.90 KM");
  assert.equal(price("de"), "19,90 KM");
  assert.equal(price("tr"), "19,90 KM");
  assert.match(price("ar"), /^19[.,٫]90 KM$/);
});

test("limits and Reels read as drawn, with the number filled in", () => {
  const line = (text: string, count: number) => translate("bs", text, { count });
  assert.deepEqual(
    packageIds.map((id) => [
      line(businessLimitText(packageBusinessLimit(id)), packageBusinessLimit(id)),
      line(reelsText(packageReels(id)), packageReels(id).count),
    ]),
    [
      ["1 djelatnost", "1 reel sedmično"],
      ["Do 3 djelatnosti", "3 reelsa sedmično"],
      ["Do 10 djelatnosti", "1 reel dnevno"],
    ],
  );
  assert.equal(
    translate("en", reelsText({ count: 3, per: "week" }), { count: 3 }),
    "3 reels a week",
  );
  assert.equal(translate("en", reelsText({ count: 1, per: "day" }), { count: 1 }), "1 reel a day");
  assert.equal(line(reelsText({ count: 5, per: "day" }), 5), "5 reelova dnevno");
});

test("the landing page says charging is not switched on and promises no payment", () => {
  assert.equal(
    chargingNotice,
    "Naplata još nije uključena. Paket ti do tada uključuje administracija.",
  );
  const paying = landingQuestions.find((item) => item.question === "Gdje plaćam paket?");
  assert.equal(paying?.answer, chargingNotice);
  for (const item of landingQuestions) assert.doesNotMatch(item.answer, /na webu|odmah vidi/i);
});

test("the two pages beside the landing page promise nothing that does not exist", () => {
  // Only AhiBizz works today; every other part of the ecosystem says "Uskoro".
  assert.deepEqual(
    ecosystemPage.parts.map((part) => [part.title, part.state]),
    [
      ["AhiBizz", "live"],
      ["Ahi zajednica", "soon"],
      ["Ahi Credits", "soon"],
      ["Ahi bot", "soon"],
      ["Ahi investment", "soon"],
    ],
  );
  const investment = ecosystemPage.parts.find((part) => part.title === "Ahi investment");
  assert.equal(investment?.text, "Detalje objavljujemo kad budu spremni.");
  assert.equal(investment?.link, undefined);
  const said = JSON.stringify([ecosystemPage, communityPage]);
  assert.doesNotMatch(said, /fond|fondacij|ulaganj|ulaž|investir|dobit|zarad|kamat/i);
  // Each page leads to the other, and both to making an account or signing in only.
  assert.equal(ecosystemPage.other.href, "/zajednica");
  assert.equal(communityPage.other.href, "/ekosistem");
  assert.equal(communityPage.eyebrow, "Uskoro");
  assert.ok(communityPage.parts.every((part) => !part.link));
});

test("closing a Reel opened from the directory home returns to the directory home", () => {
  assert.equal(reelClosePath(null, "pocetna", undefined), homePath);
});
