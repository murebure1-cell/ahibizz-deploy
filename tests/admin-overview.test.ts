import assert from "node:assert/strict";
import test from "node:test";
import {
  type AdminMemberships,
  counted,
  csv,
  groupDigits,
  kmText,
  type MembershipRow,
  overPackage,
  percentChange,
  plainDate,
  readAdminMemberships,
  readAdminStatistics,
  reelsOver,
  share,
  signedPercent,
  trailingAverage,
} from "../src/lib/admin-overview";
import { readStatisticsQuery } from "../src/server/admin-statistics";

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

test("a number carries its word, and money is written the Bosnian way", () => {
  const days = ["dan", "dana", "dana"] as const;
  assert.deepEqual(
    [1, 2, 5, 11, 21, 22].map((value) => counted(value, days)),
    ["1 dan", "2 dana", "5 dana", "11 dana", "21 dan", "22 dana"],
  );
  assert.equal(counted(1, ["djelatnost", "djelatnosti", "djelatnosti"]), "1 djelatnost");
  assert.equal(kmText(1840), "1.840 KM");
  assert.equal(kmText(80, true), "80,00 KM");
  assert.equal(kmText(1840.5, true), "1.840,50 KM");
  // The day is Sarajevo's; with the day of reading given, only another year is said.
  assert.equal(plainDate("2026-12-14T23:30:00.000Z"), "15. 12. 2026.");
  const now = new Date("2026-12-23T10:00:00.000Z");
  assert.equal(plainDate("2026-12-14T10:00:00.000Z", now), "14. 12.");
  assert.equal(plainDate("2027-01-09T10:00:00.000Z", now), "9. 1. 2027.");
});

const member: MembershipRow = {
  userId: "user_1",
  name: "Vlasnik",
  email: "vlasnik@fixture.invalid",
  package: "basic",
  businesses: 1,
  businessTitles: ["Pekara"],
  limit: 1,
  unitsOver: 0,
  reelsThisWeek: 0,
  reelsToday: 0,
  billing: {
    standing: "free",
    paidThrough: null,
    freeUntil: "2027-11-30T09:00:00.000Z",
    cancelAtPeriodEnd: false,
    paymentProblem: false,
    nextPackage: null,
  },
  held: false,
  lastPayment: null,
  lastChange: null,
};

test("the members' list accepts only its own shape, and the founder has no limit", () => {
  const list: AdminMemberships = {
    members: { basic: 1, startup: 0, business: 0 },
    paidMonth: null,
    counts: {
      svi: 1,
      placaju: 0,
      istice: 0,
      provjera: 0,
      iznad: 0,
      basic: 1,
      startup: 0,
      business: 0,
    },
    rows: [member],
  };
  const read = (change: object, row: object = {}) =>
    readAdminMemberships({ ...list, rows: [{ ...member, ...row }], ...change });
  assert.deepEqual(read({}), list);
  assert.equal(read({}, { package: null, limit: null }).rows[0]?.limit, null);
  assert.equal(read({ paidMonth: 1840.5 }).paidMonth, 1840.5);
  // One account without a proper name does not take the whole list away.
  assert.equal(read({}, { name: " " }).rows[0]?.name, member.email);
  assert.equal(read({}, { name: "A".repeat(300) }).rows[0]?.name.length, 300);
  for (const [change, row] of [
    [{}, { endsAt: "2026-12-05" }],
    [{}, { package: null }],
    [{}, { package: "enterprise" }],
    [{}, { lastPayment: { at: "2026-12-14T10:00:00.000Z", km: -80 } }],
    [{}, { billing: { ...member.billing, standing: "paid?" } }],
    [{ counts: { ...list.counts, placaju: undefined } }, {}],
    [{ paidMonth: "80,00 KM" }, {}],
    [{ truncated: false }, {}],
  ] as const)
    assert.throws(() => read(change, row), JSON.stringify([change, row]));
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
    positive: [
      {
        kind: "najposjeceniji",
        businessId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427",
        title: "Auto servis",
        ownerName: "Vlasnik",
        category: "Auto",
        city: null,
        value: 64,
        percent: null,
      },
    ],
  };
  const read = readAdminStatistics(stats);
  assert.equal(read.registrations.length, 7);
  assert.equal(read.positive[0]?.city, null);
  // Growth is always said with its per cent, and nothing else is.
  assert.throws(() =>
    readAdminStatistics({ ...stats, positive: [{ ...stats.positive[0], kind: "rast" }] }),
  );
  assert.throws(() =>
    readAdminStatistics({ ...stats, positive: [{ ...stats.positive[0], percent: 30 }] }),
  );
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
});

test("CSV opens in a Bosnian Excel, and a formula never runs in it", () => {
  assert.equal(
    csv([
      ["č", -12.5, null],
      ["=SUM(A1)", 'x"y', "-2"],
    ]),
    '\uFEFF"č";"-12,5";""\r\n"\'=SUM(A1)";"x""y";"\'-2"\r\n',
  );
});
