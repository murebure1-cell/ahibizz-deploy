import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isInView, isPageChange, isPlainClick, pageStep } from "../src/lib/view-transition";

const here = { origin: "https://app.test", pathname: "/pretraga" };

test("an ordinary page change fades only for another page of the app, opened in place", () => {
  assert.equal(isPageChange({ href: "https://app.test/mapa" }, here), true);
  assert.equal(isPageChange({ href: "/poruke?razgovor=1" }, here), true);
  assert.equal(isPageChange({ href: "https://app.test/mapa", target: "_self" }, here), true);
  // A new tab, a download, a link with its own motion, another site and the API stay plain.
  assert.equal(isPageChange({ href: "/mapa", target: "_blank" }, here), false);
  assert.equal(isPageChange({ href: "/mapa", download: true }, here), false);
  assert.equal(isPageChange({ href: "/mapa", ownMotion: true }, here), false);
  assert.equal(isPageChange({ href: "https://example.com/mapa" }, here), false);
  assert.equal(isPageChange({ href: "/api/favorites" }, here), false);
  assert.equal(isPageChange({ href: "/api" }, here), false);
  assert.equal(isPageChange({ href: "mailto:info@example.com" }, here), false);
  // A filter or a jump within the same page is not a page change.
  assert.equal(isPageChange({ href: "/pretraga?q=sofra" }, here), false);
  assert.equal(isPageChange({ href: "#rezultati" }, here), false);
});

test("a picture is worth moving only while some of it is on screen", () => {
  const box = (top: number, bottom: number, left = 0, right = 100) => ({
    top,
    bottom,
    left,
    right,
  });
  assert.equal(isInView(box(10, 200), 390, 844), true);
  assert.equal(isInView(box(-150, 20), 390, 844), true);
  assert.equal(isInView(box(-300, -10), 390, 844), false);
  assert.equal(isInView(box(900, 1100), 390, 844), false);
  assert.equal(isInView(box(10, 200, 400, 600), 390, 844), false);
});

test("only a plain primary click is taken over", () => {
  const click = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
  };
  assert.equal(isPlainClick(click), true);
  assert.equal(isPlainClick({ ...click, ctrlKey: true }), false);
  assert.equal(isPlainClick({ ...click, button: 1 }), false);
  assert.equal(isPlainClick({ ...click, defaultPrevented: true }), false);
  assert.equal(isPlainClick(click, "_blank"), false);
});

test("links that run their own motion are marked for the page change to leave alone", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  assert.match(read("../src/components/directory/BusinessLink.tsx"), /data-vt-own=""/);
  assert.match(read("../src/components/directory/PublicBusinessProfile.tsx"), /data-vt-own=""/);
  assert.match(read("../src/components/map/MapPlaces.tsx"), /data-vt-own=""/);
  // The list's card is found again by the business it shows.
  assert.match(
    read("../src/components/directory/DirectoryResultCard.tsx"),
    /data-vt-source=\{business\.id\}/,
  );
});

test("a row or a way back counts another query of the same page as another screen", () => {
  const account = { origin: "https://app.test", pathname: "/nalog", search: "" };
  assert.equal(isPageChange({ href: "/nalog?odjeljak=postavke", screen: true }, account), true);
  assert.equal(isPageChange({ href: "/nalog?odjeljak=postavke" }, account), false);
  assert.equal(isPageChange({ href: "/nalog", screen: true }, account), false);
});

test("klizanje: a row goes deeper, the way back slides back, tabs and less motion crossfade", () => {
  assert.equal(pageStep({ step: "in", tab: false, reduced: false }), "push");
  assert.equal(pageStep({ step: null, tab: false, reduced: false }), "push");
  assert.equal(pageStep({ step: "back", tab: false, reduced: false }), "back");
  assert.equal(pageStep({ step: "back", tab: true, reduced: false }), "back");
  assert.equal(pageStep({ step: null, tab: true, reduced: false }), "page");
  assert.equal(pageStep({ step: "in", tab: false, reduced: true }), "page");
  assert.equal(pageStep({ step: "back", tab: false, reduced: true }), "page");
});
