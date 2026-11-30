import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fromInstalledApp, frontPage, homePath, homePlacePath } from "../src/lib/front-page";
import { headerDestinations } from "../src/lib/header-navigation";
import { translate } from "../src/lib/i18n/translate";
import {
  businessLimitText,
  chargingNotice,
  closedInvitation,
  closedNotice,
  communityPage,
  ecosystemPage,
  landingEntry,
  landingMenu,
  landingPaths,
  landingQuestions,
  landingQuestionsFor,
  landingSections,
  reelsText,
} from "../src/lib/landing";
import { localNumber } from "../src/lib/number-format";
import { openBeforeOpening } from "../src/lib/opening";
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

test("while the app is closed nobody gets the directory home at the front address", () => {
  const closed = { ...guest, closed: true };
  // A guest in a browser still sees the landing page.
  assert.equal(frontPage(closed), "landing");
  // Everyone who would have got the directory home is sent to "Uskoro otvaramo".
  assert.equal(frontPage({ ...closed, signedIn: true }), "opening");
  assert.equal(frontPage({ ...closed, installedApp: true }), "opening");
  assert.equal(frontPage({ ...closed, playEdition: true }), "opening");
  assert.equal(
    frontPage({ playEdition: true, installedApp: true, signedIn: true, closed: true }),
    "opening",
  );
  // The administration is not closed out: for it the page asks with `closed: false`.
  assert.equal(frontPage({ ...guest, signedIn: true, closed: false }), "home");
  assert.equal(frontPage({ ...guest, installedApp: true, signedIn: true, closed: false }), "home");
});

