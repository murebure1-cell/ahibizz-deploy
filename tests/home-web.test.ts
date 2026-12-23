import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import type { AccountOverviewFacts } from "../src/lib/account-overview";
import { readBusinessDetails } from "../src/lib/business-details";
import { homeDayLine, upcomingDay } from "../src/lib/display-date";
import { matchHelpTopic } from "../src/lib/help-center";
import { askDot, dotLook, dotSuggestions } from "../src/lib/home-dot";
import {
  ahiCards,
  appointmentStart,
  categoryTotalText,
  featuredBlock,
  forYouCards,
  greetingName,
  homeLine,
  homeWebCategoryTiles,
  homeWebMemberSections,
  homeWebTileCount,
  hoursLine,
  invitationLink,
  isNewBusiness,
  mainCategoryOrder,
  nearbySketch,
  newestLayout,
  reelAge,
  reelsLayout,
  sketchBox,
  tileCountText,
} from "../src/lib/home-web";
import { catalog } from "../src/lib/i18n/catalog";
import { translator } from "../src/lib/i18n/translate-catalog";
import type { NextAppointment } from "../src/lib/next-appointment";
import { homePersonFactsSql } from "../src/server/home-web";

const bs = translator("bs");
const en = translator("en");
// Thursday 3 December 2026, 10:00 in Sarajevo.
const now = new Date("2026-12-03T09:00:00Z");

const overview = (facts: Partial<AccountOverviewFacts> = {}): AccountOverviewFacts => ({
  accountId: "amra",
  joinedAt: "2026-11-20T10:00:00.000Z",
  businesses: 0,
  businessList: [],
  package: "basic",
  businessLimit: 1,
  unreadThreads: 0,
  promotedBusinesses: 0,
  nextAppointment: null,
  ...facts,
});
const input = (facts: Partial<AccountOverviewFacts> = {}, rest = {}) => ({
  overview: overview(facts),
  upcoming: 0,
  weekViews: 0,
  latestUnread: null,
  reels: null,
  playEdition: false,
  now,
  locale: "bs" as const,
  ...rest,
});
const card = (cards: ReturnType<typeof forYouCards>, id: string) => {
  const found = cards.find((item) => item.id === id);
  assert.ok(found, id);
  return found;
};
const text = (parts: Parameters<typeof homeLine>[0]) => homeLine(parts, bs);

test("the category grid orders by businesses, then by the approved main order, with „Još nema djelatnosti“", () => {
  const names = [
    "Ugostiteljski objekti",
    "Ljepota i njega",
    "Zdravstvo",
    "Mesnice",
    "Namirnice",
    "Sve za dom",
    "Servisi",
    "Auto-moto servisi",
    "Smještaj",
    "IT i marketing",
    "Islamske potrebe",
    "Čišćenje i održavanje",
  ];
  const categories = [
    ...names.map((name, index) => ({ id: `c${index}`, name, parentId: null })),
    { id: "sub", name: "Berberin", parentId: "c1" },
  ];
  const counts = new Map([
    ["c6", 3], // Servisi: not in the approved order, but it has the most
    ["c3", 2], // Mesnice
    ["c0", 2], // Ugostiteljski objekti: same count, earlier in the approved order than Mesnice
    ["sub", 40], // a subcategory never becomes a tile
  ]);
  const { tiles, total } = homeWebCategoryTiles(categories, counts, "Sarajevo");
  assert.equal(total, names.length);
  assert.equal(tiles.length, homeWebTileCount);
  assert.deepEqual(
    tiles.map((tile) => [tile.label, tile.count, tile.first]),
    [
      ["Servisi", 3, false],
      ["Ugostiteljski objekti", 2, false],
      ["Mesnice", 2, false],
      // Then the empty main categories, in the order the owner approved for the landing page.
      ["Ljepota i njega", 0, true],
      ["Zdravstvo", 0, true],
      ["Namirnice", 0, true],
      ["Auto-moto servisi", 0, true],
      ["Smještaj", 0, true],
      ["IT i marketing", 0, true],
    ],
  );
  assert.ok(mainCategoryOrder.indexOf("Ljepota i njega") < mainCategoryOrder.indexOf("Zdravstvo"));
  assert.equal(text([tileCountText({ count: 0 })]), "Još nema djelatnosti");
  assert.equal(text([tileCountText({ count: 1 })]), "1 djelatnost");
  assert.equal(text([tileCountText({ count: 2 })]), "2 djelatnosti");
  assert.equal(text([categoryTotalText(22)]), "22 kategorije");
  assert.equal(text([categoryTotalText(25)]), "25 kategorija");
  const href = new URL(tiles[0]?.href ?? "", "https://ahibizz.example");
  assert.equal(href.searchParams.get("mjesto"), "Sarajevo");
  // Without counts nothing is guessed: no tiles at all.
  assert.deepEqual(homeWebCategoryTiles(categories, null), { tiles: [], total: 0 });
});

