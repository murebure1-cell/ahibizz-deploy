import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { stayGuestsRules } from "../src/lib/i18n/messages/stay-guests-rules";
import {
  cancelChoiceText,
  cancelDayChoices,
  cancelDeadline,
  cancelRuleText,
  hasCancelRule,
  hasHouseRules,
  houseRuleLines,
  type StayRules,
} from "../src/lib/stay-rules";
import { stayGuestCeiling, stayGuestLimit, stayGuestsFit } from "../src/lib/stays";
import { requestInput, rulesInput, unitInput } from "../src/server/stays/validation";

const nights = {
  checkIn: "2028-04-01",
  checkOut: "2028-04-03",
  requestId: "d7145ddb-7949-48c5-a361-b203325c0976",
  expectedUnitVersion: 1,
};
const invalid = { code: "INVALID_STAY_INPUT" };
const noRules: StayRules = {
  version: 1,
  cancelDays: null,
  cancelNote: null,
  checkInFrom: null,
  checkOutUntil: null,
  smoking: null,
  pets: null,
  gatherings: null,
  quietFrom: null,
  quietUntil: null,
  extraRules: null,
};

test("who comes: at least one adult, children from none, together within the unit's limit", () => {
  assert.equal(stayGuestLimit({ maxGuests: null }), stayGuestCeiling);
  assert.equal(stayGuestLimit({ maxGuests: 4 }), 4);
  assert.equal(stayGuestsFit(1, 0, 4), true);
  assert.equal(stayGuestsFit(2, 2, 4), true);
  assert.equal(stayGuestsFit(3, 2, 4), false);
  assert.equal(stayGuestsFit(0, 1, 4), false);
  assert.equal(stayGuestsFit(1, -1, 4), false);
  assert.equal(stayGuestsFit(1.5, 0, 4), false);
  // A limit above the technical ceiling does not lift it.
  assert.equal(stayGuestsFit(99, 0, 500), true);
  assert.equal(stayGuestsFit(99, 1, 500), false);
});

test("a request's count of guests is read whole or not at all, and never trusted beyond its bounds", () => {
  // A request kept from before the count is still read; the service decides whether it may be new.
  assert.deepEqual(requestInput(nights), nights);
  assert.deepEqual(requestInput({ ...nights, adults: 2, children: 1 }), {
    ...nights,
    adults: 2,
    children: 1,
  });
  assert.equal(requestInput({ ...nights, adults: 99, children: 0 }).adults, 99);
  assert.equal(
    requestInput({ ...nights, adults: 1, children: 0, expectedRulesVersion: 0 })
      .expectedRulesVersion,
    0,
  );
  for (const guests of [
    { adults: 2 },
    { children: 1 },
    { adults: 0, children: 0 },
    { adults: 1, children: -1 },
    { adults: 1.5, children: 0 },
    { adults: "2", children: 0 },
    { adults: 100, children: 0 },
    { adults: 99, children: 1 },
    { adults: 1, children: 0, expectedRulesVersion: -1 },
    { adults: 1, children: 0, expectedRulesVersion: "1" },
    { adults: 1, children: 0, infants: 1 },
  ])
    assert.throws(() => requestInput({ ...nights, ...guests }), invalid, JSON.stringify(guests));
});

test("a unit's limit of people is optional: left out it is kept, empty it is removed", () => {
  const unit = {
    expectedVersion: 0,
    name: "Apartman",
    type: "apartment",
    beds: 3,
    enabled: true,
    priceMinor: 12000,
  };
  assert.equal("maxGuests" in unitInput(unit), false);
  assert.equal(unitInput({ ...unit, maxGuests: null }).maxGuests, null);
  assert.equal(unitInput({ ...unit, maxGuests: 4 }).maxGuests, 4);
  for (const maxGuests of [0, 100, 2.5, "4"])
    assert.throws(() => unitInput({ ...unit, maxGuests }), invalid, String(maxGuests));
});

