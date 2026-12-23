import assert from "node:assert/strict";
import test from "node:test";
import {
  type AlertFacts,
  ageText,
  alertRules,
  attentionCount,
  buildAlerts,
  overPackage,
  readAdminAlerts,
  reelsOver,
} from "../src/lib/admin-alerts";
import { messageTemplates } from "../src/lib/admin-messages";
import { adminStorageKey, moveItem, readOrder, readSnoozed } from "../src/lib/admin-order";
import {
  csv,
  groupDigits,
  type MembershipRow,
  percentChange,
  readAdminDecisions,
  readAdminMemberships,
  readAdminOverview,
  readAdminStatistics,
  share,
  signedPercent,
  trailingAverage,
} from "../src/lib/admin-overview";
import { readStatisticsQuery } from "../src/server/admin-statistics";

const id = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
const overview = {
  accounts: { total: 120, thisWeek: 8 },
  businesses: { active: 40, thisMonth: 3 },
  views: { today: 310, yesterday: 0 },
  bookings: { week: 12, requested: 4 },
  positive: [
    {
      kind: "najposjeceniji",
      businessId: id,
      title: "Auto servis",
      ownerName: "Vlasnik",
      category: "Auto",
      city: null,
      value: 64,
      percent: null,
    },
  ],
  promotions: [],
};

test("the overview reader keeps unknown values null and refuses invented shapes", () => {
  const read = readAdminOverview(overview);
  assert.equal(read.positive[0]?.city, null);
  assert.equal(read.positive[0]?.percent, null);
  // There is no income tile: a payment figure is no part of the answer.
  assert.throws(() => readAdminOverview({ ...overview, income: 0 }));
  assert.throws(() => readAdminOverview({ ...overview, views: { today: -1, yesterday: 0 } }));
  assert.throws(() => readAdminOverview({ ...overview, views: { today: 1.5, yesterday: 0 } }));
  assert.throws(() => readAdminOverview({ ...overview, bookings: { week: 1, requested: 2 } }));
  assert.throws(() =>
    readAdminOverview({
      ...overview,
      positive: [{ ...overview.positive[0], kind: "rast", percent: null }],
    }),
  );
});

test("a figure without a comparison is null, never a made-up per cent", () => {
  assert.equal(percentChange(310, 0), null);
  assert.equal(percentChange(0, 0), null);
  assert.equal(percentChange(112, 100), 12);
  assert.equal(percentChange(93, 100), -7);
  assert.equal(share(5, 0), null);
  assert.equal(share(1, 3), 33);
  assert.equal(signedPercent(18), "+18 %");
  assert.equal(signedPercent(-7), "−7 %");
  assert.equal(groupDigits(2140), "2.140");
  assert.equal(groupDigits(1234567), "1.234.567");
  assert.equal(groupDigits(0), "0");
  assert.deepEqual(trailingAverage([7, 0, 7]), [7, 3.5, 14 / 3]);
});

test("the decision board reader requires an outcome only for what was decided", () => {
  const row = {
    kind: "nalog",
    id: "user_1",
    title: "Lejla",
    detail: "Registracija · email potvrđen",
    at: "2026-11-30T08:00:00.000Z",
    column: "novo",
    outcome: null,
    reason: null,
    readOnly: false,
    businessId: null,
    business: null,
  };
  assert.equal(readAdminDecisions({ rows: [row], open: 1, truncated: false }).rows.length, 1);
  assert.throws(() =>
    readAdminDecisions({ rows: [{ ...row, outcome: "odobreno" }], open: 1, truncated: false }),
  );
  assert.throws(() =>
    readAdminDecisions({ rows: [{ ...row, column: "rijeseno" }], open: 0, truncated: false }),
  );
  assert.throws(() => readAdminDecisions({ rows: [row], open: 0, truncated: false }));
  assert.throws(() =>
    readAdminDecisions({ rows: [{ ...row, kind: "verifikacija" }], open: 1, truncated: false }),
  );
  assert.throws(() =>
    readAdminDecisions({ rows: [{ ...row, column: "pregledam" }], open: 1, truncated: false }),
  );
});

const member: MembershipRow = {
  userId: "user_1",
  name: "Vlasnik",
  package: "basic",
  businesses: 1,
  businessTitles: ["Pekara"],
  limit: 1,
  unitsOver: 0,
  reelsThisWeek: 0,
  reelsToday: 0,
  lastChange: null,
};

test("a članarina row has no start, end or payment, and the founder has no limit", () => {
  const counts = { basic: 1, startup: 0, business: 0 };
  assert.equal(readAdminMemberships({ counts, rows: [member], truncated: false }).rows.length, 1);
  assert.throws(() =>
    readAdminMemberships({ counts, rows: [{ ...member, endsAt: "2026-12-05" }], truncated: false }),
  );
  assert.throws(() =>
    readAdminMemberships({ counts, rows: [{ ...member, package: null }], truncated: false }),
  );
  assert.equal(
    readAdminMemberships({
      counts,
      rows: [{ ...member, package: null, limit: null }],
      truncated: false,
    }).rows[0]?.limit,
    null,
  );
});