test("Istaknuto is the administration's choice, and the free slot only fills a free place", () => {
  const a = { id: "a" };
  const b = { id: "b" };
  const c = { id: "c" };
  const slot = { business: { id: "s" }, time: "14:30", startsAt: "2026-12-03T13:30:00.000Z" };
  assert.deepEqual(featuredBlock([], null), { heading: null, layout: null, tiles: [] });
  assert.deepEqual(featuredBlock(null, null), { heading: null, layout: null, tiles: [] });
  const one = featuredBlock([a], null);
  assert.equal(one.layout, "single");
  assert.equal(one.heading, "featured");
  const withSlot = featuredBlock([a], slot);
  assert.deepEqual(
    withSlot.tiles.map((tile) => [tile.kind, tile.business.id]),
    [
      ["featured", "a"],
      ["slot", "s"],
    ],
  );
  assert.equal(withSlot.layout, "mosaic");
  // Three chosen fill the mosaic; the slot waits.
  const full = featuredBlock([a, b, c, { id: "d" }], slot);
  assert.deepEqual(
    full.tiles.map((tile) => tile.business.id),
    ["a", "b", "c"],
  );
  // A slot at a chosen business is not shown twice.
  assert.equal(featuredBlock([a], { ...slot, business: a }).tiles.length, 1);
  // Nothing chosen: the slot stands under its own heading, never as "Istaknuto".
  const alone = featuredBlock([], slot);
  assert.equal(alone.heading, "slot");
  assert.equal(alone.layout, "single");
});

test("the account kind controls Za tebe and publishing invitations without hiding public reels", () => {
  const withBusiness = input({
    businesses: 1,
    businessList: [{ id: "b1", title: "Ahi Media", status: "published" }],
  });
  const administration = homeWebMemberSections("administration", withBusiness, 2);
  assert.deepEqual(administration.cards, []);
  assert.equal(administration.showBusinessInvite, false);
  assert.equal(administration.reelBusiness, null);
  assert.deepEqual(administration.reelPlan, reelsLayout(2, false));

  const personal = homeWebMemberSections("personal", withBusiness, 2);
  assert.deepEqual(personal.cards, forYouCards(withBusiness));
  assert.equal(personal.showBusinessInvite, true);
  assert.equal(personal.reelBusiness, "Ahi Media");
  assert.equal(personal.reelPlan.invite, true);
  assert.equal(homeWebMemberSections("guest", null, 0).showBusinessInvite, true);
  assert.equal(homeWebMemberSections(null, withBusiness, 2).showBusinessInvite, false);
});

test("Za tebe gives the drawn empty states when there is nothing yet", () => {
  const cards = forYouCards(input());
  assert.deepEqual(
    cards.map((item) => item.id),
    ["appointments", "messages", "business", "membership"],
  );
  const appointments = card(cards, "appointments");
  assert.equal(text(appointments.title), "Nemaš zakazanih termina");
  assert.equal(appointments.link.href, "/pretraga");
  const messages = card(cards, "messages");
  assert.equal(text(messages.title), "Nema novih poruka");
  assert.equal(messages.badge, null);
  const business = card(cards, "business");
  assert.equal(text(business.title), "Imaš djelatnost?");
  assert.match(business.link.href, /novo=1/);
  const membership = card(cards, "membership");
  assert.equal(text(membership.title), "Basic");
  assert.equal(text(membership.line), "Jedna djelatnost · prvih 12 mjeseci bez plaćanja");
  // No reminder, no e-mail and no count is promised where none is kept.
  for (const item of cards)
    assert.doesNotMatch(`${text(item.title)} ${text(item.line)}`, /podsjet|mail|\d+ pregled/);
});

