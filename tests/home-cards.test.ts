import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { type BusinessDetails, readBusinessDetails } from "../src/lib/business-details";
import {
  businessInitials,
  homeCardActions,
  homeRowSubtitle,
  joinBandLines,
  openPillState,
} from "../src/lib/home-cards";
import { catalog } from "../src/lib/i18n/catalog";
import { messageLink } from "../src/lib/messaging";
import { publicBusinessView } from "../src/server/directory/public-view";
import type { PublicDirectoryBusiness } from "../src/server/directory/types";

type Windows = [number, number][];
const details = (...days: Windows[]): BusinessDetails =>
  readBusinessDetails({
    timezone: "UTC",
    hours: Array.from({ length: 7 }, (_, index) => ({
      weekday: index + 1,
      windows: (days[index] ?? []).map(([startMinute, endMinute]) => ({ startMinute, endMinute })),
    })),
    amenities: [],
  });
// 2026-11-16 is a Monday.
const monday = (time: string) => new Date(`2026-11-16T${time}:00Z`);
const id = "20000000-0000-4000-8000-000000000001";

test("the open pill says until when, when it opens, closed, or nothing without hours", () => {
  const hours = details([
    [540, 720],
    [780, 1320],
  ]);
  assert.deepEqual(openPillState(hours, monday("10:00")), {
    open: true,
    text: "Otvoreno do {time}",
    time: "12:00",
  });
  assert.deepEqual(openPillState(hours, monday("12:30")), {
    open: false,
    text: "Otvara u {time}",
    time: "13:00",
  });
  assert.deepEqual(openPillState(hours, monday("23:00")), { open: false, text: "Zatvoreno" });
  // Open round the clock into the next day: open, with no closing time to name.
  const always = details(...Array.from({ length: 7 }, (): Windows => [[0, 1440]]));
  assert.deepEqual(openPillState(always, monday("10:00")), { open: true, text: "Otvoreno" });
  assert.equal(
    openPillState({ timezone: null, hours: null, amenities: [] }, monday("10:00")),
    null,
  );
  assert.equal(openPillState(null, monday("10:00")), null);
});

test("a compact card offers Zakaži only when the business takes bookings, else Pošalji upit", () => {
  const messages = messageLink({ kind: "business", targetId: id });
  const plain = homeCardActions({ id });
  assert.deepEqual(plain, [
    { kind: "message", label: "Poruka", href: messages },
    { kind: "enquiry", label: "Pošalji upit", href: messages },
  ]);
  assert.deepEqual(homeCardActions({ id, bookable: false }), plain);
  const [message, book] = homeCardActions({ id, bookable: true });
  assert.equal(message.href, messages);
  assert.deepEqual(book, {
    kind: "book",
    label: "Zakaži",
    href: `/djelatnosti/${id}#business-appointments`,
  });
});

test("the join band names the free Basic year only outside the Play edition", () => {
  const web = joinBandLines(false);
  assert.equal(web[0], "Imaš djelatnost? Neka te nađu.");
  assert.ok(web.some((line) => /Basic/.test(line)));
  const play = joinBandLines(true);
  assert.equal(play.length, 2);
  for (const line of play)
    assert.doesNotMatch(line, /basic|članarin|besplat|cijen|KM|BAM|plać|paket/i, line);
  // Every sentence of the cards and bands is translated.
  for (const text of [
    ...web,
    "Otvara u {time}",
    "Zakaži",
    "Svježe meso u mjestu {place}",
    "Usluge koje primaju samo žene, sa ženskim osobljem. Oznaku postavlja vlasnik djelatnosti.",
  ])
    assert.ok(catalog[text], text);
});

test("a row's quiet line is only where it is true, and initials stand in for a logo", () => {
  assert.equal(homeRowSubtitle("restaurants", "/pretraga?categoryId=x&mjesto=Tuzla"), null);
  assert.equal(homeRowSubtitle("butchers", "/pretraga?categoryId=x"), null);
  assert.deepEqual(homeRowSubtitle("butchers", "/pretraga?categoryId=x&mjesto=Tuzla"), {
    text: "Svježe meso u mjestu {place}",
    place: "Tuzla",
  });
  assert.equal(businessInitials("Mesnica Kapija"), "MK");
  assert.equal(businessInitials("  čevabdžinica  "), "Č");
  assert.equal(businessInitials('"Auto" servis Hadžić'), "AS");
  assert.equal(businessInitials(""), "A");
});

test("the bookable mark reaches the card view only when it is true", () => {
  const business = {
    id,
    title: "Studio Lana",
    categoryId: "c",
    subcategoryId: null,
    description: null,
    contactEmail: null,
    contactPhone: null,
    websiteUrl: null,
    addressLine: null,
    city: "Sarajevo",
    countryCode: "BA",
    latitude: null,
    longitude: null,
    verified: false,
    featured: false,
    createdAt: "2026-11-01T00:00:00.000Z",
    publishedAt: "2026-11-02T00:00:00.000Z",
  } satisfies PublicDirectoryBusiness;
  assert.equal(publicBusinessView({ ...business, bookable: true }, []).bookable, true);
  assert.equal("bookable" in publicBusinessView({ ...business, bookable: false }, []), false);
  assert.equal("bookable" in publicBusinessView(business, []), false);
});

test("the web cards keep no link inside another and the Play edition decides the band", () => {
  const compact = readFileSync("src/components/home/HomeCompactCard.tsx", "utf8");
  const photo = readFileSync("src/components/home/HomePhotoCard.tsx", "utf8");
  // The card is an article: the name's link covers it, the buttons sit beside it.
  for (const source of [compact, photo]) {
    assert.match(source, /<article/);
    assert.doesNotMatch(source, /<Link[^>]*className=\{styles\.(photoCard|compactCard)\}/);
  }
  const band = readFileSync("src/components/home/HomeJoinBand.tsx", "utf8");
  assert.match(band, /joinBandLines\(IS_PLAY_EDITION\)/);
});
