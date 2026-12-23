import assert from "node:assert/strict";
import test from "node:test";
import { analyticsPath, barTones } from "../src/lib/account-analytics";
import { visitSourceOf } from "../src/lib/visit-source";
import { chartOf, readAnalyticsInput, trendOf } from "../src/server/account-analytics";

const id = "11111111-1111-4111-8111-111111111111";

test("analytics take one business, a known period and an optional export", () => {
  assert.deepEqual(readAnalyticsInput(new URLSearchParams()), {
    business: null,
    days: 30,
    csv: false,
  });
  assert.deepEqual(readAnalyticsInput(new URLSearchParams(`djelatnost=${id}&dana=7&izvoz=csv`)), {
    business: id,
    days: 7,
    csv: true,
  });
  assert.equal(readAnalyticsInput(new URLSearchParams("dana=365")).days, 365);
  for (const bad of [
    "dana=14",
    "dana=364",
    "dana=366",
    "dana=0365x",
    "djelatnost=x",
    "izvoz=pdf",
    "dana=7&dana=30",
    "korisnik=a",
  ])
    assert.throws(() => readAnalyticsInput(new URLSearchParams(bad)), {
      status: 400,
      code: "INVALID_ANALYTICS_QUERY",
    });
});

test("the analytics address keeps the default period out", () => {
  assert.equal(analyticsPath(null, 30), "/nalog/analitika");
  assert.equal(analyticsPath(null, 365), "/nalog/analitika?dana=365");
  assert.equal(analyticsPath(id, 7), `/nalog/analitika?djelatnost=${id}&dana=7`);
});

const days = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    day: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
    view: index + 1,
    call: 1,
    message: 0,
    map: 0,
    web: 0,
    profile: 2,
  }));

test("bars and trends add up to the period, by day to 30 days and by month above", () => {
  const month = chartOf(days(30));
  assert.equal(month.unit, "day");
  assert.equal(month.view.length, 30);
  const year = chartOf(days(365));
  assert.equal(year.unit, "month");
  assert.deepEqual(year.from.slice(0, 2), ["2026-01-01", "2026-02-01"]);
  assert.equal(
    year.call.reduce((sum, value) => sum + value, 0),
    365,
  );
  assert.deepEqual(trendOf(days(7), "view"), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(trendOf(days(30), "profile"), new Array(10).fill(6));
});

test("the record is the last best day, and today is never called weak", () => {
  assert.deepEqual(barTones([10, 1, 0, 10, 1], "day").tones, [
    "good",
    "weak",
    "none",
    "record",
    "good",
  ]);
  assert.deepEqual(barTones([10, 1, 10], "month").tones, ["good", "good", "record"]);
  assert.equal(barTones([0, 0], "day").record, -1);
});

test("a visit is counted where it came from", () => {
  const home = "https://ahibizz.com";
  const source = (path: string, sponsored?: boolean) => visitSourceOf(path, home, sponsored);
  assert.equal(source(`${home}/pretraga?q=kafa`), "search");
  assert.equal(source(`${home}/pretraga?categoryId=1`), "category");
  assert.equal(source(`${home}/mapa`), "map");
  assert.equal(source(`${home}/reels`), "reels");
  assert.equal(source(`${home}/pocetna`, true), "sponsored");
  assert.equal(source("https://example.com/mapa"), "other");
  assert.equal(source(""), "other");
});