test("Za tebe shows only real states and real numbers", () => {
  const next: NextAppointment = {
    id: "10000000-0000-4000-8000-000000000001",
    kind: "service",
    status: "confirmed",
    name: "šišanje",
    businessTitle: "Berbernica Mujo",
    startsAt: "2026-12-04T09:30:00.000Z",
    endsAt: "2026-12-04T10:00:00.000Z",
    timezone: "Europe/Sarajevo",
  };
  const cards = forYouCards(
    input(
      {
        nextAppointment: next,
        unreadThreads: 3,
        businesses: 1,
        businessList: [
          { id: "10000000-0000-4000-8000-000000000002", title: "Ahi Media", status: "published" },
        ],
      },
      {
        upcoming: 2,
        weekViews: 12,
        latestUnread: { title: "Studio Lejla", body: "Vidimo se u petak u 17h." },
      },
    ),
  );
  const appointments = card(cards, "appointments");
  assert.equal(text(appointments.title), "Sutra u 10:30 · šišanje");
  assert.equal(text(appointments.line), "Berbernica Mujo · Potvrđen");
  assert.equal(bs(appointments.link.text, appointments.link.vars), "Svi termini (2)");
  const messages = card(cards, "messages");
  assert.equal(text(messages.title), "3 nepročitana razgovora");
  assert.equal(text(messages.line), "Studio Lejla: „Vidimo se u petak u 17h.“");
  assert.equal(messages.badge, 3);
  const business = card(cards, "business");
  assert.equal(text(business.title), "Ahi Media");
  assert.equal(text(business.line), "Objavljena · 12 pregleda ove sedmice");
  // Without a counted view no number is shown; a business waiting for approval says so.
  const quiet = forYouCards(
    input({
      businesses: 1,
      businessList: [
        { id: "10000000-0000-4000-8000-000000000003", title: "Pekara", status: "pending" },
      ],
    }),
  );
  assert.equal(text(card(quiet, "business").line), "Čeka odobrenje");
  const unseen = forYouCards(
    input({
      businesses: 1,
      businessList: [
        { id: "10000000-0000-4000-8000-000000000003", title: "Pekara", status: "published" },
      ],
    }),
  );
  assert.equal(text(card(unseen, "business").line), "Objavljena");
  // Startup names its own limits: the real number of businesses and reels.
  const startup = forYouCards(
    input(
      {
        package: "startup",
        businessLimit: 3,
        businesses: 2,
        businessList: [
          { id: "10000000-0000-4000-8000-000000000004", title: "Ahi Media", status: "published" },
          { id: "10000000-0000-4000-8000-000000000005", title: "Ahi Print", status: "draft" },
        ],
      },
      {
        reels: {
          package: "startup",
          period: "week",
          limit: 3,
          used: 1,
          week: Array(7).fill("next"),
        },
      },
    ),
  );
  assert.equal(text(card(startup, "business").title), "2 djelatnosti");
  assert.equal(text(card(startup, "business").line), "Ahi Media i još 1");
  assert.equal(
    text(card(startup, "membership").line),
    "2 od 3 djelatnosti · 1 od 3 reela ove sedmice",
  );
  // The administration's account holds no package: no membership card.
  assert.equal(
    forYouCards(input({ package: null, businessLimit: null })).some(
      (item) => item.id === "membership",
    ),
    false,
  );
});