test("statistics have one bar per day of the period and only 7, 30 or 90 days", () => {
  const registrations = Array.from({ length: 7 }, (_, index) => ({
    day: `2026-11-${String(24 + index).padStart(2, "0")}`,
    count: index,
  }));
  const stats = {
    days: 7,
    from: "2026-11-24",
    to: "2026-11-30",
    registrations,
    registrationsPrevious: 0,
    top: [],
    searchByCity: [],
    categories: [],
    funnel: { views: 0, messageTouches: 0, bookings: 0 },
    packages: { basic: 0, startup: 0, business: 0 },
    hours: [{ weekday: 5, hour: 19, views: 3 }],
  };
  assert.equal(readAdminStatistics(stats).registrations.length, 7);
  assert.throws(() => readAdminStatistics({ ...stats, days: 14 }));
  assert.throws(() => readAdminStatistics({ ...stats, registrations: registrations.slice(1) }));
  assert.throws(() =>
    readAdminStatistics({ ...stats, hours: [{ weekday: 0, hour: 1, views: 1 }] }),
  );
  assert.throws(() => readAdminStatistics({ ...stats, searches: [] }));
  assert.deepEqual(readStatisticsQuery(new URLSearchParams("dani=90&izvoz=csv")), {
    days: 90,
    csv: true,
  });
  assert.deepEqual(readStatisticsQuery(new URLSearchParams("")), { days: 30, csv: false });
  for (const bad of ["dani=14", "dani=7&dani=30", "izvoz=pdf", "dani=7&grad=Zenica"])
    assert.equal(readStatisticsQuery(new URLSearchParams(bad)), null, bad);
});

const now = Date.parse("2026-11-30T10:00:00.000Z");
const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
const facts: AlertFacts = {
  problems: [],
  held: [],
  waiting: [
    { kind: "nalog", id: "a", title: "Novi nalog", since: hoursAgo(47) },
    { kind: "djelatnost", id: id, title: "Pekara", since: hoursAgo(50) },
    { kind: "prijava", id: "p", title: "Prijava recenzije", since: hoursAgo(25) },
    { kind: "reel", id: "r", title: "Reel", since: hoursAgo(100) },
  ],
  unconfirmed: [
    { id: "u1", name: "Nepotvrđen", since: hoursAgo(80) },
    { id: "u2", name: "Svjež", since: hoursAgo(10) },
  ],
  promotions: [
    {
      id,
      businessId: id,
      title: "Studio",
      ownerName: "Amina",
      kind: "home",
      endsAt: hoursAgo(-30),
      published: true,
    },
    {
      id: "2b4e28ba-2fa1-41d2-883f-0016d3cca427",
      businessId: id,
      title: "Daleko",
      ownerName: "Amina",
      kind: "category",
      endsAt: hoursAgo(-24 * 20),
      published: true,
    },
  ],
  missing: [
    {
      businessId: id,
      title: "Bez mape",
      ownerName: "Senad",
      hasPin: false,
      photos: 3,
      descriptionLength: 200,
      since: null,
    },
    {
      businessId: "3b4e28ba-2fa1-41d2-883f-0016d3cca427",
      title: "Kratko",
      ownerName: "Senad",
      hasPin: true,
      photos: 0,
      descriptionLength: 20,
      since: null,
    },
    {
      businessId: "4b4e28ba-2fa1-41d2-883f-0016d3cca427",
      title: "Potpuno",
      ownerName: "Senad",
      hasPin: true,
      photos: 2,
      descriptionLength: 300,
      since: null,
    },
  ],
  memberships: [
    member,
    { ...member, userId: "over", name: "Puno Reelsa", reelsThisWeek: 2 },
    {
      ...member,
      userId: "biz",
      name: "Business",
      package: "business",
      limit: 10,
      reelsThisWeek: 7,
      reelsToday: 1,
    },
    {
      ...member,
      userId: "founder",
      name: "Osnivač",
      package: null,
      limit: null,
      businesses: 30,
      reelsThisWeek: 20,
    },
  ],
  positive: [
    {
      kind: "najposjeceniji",
      businessId: id,
      title: "Auto",
      ownerName: "Adnan",
      category: "Auto",
      city: "Zenica",
      value: 64,
      percent: null,
    },
    {
      kind: "termini",
      businessId: id,
      title: "Lana",
      ownerName: "Lana",
      category: "Ljepota",
      city: null,
      value: 38,
      percent: null,
    },
  ],
};

