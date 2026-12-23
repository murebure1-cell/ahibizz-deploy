import assert from "node:assert/strict";
import test from "node:test";
import {
  type AccountHome,
  type AccountWaiting,
  agoText,
  bookingText,
  isAccountHome,
  waitingText,
} from "../src/lib/account-home";
import { bosnian } from "../src/lib/i18n/translate";
import { translator } from "../src/lib/i18n/translate-catalog";
import type { NextAppointment } from "../src/lib/next-appointment";

// Wednesday, 12:00 in Sarajevo.
const now = new Date("2026-12-23T11:00:00Z");
const request: NextAppointment = {
  id: "00000000-0000-4000-8000-000000000001",
  kind: "service",
  status: "requested",
  name: "Večera",
  businessTitle: "Restoran Avlija",
  startsAt: "2026-12-25T18:00:00.000Z",
  endsAt: "2026-12-25T20:00:00.000Z",
  timezone: "Europe/Sarajevo",
};
const waiting: AccountWaiting[] = [
  {
    kind: "message",
    name: "Amra Hodžić",
    text: "Je li sto za petak slobodan?",
    content: "text",
    at: "2026-12-23T10:50:00.000Z",
    href: "/nalog?odjeljak=poruke&osoba=amra",
  },
  {
    kind: "request",
    at: "2026-12-23T10:00:00.000Z",
    href: "/nalog?odjeljak=termini",
    people: null,
    request,
  },
  {
    kind: "review",
    business: "Rent a car Sarajevo",
    rating: 5,
    at: "2026-12-22T09:00:00.000Z",
    href: "/djelatnosti/auto#recenzije",
  },
];
const home: AccountHome = {
  week: { views: 428, contacts: 31, bookings: 6 },
  waiting,
  requests: 1,
  businesses: [
    {
      id: "avlija",
      title: "Restoran Avlija",
      status: "published",
      category: "Restorani",
      changes: true,
      suspended: false,
    },
  ],
};

test("Pregled takes only an answer it can draw", () => {
  assert.ok(isAccountHome(home));
  assert.ok(isAccountHome({ week: null, waiting: [], requests: 0, businesses: [] }));
  assert.ok(isAccountHome({ ...home, week: { ...home.week, contacts: null } }));
  for (const wrong of [
    null,
    {},
    { ...home, week: undefined },
    { ...home, week: { views: -1, contacts: 0, bookings: 0 } },
    { ...home, requests: "1" },
    { ...home, businesses: [{ ...home.businesses[0], status: "archived" }] },
    // A row leads only to the member's own pages or to a business.
    { ...home, waiting: [{ ...waiting[0], href: "https://example.com" }] },
    { ...home, waiting: [{ ...waiting[0], href: "//example.com" }] },
    { ...home, waiting: [{ ...waiting[1], request: { ...request, timezone: "Nigdje" } }] },
    { ...home, waiting: [{ ...waiting[2], rating: 6 }] },
    { ...home, waiting: [{ ...waiting[2], at: "jučer" }] },
  ])
    assert.equal(isAccountHome(wrong), false, JSON.stringify(wrong));
});

test("a row says how long ago as shortly as drawn", () => {
  for (const [at, text] of [
    ["2026-12-23T10:59:40Z", "upravo"],
    ["2026-12-23T10:50:00Z", "10 min"],
    ["2026-12-23T10:00:00Z", "1 h"],
    // Midnight is Sarajevo's: 23:30 UTC of the day before is still today.
    ["2026-12-22T23:30:00Z", "11 h"],
    ["2026-12-22T22:30:00Z", "jučer"],
    ["2026-12-10T10:00:00Z", "10. 12."],
  ] as const)
    assert.equal(agoText(at, now, "bs", bosnian), text, at);
  assert.equal(agoText("2026-12-23T10:00:00Z", now, "de", translator("de")), "1 Std.");
});

test("what waits is named by its kind, the business and the time", () => {
  const texts = waiting.map((row) => waitingText(row, now, "bs", bosnian));
  assert.deepEqual(texts, [
    { title: "Amra Hodžić", sub: "Je li sto za petak slobodan?" },
    { title: "Zahtjev za termin", sub: "Restoran Avlija · petak u 19:00, Večera" },
    { title: "Nova recenzija", sub: "Rent a car Sarajevo · 5 zvjezdica" },
  ]);
  const message = waiting[0] as Extract<AccountWaiting, { kind: "message" }>;
  const sub = (content: typeof message.content) =>
    waitingText({ ...message, text: "", content }, now, "bs", bosnian).sub;
  assert.equal(sub("image"), "Slika");
  assert.equal(sub("booking"), "Termin potvrđen");
  // A stay keeps its calendar dates in every zone and says how many people come.
  const stay: NextAppointment = {
    ...request,
    kind: "stay",
    businessTitle: "Apartmani Bistrik",
    startsAt: "2026-12-25",
    endsAt: "2026-12-27",
    timezone: "Pacific/Auckland",
  };
  assert.deepEqual(
    waitingText(
      { kind: "request", at: "2026-12-23T10:00:00Z", href: "/nalog", people: 4, request: stay },
      now,
      "bs",
      bosnian,
    ),
    { title: "Zahtjev za smještaj", sub: "Apartmani Bistrik · petak – nedjelja, 4 osobe" },
  );
  assert.equal(
    bookingText(request, now, "en", translator("en")),
    "Restoran Avlija · Friday at 19:00",
  );
});