test("the Play edition leaves out the membership term and both AHI pages", () => {
  const play = card(forYouCards(input({}, { playEdition: true })), "membership");
  assert.equal(text(play.line), "Jedna djelatnost");
  assert.deepEqual(ahiCards(true), []);
  const web = ahiCards(false);
  assert.deepEqual(
    web.map((item) => item.href),
    ["/zajednica", "/investment"],
  );
  const config = readFileSync("next.config.ts", "utf8");
  for (const item of web) assert.match(config, new RegExp(`"${item.href}"`));
  const source = readFileSync("src/components/home/web/HomeWeb.tsx", "utf8");
  assert.match(source, /ahiCards\(IS_PLAY_EDITION\)/);
  assert.match(source, /playEdition: IS_PLAY_EDITION/);
});

const webFiles = () => {
  const folder = "src/components/home/web";
  return readdirSync(folder).map((name) => join(folder, name));
};

test("the home shows no price and nothing that implies charging", () => {
  const sources = [...webFiles(), "src/lib/home-web.ts", "src/lib/home-dot.ts"].map((file) =>
    readFileSync(file, "utf8"),
  );
  for (const source of sources) {
    assert.doesNotMatch(source, /packageMonthlyPrice|monthlyPrice|\bKM\b|\bBAM\b|naplat|plati\b/i);
    assert.doesNotMatch(source, /\d+[.,]\d{2}\s*(KM|BAM|€)/);
  }
  // The texts the home can show, in every language, carry no price.
  const homeTexts = Object.keys(catalog).filter((key) =>
    sources.some((source) => source.includes(JSON.stringify(key))),
  );
  assert.ok(homeTexts.length > 40);
  for (const key of homeTexts)
    for (const value of [key, ...Object.values(catalog[key] ?? {})])
      assert.doesNotMatch(value, /\d+[.,]\d{2}|\bKM\b|\bBAM\b|€|\$/, key);
});