test("alerts come only from recorded facts, with the drawn thresholds", () => {
  const alerts = buildAlerts(facts, now);
  const ids = alerts.map((item) => item.id);
  assert.equal(ids.includes("ceka:nalog:a"), false, "47 h is under two days");
  assert.equal(ids.includes(`ceka:djelatnost:${id}`), true);
  assert.equal(ids.includes("ceka:prijava:p"), true, "a report waits too long after a day");
  assert.equal(alerts.find((item) => item.id === "ceka:reel:r")?.urgent, true);
  assert.equal(ids.includes("email:u1"), true);
  assert.equal(ids.includes("email:u2"), false);
  assert.equal(ids.includes(`istice:${id}`), true);
  assert.equal(alerts.find((item) => item.id === `istice:${id}`)?.urgent, true);
  assert.equal(
    ids.includes("istice:2b4e28ba-2fa1-41d2-883f-0016d3cca427"),
    false,
    "20 days is beyond a week",
  );
  assert.equal(alerts.find((item) => item.id === `podaci:${id}`)?.template, "mapa");
  assert.equal(
    alerts.find((item) => item.id === "podaci:3b4e28ba-2fa1-41d2-883f-0016d3cca427")?.template,
    "dopuna",
  );
  assert.equal(ids.includes("podaci:4b4e28ba-2fa1-41d2-883f-0016d3cca427"), false);
  assert.equal(ids.includes("clanarina:over"), true);
  assert.equal(ids.includes("clanarina:biz"), false, "Business counts Reels per day");
  assert.equal(ids.includes("clanarina:founder"), false, "the founder holds no limit");
  assert.equal(ids.includes("clanarina:user_1"), false);
  // Nothing says a članarina is late, ends or was paid: there is no such record.
  for (const item of alerts)
    assert.doesNotMatch(
      `${item.title} ${item.detail}`,
      /uplat|rata|kasni s|naplat|ističe članarin/i,
    );
  // Messages are offered only where a business can be written to.
  for (const item of alerts.filter((entry) => entry.template))
    assert.ok(item.businessId && item.recipient && messageTemplates[item.template ?? "mapa"]);
  assert.deepEqual(alerts.find((item) => item.id === `pozitivno:najposjeceniji:${id}`)?.values, {
    kategorija: "Auto",
    grad: "Zenica",
  });
  assert.equal(attentionCount(alerts), alerts.filter((item) => item.group !== "pozitivno").length);
  assert.equal(alerts[0]?.urgent, true, "urgent first");
  assert.equal(readAdminAlerts(JSON.parse(JSON.stringify(alerts))).length, alerts.length);
  assert.throws(() => readAdminAlerts([{ ...alerts[0], group: "uplata" }]));
});

test("Reels over a članarina follow its own unit and stay information", () => {
  assert.equal(reelsOver("basic", 1, 1), false);
  assert.equal(reelsOver("basic", 2, 0), true);
  assert.equal(reelsOver("startup", 3, 3), false);
  assert.equal(reelsOver("business", 9, 1), false);
  assert.equal(reelsOver("business", 2, 2), true);
  assert.equal(reelsOver(null, 99, 99), false);
  assert.deepEqual(overPackage({ ...member, businesses: 3, unitsOver: 2 }), [
    "3 djelatnosti od dozvoljenih 1",
    "2 jedinice iznad članarine",
  ]);
  assert.equal(alertRules.decisionHours, 48);
});

test("ages read as a person says them", () => {
  assert.equal(ageText(hoursAgo(2), now), "2 h");
  assert.equal(ageText(hoursAgo(24), now), "1 dan");
  assert.equal(ageText(hoursAgo(72), now), "3 dana");
  assert.equal(ageText(hoursAgo(21 * 24), now), "21 dan");
  assert.equal(ageText(hoursAgo(11 * 24), now), "11 dana");
});

test("tile order and put-off alerts survive bad storage", () => {
  const defaults = ["accounts", "businesses", "views", "bookings"];
  assert.deepEqual(moveItem(defaults, 0, 2), ["businesses", "views", "accounts", "bookings"]);
  assert.deepEqual(moveItem(defaults, 0, 9), defaults);
  assert.deepEqual(moveItem(defaults, -1, 0), defaults);
  assert.deepEqual(readOrder(["views", "views", "income", 3, "accounts"], defaults), [
    "views",
    "accounts",
    "businesses",
    "bookings",
  ]);
  assert.deepEqual(readOrder("broken", defaults), defaults);
  assert.deepEqual(readOrder(null, defaults), defaults);
  assert.deepEqual(
    readSnoozed({ a: now + 1000, b: now - 1, c: "x", d: now + 40 * 86_400_000 }, now),
    {
      a: now + 1000,
    },
  );
  assert.deepEqual(readSnoozed([1, 2], now), {});
  assert.equal(adminStorageKey("user_1", "raspored"), "ahibizz-admin:user_1:raspored");
});

test("CSV cells are quoted and a formula never runs in a spreadsheet", () => {
  assert.equal(
    csv([
      ["a", 1, null],
      ["=SUM(A1)", 'x"y', "-2"],
    ]),
    '"a","1",""\r\n"\'=SUM(A1)","x""y","\'-2"\r\n',
  );
});
