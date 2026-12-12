import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  landingBot,
  landingCardSampleUrl,
  landingEnterprise,
  landingMemberships,
  landingSections,
  landingSisters,
} from "../src/lib/landing";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const members = read("src/components/landing/LandingMemberships.tsx");
const sisters = read("src/components/landing/LandingSisters.tsx");
const bot = read("src/components/landing/LandingDot.tsx");
const texts = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : Array.isArray(value)
      ? value.flatMap(texts)
      : value && typeof value === "object"
        ? Object.values(value).flatMap(texts)
        : [];

test("the membership columns come from lib/packages.ts, not from numbers in the page", () => {
  assert.match(members, /packageIds\.map\(/);
  assert.match(members, /packageMonthlyPrice\(id\)/);
  assert.match(members, /packageBusinessLimit\(id\)/);
  assert.match(members, /packageReels\(id\)/);
  assert.match(members, /packageUnitLimit\(id\)/);
  assert.match(members, /packageFreeMonths\(id\)/);
  assert.doesNotMatch(members, /\d+[.,]\d0/, "no price is written into the page");
  assert.match(members, /id=\{landingSections\.packages\}/);
  assert.equal(landingSections.packages, "clanarine");
});

test("Enterprise has no price and no checkout: terms by agreement and the contact form", () => {
  for (const text of texts(landingEnterprise)) assert.doesNotMatch(text, /\d+\s*KM|\d+[.,]\d\d/);
  assert.equal(landingEnterprise.price, "Po dogovoru");
  assert.match(members, /href=\{enterpriseOffer\.contactHref\}/);
  // The three memberships' prices: the counted one and the one after the free year.
  assert.equal((members.match(/[pP]rice\(packageMonthlyPrice\(id\)\)/g) ?? []).length, 2);
  assert.equal("frameSample" in landingEnterprise, false);
});

test("every membership leads to registration while charging is off", () => {
  assert.equal(landingMemberships.action, "Registruj se");
  assert.match(members, /href=\{landingPaths\.register\}/);
  const hrefs = [...members.matchAll(/href=\{([^}]+)\}/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(hrefs)].sort(), [
    "enterpriseOffer.contactHref",
    "landingPaths.register",
    // Only while web billing is offered: the membership's own page (tests/billing-admin.test.ts).
    "membershipChoicePath(id)",
  ]);
});

test("the cards on the landing page stand still and the QR code is told, not drawn", () => {
  assert.match(members, /motion: false/);
  assert.doesNotMatch(members, /\bmotion\s*(?:=\{?\s*true|\n|\s*\/>)/);
  // The fifth version shows each membership's card from the front only (prototype "Web i ulaz",
  // clanarine); the note under the columns says what is on the back. No QR code is drawn here,
  // so no address is built from the request either. Where a sample back is drawn again, its code
  // leads to this fixed address.
  assert.doesNotMatch(members, /side="back"|profileUrl=/);
  assert.match(members, /<strong>\{t\(landingMemberships\.back\.title\)\}\.<\/strong>/);
  assert.equal(landingCardSampleUrl, "https://ahibizz.com/");
  assert.doesNotMatch(members, /headers\(\)|x-forwarded/i);
});

test("a membership never grants a mark and is never called a package", () => {
  assert.equal(
    landingMemberships.note,
    "Cijene su u konvertibilnim markama (KM), mjesečno. Članarina ne donosi oznaku provjere ni Halal oznaku.",
  );
  for (const text of [...texts(landingMemberships), ...texts(landingEnterprise)])
    assert.doesNotMatch(text, /paket/i);
  for (const source of [members, sisters, bot]) assert.doesNotMatch(source, /paket/i);
});

test("the back of the card promises no tap: it is scanned", () => {
  for (const text of [...texts(landingMemberships), members])
    assert.doesNotMatch(text, /Prisloni/i);
  assert.match(landingMemberships.back.title, /QR/);
});

test("nothing for sisters says Uskoro: both work today and the benefits lead to the settings", () => {
  assert.equal("pill" in landingSisters.benefits, false);
  assert.equal("pill" in landingSisters.womenOnly, false);
  assert.equal(landingSisters.benefits.action, "Uključi u postavkama");
  assert.match(sisters, /href=\{accountShortcuts\.settings\}/);
  assert.doesNotMatch(sisters, /item\.pill|styles\.soon/);
  for (const text of [
    landingSisters.title,
    landingSisters.lead,
    landingSisters.womenOnly.title,
    landingSisters.womenOnly.text,
    landingSisters.benefits.text,
    landingSisters.benefits.action,
  ])
    assert.doesNotMatch(text, /uskoro/i);
  assert.match(sisters, /id=\{landingAnchors\.sisters\}/);
});

test("nothing here says that anyone's faith or practice is checked", () => {
  for (const text of [...texts(landingSisters), ...texts(landingMemberships), ...texts(landingBot)])
    assert.doesNotMatch(text, /provjer\w* (vjer|praktič)|vjer\w* provjer/i);
});

test("Dot names no investors, no investment and no way of financing", () => {
  for (const text of texts(landingBot))
    assert.doesNotMatch(text, /ulaganj|investitor|Murabaha|Mudaraba|Mušaraka|finansiranj/i);
  assert.equal("suggestion" in landingBot, false);
  assert.match(bot, /id=\{landingAnchors\.bot\}/);
  // The sample conversation stands still, as in the fifth version's prototype.
  assert.doesNotMatch(bot, /data-loop|data-reveal/);
});

test("these parts move only through tokens, and stand still under reduced motion", () => {
  for (const name of [
    "landing/landing-members",
    "landing/landing-sisters",
    "landing/landing-dot",
    "brand/dot-character",
  ]) {
    const css = read(`src/components/${name}.module.css`).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(css, /(?<![\w-])\d*\.?\d+m?s\b/, `${name}: a literal duration`);
    assert.doesNotMatch(css, /cubic-bezier|#[0-9a-f]{3,8}\b|rgb\(/i, `${name}: a literal value`);
    if (/animation|transition/.test(css))
      assert.match(css, /prefers-reduced-motion: reduce/, `${name}: no reduced-motion block`);
  }
  assert.doesNotMatch(read("src/components/landing/landing-sisters.module.css"), /animation/);
  // Whatever loops on the page waits while LandingLoops has it off the screen, and plays
  // without script: the shared [data-loop="wait"] rule pauses it.
  assert.doesNotMatch(read("src/components/landing/landing-dot.module.css"), /animation/);
  assert.match(
    read("src/components/landing/landing.module.css"),
    /\[data-loop="wait"\][\s\S]*animation-play-state: paused/,
  );
});
