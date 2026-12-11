import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fromInstalledApp, frontPage, homePath, homePlacePath } from "../src/lib/front-page";
import { userTabs } from "../src/lib/header-navigation";
import { translate } from "../src/lib/i18n/translate-catalog";
import {
  businessLimitText,
  chargingNotice,
  closedInvitation,
  closedNotice,
  communityPage,
  ecosystemPage,
  landingAbout,
  landingBot,
  landingCategories,
  landingClosing,
  landingCommunity,
  landingEnterprise,
  landingEntry,
  landingHero,
  landingInstall,
  landingMemberships,
  landingMenu,
  landingPaths,
  landingQuestions,
  landingQuestionsFor,
  landingSections,
  landingSisters,
  membershipInApp,
  reelsText,
} from "../src/lib/landing";
import { localNumber } from "../src/lib/number-format";
import { openBeforeOpening } from "../src/lib/opening";
import {
  enterpriseOffer,
  isPackageId,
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
  const parts = readdirSync(new URL("../src/components/landing/", import.meta.url)).filter((file) =>
    // The footer has its own rule below: its one link into the app stands only when open.
    /^(Landing(?!Footer)\w+|AhiPage)\.tsx$/.test(file),
  );
  assert.ok(parts.length >= 10, parts.join());
  for (const file of parts) {
    assert.doesNotMatch(source(file), /landingPaths\.enter/, file);
    for (const [, href] of source(file).matchAll(/href="(\/[^"#]*)/g))
      assert.equal(openBeforeOpening(href ?? ""), true, `${file}: ${href}`);
  }
  const footer = source("LandingFooter.tsx");
  for (const [line, href] of footer.matchAll(/^.*href="(\/[^"#]*).*$/gm))
    assert.ok(openBeforeOpening(href ?? "") || line.includes("!closed &&"), line);
  // The AHI pages in the footer are web only: the Play edition closes them.
  for (const line of footer
    .split("\n")
    .filter((text) => /landingPaths\.(ecosystem|community|investment)/.test(text)))
    assert.ok(line.includes("!IS_PLAY_EDITION"), line);
  // The heading, the closing call and the pages' links lead only to open addresses.
  for (const href of [
    ...landingCommunity.links.map((link) => link.href),
    landingPaths.signIn,
    landingPaths.register,
  ])
    assert.equal(openBeforeOpening(href), true, href);
  assert.equal(landingClosing.closedTitle, "Otvaramo uskoro.");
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
    "Radimo na aplikacijama za Play Store i App Store. Već sada možeš instalirati AhiBizz iz preglednika; kad otvorimo, radi kao aplikacija s početnog ekrana.",
  );
  assert.equal(
    landingQuestions.at(-1)?.answer,
    "Radimo na aplikacijama za Play Store i App Store. Do tada instaliraj AhiBizz iz preglednika: radi kao aplikacija, s početnog ekrana telefona ili računara.",
  );
  // The install card leads to a page that stays open while the app is closed, and names the
  // stores only as coming.
  assert.equal(openBeforeOpening(landingInstall.href), true);
  assert.deepEqual(landingInstall.stores, ["Google Play", "App Store"]);
  assert.equal(landingInstall.soon, "uskoro");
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
  // Istraži, the first tab of the bar every visitor sees, is the directory home.
  assert.equal(userTabs[0]?.id, "explore");
  assert.equal(userTabs[0]?.href, homePath);
});

test("the landing menu jumps within the landing page and leads back to it from the other pages", () => {
  const ids = Object.values(landingSections);
  assert.deepEqual(ids, ["sta-je-ahibizz", "mogucnosti", "za-vlasnike", "clanarine", "pitanja"]);
  assert.deepEqual(
    landingMenu(true).map((item) => item.href),
    [...ids.map((id) => `#${id}`), "/ekosistem", "/zajednica", "/investment"],
  );
  // The three AHI pages stand together under one "AHI" button.
  assert.deepEqual(
    landingMenu(true).map((item) => item.group ?? ""),
    ["", "", "", "", "", "ahi", "ahi", "ahi"],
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
  assert.equal(landingMenu(true, true).length, 8);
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

test("the package facts are the owner's terms, priced anew on 2026-11-30", () => {
  assert.deepEqual(
    packageIds.map((id) => [
      packageName(id),
      packageMonthlyPrice(id),
      packageFreeMonths(id),
      packageBusinessLimit(id),
      packageReels(id),
    ]),
    [
      ["Basic", 29.9, 12, 1, { count: 1, per: "week" }],
      ["Startup", 49.9, 0, 3, { count: 3, per: "week" }],
      ["Business", 89.9, 0, 10, { count: 1, per: "day" }],
    ],
  );
});

test("Enterprise is an offer by agreement, never a package an account holds", () => {
  assert.equal(enterpriseOffer.name, "Enterprise");
  assert.equal(isPackageId("enterprise"), false);
  assert.equal((packageIds as readonly string[]).includes("enterprise"), false);
  // "Javi nam se" opens the contact form, never a checkout.
  assert.equal(enterpriseOffer.contactHref, "/pomoc#kontakt");
  for (const line of [landingEnterprise.price, ...landingEnterprise.includes])
    assert.doesNotMatch(line, /KM|Halal|verifik/i);
  assert.match(translate("bs", landingEnterprise.frameNote), /nije oznaka provjere/);
});

test("a price is a number formatted for the reader, never part of a sentence", () => {
  const price = (locale: "bs" | "en" | "de" | "ar" | "tr") =>
    translate(locale, "{amount} KM", {
      amount: localNumber(locale, packageMonthlyPrice("basic"), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    });
  assert.equal(price("bs"), "29,90 KM");
  assert.equal(price("en"), "29.90 KM");
  assert.equal(price("de"), "29,90 KM");
  assert.equal(price("tr"), "29,90 KM");
  assert.match(price("ar"), /^29[.,٫]90 KM$/);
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
    "Naplata još nije uključena. Članarinu ti do tada uključuje administracija.",
  );
  assert.equal(membershipInApp, "Članarina se odmah vidi i u aplikaciji.");
  const paying = landingQuestions.find((item) => item.question === "Gdje plaćam članarinu?");
  assert.ok(paying?.answer.startsWith(chargingNotice.slice(0, -1)));
  // Nothing says where to pay while charging is off, nor calls the membership a package.
  for (const item of landingQuestions) {
    assert.doesNotMatch(item.answer, /na webu|plaćanje je/i);
    assert.doesNotMatch(`${item.question} ${item.answer}`, /paket/i);
  }
  const badge = landingQuestions.find((item) => /oznaku/.test(item.question));
  assert.equal(badge?.question, "Da li članarina daje oznaku provjere ili Halal oznaku?");
  assert.match(
    badge?.answer ?? "",
    /^Ne\. Članarina ne daje nikakvu oznaku provjere ni Halal oznaku\.$/,
  );
  assert.equal(landingQuestions.length, 6);
  assert.equal(landingQuestions.at(-1)?.question, "Kad stiže aplikacija za telefon?");
});

test("the landing menu and the page call the paid membership članarina, in the board's order", () => {
  assert.equal(
    landingMenu(true).find((item) => item.href === `#${landingSections.packages}`)?.label,
    "Članarine",
  );
  assert.equal(landingMemberships.title, "Jedna članarina za sve tvoje djelatnosti.");
  assert.equal(
    landingMemberships.note,
    "Cijene su u konvertibilnim markama (KM), mjesečno. Članarina ne donosi oznaku provjere ni Halal oznaku.",
  );
  const dir = new URL("../src/components/landing/", import.meta.url);
  for (const file of readdirSync(dir).filter((name) => /\.tsx?$/.test(name)))
    assert.doesNotMatch(readFileSync(new URL(file, dir), "utf8"), /paket/i, file);
  const page = readFileSync(new URL("LandingPage.tsx", dir), "utf8");
  // The fifth version's prototype ("Web i ulaz", owner 2026-12-11: "1:1"), top to bottom; the
  // editor's built order says the same (tests/landing-editor.test.ts).
  const order = [
    "<LandingHero",
    "<LandingAbout",
    "<LandingFeatures",
    "<LandingCategories",
    "<LandingWhy",
    "<LandingSisters",
    "<LandingSteps",
    "<LandingDot",
    "<LandingMemberships",
    "<LandingFaq",
    "<LandingCommunity",
    "<LandingClosing",
  ].map((part) => page.indexOf(part));
  assert.ok(
    order.every((at) => at > 0),
    String(order),
  );
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    order,
  );
  // AHI zajednica is not on the Play edition's page.
  assert.match(page, /!IS_PLAY_EDITION && <LandingCommunity/);
});

test("the landing page says what AhiBizz promotes, that anyone can use it, and nothing more", () => {
  const positioning =
    "AhiBizz isključivo promoviše djelatnosti muslimana i muslimanki, praktičara.";
  assert.ok(landingHero.lead.startsWith(positioning));
  assert.ok(landingHero.lead.endsWith("Koristiti ga može svako."));
  // "Šta je AhiBizz?" says the same in its own sentence (Dot's clip that repeated it is gone).
  assert.match(
    landingAbout.lead,
    /isključivo za djelatnosti muslimana i muslimanki – praktičara –/,
  );
  assert.ok(landingAbout.lead.endsWith("Koristiti je može svako."));
  assert.ok(landingQuestions[0]?.answer.startsWith(positioning));
  const said = JSON.stringify([
    landingHero,
    landingAbout,
    landingCategories,
    landingSisters,
    landingMemberships,
    landingCommunity,
    landingQuestions,
    landingClosing,
    landingEnterprise,
    landingBot,
  ]);
  // No money, profit or investment is promised; Dot names no financing or investor.
  assert.doesNotMatch(said, /profit|dobit|kamat|ulaganj|investitor|zarad|prinos|garan/i);
  assert.doesNotMatch(
    JSON.stringify(landingBot),
    /ulaganj|investitor|Murabaha|Mudaraba|Mušaraka|finansiranj/i,
  );
  // AHI zajednica names no fees, memberships or financing.
  assert.doesNotMatch(JSON.stringify(landingCommunity), /članarin|paket|finansir|novac|uplat/i);
  // The administration reviews a business; nothing says anyone's faith or practice is checked.
  assert.doesNotMatch(said, /provjer\w* (vjer|praktič)|(vjer|praktič)\w* (se )?provjer/i);
  // The card's back promises no chip: it is a QR code.
  assert.doesNotMatch(said, /Prisloni/i);
  // The AhiBizz set is gone from the landing page.
  const landing = readFileSync(new URL("../src/lib/landing.ts", import.meta.url), "utf8");
  assert.doesNotMatch(landing, /brand\/set|AhiBizz set/);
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
      ["AhiDot", "soon"],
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