test("the stylesheet takes colours and radii from the tokens only", () => {
  const css = readFileSync("src/components/home/web/web-home.module.css", "utf8");
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i);
  assert.doesNotMatch(css, /\brgba?\(|\bhsla?\(/i);
  for (const radius of css.matchAll(/border-radius:\s*([^;]+);/g))
    assert.match(radius[1] ?? "", /^(var\(--ui-radius-[a-z0-9]+\)|50%|inherit)$/, radius[1]);
  for (const easing of css.matchAll(/cubic-bezier/g))
    assert.fail(`literal curve at ${easing.index}`);
  // Gold only on the word Business.
  assert.equal((css.match(/gold/g) ?? []).length, 2);
});

test("the greeting names the person by the first name, the day in the app's own Bosnian", () => {
  assert.equal(greetingName("Amra Hadžić", "AhiBizz administracija"), "Amra");
  assert.equal(greetingName("  ", "AhiBizz administracija"), null);
  assert.equal(greetingName("AhiBizz administracija", "AhiBizz administracija"), null);
  assert.equal(homeDayLine(now, "bs"), "Četvrtak, 3. decembar");
  assert.equal(homeDayLine(new Date("2026-06-01T10:00:00Z"), "bs"), "Ponedjeljak, 1. juni");
  assert.match(homeDayLine(now, "en"), /Thursday/);
  assert.equal(upcomingDay("2026-12-03T15:00:00Z", now, "bs"), "Danas");
  assert.equal(upcomingDay("2026-12-04T15:00:00Z", now, "bs"), "Sutra");
  assert.equal(upcomingDay("2026-12-06T15:00:00Z", now, "bs"), "Nedjelja");
  assert.equal(upcomingDay("2026-12-12T15:00:00Z", now, "bs"), "12. 12.");
  assert.equal(upcomingDay("2027-01-12T15:00:00Z", now, "bs"), "12. 1. 2027.");
  assert.equal(upcomingDay("2026-12-04T15:00:00Z", now, "en"), "Tomorrow");
  const stay: NextAppointment = {
    id: "10000000-0000-4000-8000-000000000006",
    kind: "stay",
    status: "requested",
    name: "Apartman 3",
    businessTitle: "Panonika",
    startsAt: "2026-12-05",
    endsAt: "2026-12-07",
    timezone: "Europe/Sarajevo",
  };
  assert.equal(text([appointmentStart(stay, now, "bs")]), "Subota");
});

test("Dot answers only with the help centre's own topics and says when it does not know", () => {
  for (const suggestion of dotSuggestions) {
    assert.equal(matchHelpTopic(suggestion.label), suggestion.topic, suggestion.label);
    assert.ok(catalog[suggestion.label], suggestion.label);
  }
  assert.deepEqual(askDot("  kako da zakažem šišanje za subotu  "), {
    kind: "topic",
    topic: "rezervacije",
    question: "kako da zakažem šišanje za subotu",
  });
  assert.deepEqual(askDot("koliko je sati u Tokiju"), {
    kind: "unknown",
    question: "koliko je sati u Tokiju",
  });
  assert.equal(askDot("   "), null);
  const left = dotLook(0);
  const right = dotLook(80);
  assert.ok(left.x < 0 && right.x > 0 && right.x <= 8);
  // The answer shown is the help centre's text, never one written for the home.
  const source = readFileSync("src/components/home/web/HomeAskDot.tsx", "utf8");
  assert.match(source, /helpTopicContent\(/);
  assert.match(source, /helpLinks\(/);
});

test("Reels invite only an owner, and only while reels are few", () => {
  assert.deepEqual(reelsLayout(1, true), { shown: 1, invite: true, inviteSpan: 4, visible: true });
  assert.deepEqual(reelsLayout(0, false), {
    shown: 0,
    invite: false,
    inviteSpan: 0,
    visible: false,
  });
  assert.deepEqual(reelsLayout(2, false), {
    shown: 2,
    invite: false,
    inviteSpan: 0,
    visible: true,
  });
  assert.deepEqual(reelsLayout(7, true), { shown: 5, invite: false, inviteSpan: 0, visible: true });
  assert.equal(reelsLayout(4, true).invite, false);
  assert.equal(text([reelAge("2026-12-03T06:00:00Z", now) ?? { raw: "" }]), "prije 3 h");
  assert.equal(text([reelAge("2026-12-03T08:40:00Z", now) ?? { raw: "" }]), "upravo");
  assert.equal(reelAge(null, now), null);
});

test("Novo marks only this week's businesses and the invitation shares registration", () => {
  assert.equal(isNewBusiness("2026-11-30T10:00:00Z", now), true);
  assert.equal(isNewBusiness("2026-11-20T10:00:00Z", now), false);
  assert.equal(isNewBusiness(null, now), false);
  assert.equal(newestLayout(2), "young");
  assert.equal(newestLayout(3), "young");
  assert.equal(newestLayout(4), "grown");
  assert.equal(invitationLink("https://ahibizz.com/"), "https://ahibizz.com/registracija");
  const share = readFileSync("src/components/home/web/HomeInviteShare.tsx", "utf8");
  assert.match(share, /navigator\.share/);
  assert.match(share, /clipboard\.writeText/);
  assert.doesNotMatch(share, /fetch\(|mailto:/);
});

test("the map's stand-in always shows every number inside its box, never an empty strip", () => {
  const point = { latitude: 43.8563, longitude: 18.4131 };
  const rows = [
    { id: "a", latitude: 43.86, longitude: 18.42 },
    { id: "b", latitude: 43.85, longitude: 18.4 },
    { id: "c", latitude: null, longitude: null },
  ];
  const sketch = nearbySketch(rows, point);
  assert.deepEqual(sketch.you, { x: sketchBox.width / 2, y: sketchBox.height / 2 });
  assert.deepEqual(
    sketch.pins.map((pin) => pin.number),
    [1, 2],
  );
  // The fixture's businesses share one point: they still stand apart, inside the box.
  const same = nearbySketch(
    ["a", "b", "c"].map((id) => ({ id, latitude: 43.85, longitude: 18.4 })),
    null,
  );
  assert.equal(same.you, null);
  assert.equal(same.pins.length, 3);
  for (const pin of [...sketch.pins, ...same.pins]) {
    assert.ok(pin.x >= 24 && pin.x <= sketchBox.width - 24, `x ${pin.x}`);
    assert.ok(pin.y >= 24 && pin.y <= sketchBox.height - 24, `y ${pin.y}`);
  }
  const spots = new Set(same.pins.map((pin) => `${pin.x},${pin.y}`));
  assert.equal(spots.size, 3);
  assert.deepEqual(nearbySketch([], null), { you: null, pins: [] });
  // The stand-in is scaled whole into its place ("meet"); a cut ("slice") hid the pins before.
  const nearby = readFileSync("src/components/home/web/HomeWebNearby.tsx", "utf8");
  assert.match(nearby, /preserveAspectRatio="xMidYMid meet"/);
  assert.doesNotMatch(nearby, /preserveAspectRatio="[^"]*slice/);
});

test("the hours line says only what the hours say", () => {
  const week = (windows: [number, number][]) =>
    readBusinessDetails({
      timezone: "Europe/Sarajevo",
      hours: Array.from({ length: 7 }, (_, index) => ({
        weekday: index + 1,
        windows: windows.map(([startMinute, endMinute]) => ({ startMinute, endMinute })),
      })),
      amenities: [],
    });
  assert.equal(text([hoursLine(week([[540, 1380]]), now) ?? { raw: "" }]), "Svaki dan 09:00–23:00");
  const weekdays = readBusinessDetails({
    timezone: "Europe/Sarajevo",
    hours: Array.from({ length: 7 }, (_, index) => ({
      weekday: index + 1,
      windows: index < 5 ? [{ startMinute: 480, endMinute: 960 }] : [],
    })),
    amenities: [],
  });
  assert.equal(text([hoursLine(weekdays, now) ?? { raw: "" }]), "Danas 08:00–16:00");
  assert.equal(
    text([hoursLine(weekdays, new Date("2026-12-06T10:00:00Z")) ?? { raw: "" }]),
    "Danas zatvoreno",
  );
  // A break is cut out of its days; a day off this week is not promised as open.
  const daily = week([[540, 1020]]);
  const lunch = [
    { weekdays: [1, 2, 3, 4, 5, 6, 7], name: "Ručak", startMinute: 720, endMinute: 780 },
  ];
  assert.equal(
    text([hoursLine({ ...daily, breaks: lunch }, now) ?? { raw: "" }]),
    "Svaki dan 09:00–12:00, 13:00–17:00",
  );
  const off = (from: string, to: string) => ({ ...daily, closures: [{ name: "Odmor", from, to }] });
  const friday = new Date("2026-12-04T10:00:00Z");
  const line = (details: ReturnType<typeof off>) =>
    text([hoursLine(details, friday) ?? { raw: "" }]);
  assert.equal(line(off("2026-12-04", "2026-12-04")), "Danas zatvoreno");
  assert.equal(line(off("2026-12-06", "2026-12-07")), "Danas 09:00–17:00");
  assert.equal(line(off("2027-01-01", "2027-01-05")), "Svaki dan 09:00–17:00");
  assert.equal(hoursLine(null, now), null);
  assert.equal(en("Danas {hours}", { hours: "08:00–16:00" }), "Today 08:00–16:00");
});

test("the person's own facts are read under the rules the account already uses", () => {
  assert.match(homePersonFactsSql, /u\.account_kind AS kind/);
  // The appointment count follows "Moji termini"; the week starts on Monday in Sarajevo.
  assert.equal(
    (homePersonFactsSql.match(/status IN \('requested','confirmed'\)/g) ?? []).length,
    3,
  );
  assert.match(
    homePersonFactsSql,
    /date_trunc\('week', clock_timestamp\(\) AT TIME ZONE 'Europe\/Sarajevo'\)/,
  );
  assert.match(homePersonFactsSql, /business_view_day/);
  const server = readFileSync("src/components/home/web/HomeWeb.tsx", "utf8");
  // Every read of the web home is awaited together, never one after another.
  assert.match(server, /await Promise\.all\(\[/);
});