test("while the app is closed the landing pages lead to registration, never into the app", () => {
  assert.deepEqual(landingEntry(false), { href: "/pocetna", label: "Uđi u AhiBizz" });
  assert.deepEqual(landingEntry(false, true), { href: "/pocetna", label: "Uđi u AhiBizz" });
  assert.deepEqual(landingEntry(true), { href: "/registracija", label: "Registruj se" });
  // A signed-in person on the pages beside the landing page is shown where she stands.
  assert.deepEqual(landingEntry(true, true), { href: "/uskoro", label: "Uskoro otvaramo" });
  for (const signedIn of [false, true])
    assert.equal(openBeforeOpening(landingEntry(true, signedIn).href), true);
  // Every fixed address of the landing pages stays open, the way into the app apart.
  for (const [name, path] of Object.entries(landingPaths))
    assert.equal(openBeforeOpening(path), name !== "enter", name);
  assert.equal(closedNotice, "Otvaramo uskoro. Registruj se i javljamo ti emailom kad otvorimo.");
  assert.equal(closedInvitation, "Registruj se i javljamo ti emailom kad otvorimo.");
  // No landing component names a page of the app except where it is drawn only when open.
  const source = (file: string) =>
    readFileSync(new URL(`../src/components/landing/${file}`, import.meta.url), "utf8");
  for (const file of ["LandingPage.tsx", "LandingHeader.tsx", "LandingMenu.tsx", "AhiPage.tsx"]) {
    assert.doesNotMatch(source(file), /landingPaths\.enter/, file);
    for (const [, href] of source(file).matchAll(/href="(\/[^"#]*)/g))
      assert.equal(openBeforeOpening(href ?? ""), true, `${file}: ${href}`);
  }
  const footer = source("LandingFooter.tsx");
  for (const [line, href] of footer.matchAll(/^.*href="(\/[^"#]*).*$/gm))
    assert.ok(openBeforeOpening(href ?? "") || line.includes("!closed &&"), line);
});

test("while the app is closed the landing page does not say it works in the browser", () => {
  assert.equal(landingQuestionsFor(false), landingQuestions);
  const closed = landingQuestionsFor(true);
  assert.deepEqual(
    closed.map((item) => item.question),
    landingQuestions.map((item) => item.question),
  );
  assert.doesNotMatch(JSON.stringify(closed), /radi u pregledniku|radi danas/);
  assert.equal(
    closed.at(-1)?.answer,
    "Radimo na aplikaciji za Android i iPhone. Stiže nakon što otvorimo web.",
  );
  // The ecosystem's lead is the owner's definition of AHI, true open or closed.
  assert.equal(ecosystemPage.closedLead, undefined);
  assert.doesNotMatch(ecosystemPage.lead, /radi u pregledniku|radi danas/);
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
    [...ids.map((id) => `#${id}`), "/ekosistem", "/zajednica", "/investment"],
  );
  assert.deepEqual(
    landingMenu(false).map((item) => item.href),
    [...ids.map((id) => `/#${id}`), "/ekosistem", "/zajednica", "/investment"],
  );
});

test("the Play edition's landing menu names none of the web-only pages", async () => {
  // The header still stands over the open pages there while the app is closed; the three pages
  // are closed in that build, so nothing in it may lead to them.
  const ids = Object.values(landingSections);
  assert.deepEqual(
    landingMenu(false, false, true).map((item) => item.href),
    ids.map((id) => `/#${id}`),
  );
  assert.deepEqual(landingMenu(false, true, true), []);
  const { createNextConfig } = await import("../next.config");
  const routes = await createNextConfig("google-play").rewrites?.();
  const shut = routes && !Array.isArray(routes) ? (routes.beforeFiles ?? []) : [];
  for (const { href } of landingMenu(false, false, false).slice(ids.length))
    assert.ok(
      shut.some((route) => route.source === `${href}/:path*`),
      href,
    );
});

test("a signed-in visitor on the pages beside the landing page gets no links into it", () => {
  assert.deepEqual(
    landingMenu(false, true).map((item) => item.href),
    ["/ekosistem", "/zajednica", "/investment"],
  );
  // The landing page itself is only ever shown to a guest; its menu stays whole.
  assert.equal(landingMenu(true, true).length, 7);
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
  // Only AhiBizz works today. AHI Investment takes investors' applications (first phase, the
  // owner's decision of 2026-11-29) and says exactly that; the rest says "Uskoro".
  assert.deepEqual(
    ecosystemPage.parts.map((part) => [part.title, part.state]),
    [
      ["AhiBizz", "live"],
      ["Ahi zajednica", "soon"],
      ["Ahi Credits", "soon"],
      ["Ahi bot", "soon"],
      ["AHI Investment", "open"],
    ],
  );
  const investment = ecosystemPage.parts.find((part) => part.title === "AHI Investment");
  assert.equal(investment?.stateLabel, "Prijave investitora");
  assert.equal(
    investment?.text,
    "Investitori i poduzetnici iz AhiBizza, kroz sedam modela finansiranja.",
  );
  assert.deepEqual(investment?.link, { href: "/investment", label: "Pogledaj AHI Investment" });
  // "AHI zajednica" says what is planned, in exactly this sentence, and names no source of money.
  assert.equal(communityPage.models?.title, "Isti modeli, kroz zajednicu.");
  assert.equal(
    communityPage.models?.text,
    "AHI zajednica planira podržavati poduzetnike kroz iste modele kao AHI Investment. Način finansiranja objavljujemo kad bude pravno uređen.",
  );
  assert.equal(communityPage.models?.link.href, "/investment");
  assert.equal(ecosystemPage.models, undefined);
  const said = JSON.stringify([ecosystemPage, communityPage]);
  assert.doesNotMatch(said, /fond|fondacij|ulaganj|ulaž|investir|dobit|zarad|kamat/i);
  assert.doesNotMatch(said, /članarin|paket|pretplat|prinos|garan|povrat/i);
  // Each page leads to the other, and both to making an account or signing in only.
  assert.equal(ecosystemPage.other.href, "/zajednica");
  assert.equal(communityPage.other.href, "/ekosistem");
  assert.equal(communityPage.eyebrow, "Uskoro");
  assert.ok(communityPage.parts.every((part) => !part.link));
  // The pages beside the landing page are open while the app is closed, the new one too.
  assert.equal(landingPaths.investment, "/investment");
  assert.equal(openBeforeOpening(landingPaths.investment), true);
});

test("closing a Reel opened from the directory home returns to the directory home", () => {
  assert.equal(reelClosePath(null, "pocetna", undefined), homePath);
});