test("the owner's rules are read one form at a time, and nothing half-said is kept", () => {
  assert.deepEqual(
    rulesInput({
      part: "cancellation",
      expectedVersion: 0,
      cancelDays: 3,
      cancelNote: " Javi se. ",
    }),
    { part: "cancellation", expectedVersion: 0, cancelDays: 3, cancelNote: "Javi se." },
  );
  assert.deepEqual(rulesInput({ part: "cancellation", expectedVersion: 4 }), {
    part: "cancellation",
    expectedVersion: 4,
    cancelDays: null,
    cancelNote: null,
  });
  for (const days of cancelDayChoices)
    assert.equal(
      (
        rulesInput({ part: "cancellation", expectedVersion: 0, cancelDays: days }) as {
          cancelDays: number;
        }
      ).cancelDays,
      days,
    );
  assert.deepEqual(
    rulesInput({
      part: "house",
      expectedVersion: 2,
      checkInFrom: "14:00",
      smoking: "outside",
      quietFrom: "22:00",
      quietUntil: "07:00",
      extraRules: "Prvi red.\r\nDrugi red.  ",
    }),
    {
      part: "house",
      expectedVersion: 2,
      checkInFrom: "14:00",
      checkOutUntil: null,
      smoking: "outside",
      pets: null,
      gatherings: null,
      quietFrom: "22:00",
      quietUntil: "07:00",
      extraRules: "Prvi red.\nDrugi red.",
    },
  );
  for (const bad of [
    null,
    [],
    { part: "other", expectedVersion: 0 },
    { part: "cancellation" },
    { part: "cancellation", expectedVersion: 0, cancelDays: 2 },
    { part: "cancellation", expectedVersion: 0, cancelNote: "Bez pravila." },
    { part: "cancellation", expectedVersion: 0, cancelDays: 1, cancelNote: "x".repeat(301) },
    { part: "cancellation", expectedVersion: 0, cancelDays: 1, cancelNote: "red\ndrugi" },
    { part: "cancellation", expectedVersion: 0, cancelDays: 1, smoking: "allowed" },
    { part: "house", expectedVersion: 0, checkInFrom: "24:00" },
    { part: "house", expectedVersion: 0, checkOutUntil: "9:00" },
    { part: "house", expectedVersion: 0, smoking: "ask" },
    { part: "house", expectedVersion: 0, pets: "outside" },
    { part: "house", expectedVersion: 0, gatherings: true },
    { part: "house", expectedVersion: 0, quietFrom: "22:00" },
    { part: "house", expectedVersion: 0, quietUntil: "07:00" },
    { part: "house", expectedVersion: 0, quietFrom: "22:00", quietUntil: "22:00" },
    { part: "house", expectedVersion: 0, extraRules: "x".repeat(1001) },
    { part: "house", expectedVersion: 0, extraRules: "tab\tulator" },
    { part: "house", expectedVersion: 0, cancelDays: 3 },
  ])
    assert.throws(() => rulesInput(bad), invalid, JSON.stringify(bad));
});

test("the guest reads only what the business entered, in a fixed order", () => {
  assert.equal(hasHouseRules(null), false);
  assert.equal(hasHouseRules(noRules), false);
  assert.equal(hasCancelRule(noRules), false);
  assert.deepEqual(houseRuleLines(null), []);
  assert.deepEqual(houseRuleLines(noRules), []);
  // Half of the quiet hours is nothing to show.
  assert.equal(hasHouseRules({ ...noRules, quietFrom: "22:00" }), false);
  assert.equal(hasHouseRules({ ...noRules, extraRules: "Obuća ostaje u hodniku." }), true);
  assert.equal(hasCancelRule({ cancelDays: 0 }), true);
  const full: StayRules = {
    ...noRules,
    checkInFrom: "14:00",
    checkOutUntil: "10:00",
    smoking: "outside",
    pets: "ask",
    gatherings: "forbidden",
    quietFrom: "22:00",
    quietUntil: "07:00",
  };
  assert.equal(hasHouseRules(full), true);
  assert.deepEqual(
    houseRuleLines(full).map((line) => [line.key, line.tone, line.text, line.vars]),
    [
      ["checkIn", "time", "Prijava od {time}", { time: "14:00" }],
      ["checkOut", "time", "Odjava do {time}", { time: "10:00" }],
      ["smoking", "ask", "Pušenje samo napolju", undefined],
      ["pets", "ask", "Kućni ljubimci uz dogovor s djelatnošću", undefined],
      ["gatherings", "forbidden", "Okupljanja i slavlja nisu dozvoljena", undefined],
      ["quiet", "time", "Mir od {from} do {until}", { from: "22:00", until: "07:00" }],
    ],
  );
  assert.deepEqual(
    houseRuleLines({ ...noRules, pets: "allowed" }).map((line) => line.text),
    ["Kućni ljubimci su dozvoljeni"],
  );
});

test("the rule of cancelling reads as a sentence and names its last day on the local calendar", () => {
  assert.equal(cancelRuleText(0), "Otkazivanje je moguće sve do dana dolaska.");
  assert.equal(cancelRuleText(1), "Otkazivanje je moguće najkasnije {count} dan prije dolaska.");
  for (const days of [3, 7, 14])
    assert.equal(
      cancelRuleText(days),
      "Otkazivanje je moguće najkasnije {count} dana prije dolaska.",
    );
  assert.equal(cancelChoiceText(0), "Do dana dolaska");
  assert.equal(cancelChoiceText(1), "Najkasnije {count} dan prije dolaska");
  assert.equal(cancelChoiceText(14), "Najkasnije {count} dana prije dolaska");
  // The last day counts back over a month's end and a leap day, and is itself still in time.
  assert.deepEqual(cancelDeadline("2028-03-02", 3, "2028-02-27"), {
    lastDay: "2028-02-28",
    passed: false,
  });
  assert.deepEqual(cancelDeadline("2028-03-02", 3, "2028-02-28"), {
    lastDay: "2028-02-28",
    passed: false,
  });
  assert.deepEqual(cancelDeadline("2028-03-02", 3, "2028-02-29"), {
    lastDay: "2028-02-28",
    passed: true,
  });
  assert.deepEqual(cancelDeadline("2028-03-02", 0, "2028-03-02"), {
    lastDay: "2028-03-02",
    passed: false,
  });
});

test("the rules are the business's word: no text speaks of money, and no screen asks for consent", () => {
  // AhiBizz takes no money for a stay (the task's rule): nothing here may read as a promise of it.
  const money =
    /besplat|povrat|naknad|\bfree\b|refund|\bfees?\b|\bcharge|kostenlos|gratis|erstatt|gebühr|ücretsiz|\biade\b|ücret|مجان|استرداد|رسوم/iu;
  for (const [text, translations] of Object.entries(stayGuestsRules))
    for (const wording of [text, ...translations]) assert.doesNotMatch(wording, money, text);
  const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  for (const path of [
    "components/stays/StayRulesView.tsx",
    "components/stays/StayRulesEditor.tsx",
    "components/stays/GuestCounters.tsx",
    "lib/stay-rules.ts",
  ])
    assert.doesNotMatch(source(path), money, path);
  // The guest reads the rules before sending; there is no box to tick.
  for (const path of ["components/stays/StayRulesView.tsx", "components/stays/StayRequest.tsx"])
    assert.doesNotMatch(source(path), /type="checkbox"/, path);
  // Whose the rules are is said wherever they are shown.
  const view = source("components/stays/StayRulesView.tsx");
  for (const whose of [
    "Pravila određuje djelatnost, ne AhiBizz.",
    "Kućni red određuje i provodi djelatnost, ne AhiBizz.",
    "Pravilo određuje djelatnost, ne AhiBizz. Aplikacija ga ne provodi sama.",
  ])
    assert.ok(view.includes(whose), whose);
});
