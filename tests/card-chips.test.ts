import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compactCount } from "../src/lib/reels";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("view counts stay short on the chip, rounded down, in each interface language", () => {
  assert.equal(compactCount("bs", 0), "0");
  assert.equal(compactCount("bs", 950), "950");
  assert.equal(compactCount("bs", 1000), "1 hilj.");
  assert.equal(compactCount("bs", 1299), "1,2 hilj.");
  assert.equal(compactCount("bs", 999_999), "999,9 hilj.");
  assert.equal(compactCount("bs", 3_456_789), "3,4 mil.");
  assert.equal(compactCount("en", 1250), "1.2K");
  assert.equal(compactCount("en", 2_000_000), "2M");
  assert.equal(compactCount("de", 1250), "1,2 Tsd.");
  assert.equal(compactCount("tr", 1250), "1,2 B");
  assert.match(compactCount("ar", 1250), /^1[.٫,]2 ألف$/);
  // Never a negative, fractional or missing count on a card.
  assert.equal(compactCount("bs", -4), "0");
  assert.equal(compactCount("bs", 12.9), "12");
  assert.equal(compactCount("bs", Number.NaN), "0");
});

test("the distance chip is drawn only around a label and never asks for the location", () => {
  const source = read("../src/components/home/HomeDistance.tsx");
  const guard = source.indexOf("if (!label) return null;");
  const chip = source.indexOf("styles.photoChip");
  assert.ok(guard > 0 && chip > guard, "the chip comes after the empty-label guard");
  assert.match(source, /if \(!location\.point \|\| !business\) return null;/);
  assert.doesNotMatch(source, /getCurrentPosition|watchPosition|request\(/);
});

test("cards with a photo show the distance as a chip, and only once", () => {
  for (const [file, place] of [
    ["../src/components/home/HomePhotoCard.tsx", "styles.photoDistance"],
    ["../src/components/home/HomeCategoryRow.tsx", "styles.photoDistance"],
    ["../src/components/directory/DirectoryResultCard.tsx", "styles.distance"],
  ] as const) {
    const source = read(file);
    assert.equal(source.match(/<HomeDistance\b/g)?.length, 1, file);
    assert.ok(source.includes(`chip={${place}}`), file);
  }
});

test("the chips are frosted with tokens, a solid fallback and logical sides", () => {
  for (const [file, name] of [
    ["../src/components/home/home-cards.module.css", "photoChip"],
    ["../src/components/reels/reels.module.css", "viewsChip"],
  ] as const) {
    const css = read(file);
    const block = css.slice(css.indexOf(`.${name} {`), css.indexOf("}", css.indexOf(`.${name} {`)));
    assert.match(block, /backdrop-filter: blur\(/);
    assert.match(block, /background: var\(--/);
    assert.match(block, /color: var\(--ui-on-ink\)/);
    assert.doesNotMatch(block, /#[0-9a-f]{3,8}\b|rgb\(/i);
    assert.match(
      css,
      new RegExp(`@supports not \\([^{]*backdrop-filter[^{]*\\{\\s*\\.${name} \\{`),
    );
  }
  for (const [file, name] of [
    ["../src/components/home/home-cards.module.css", "photoDistance"],
    ["../src/components/home/home-rows.module.css", "photoDistance"],
    ["../src/components/directory/directory-card.module.css", "distance"],
  ] as const) {
    const css = read(file);
    const block = css.slice(css.indexOf(`.${name} {`), css.indexOf("}", css.indexOf(`.${name} {`)));
    assert.match(block, /inset-inline-end:/, file);
    assert.doesNotMatch(block, /\b(left|right):/, file);
  }
});

test("Reel cards show the counted views with a spoken label", () => {
  const source = read("../src/components/reels/ReelShelf.tsx");
  assert.match(source, /compactCount\(locale, reel\.views\)/);
  assert.match(source, /className=\{styles\.viewsChip\}/);
  // "Pregledi: 21", never "21 pregleda" with a count that needs another ending.
  assert.match(source, /t\("Pregledi: \{views\}", \{ views \}\)/);
  assert.doesNotMatch(source, /t\("pregleda"\)/);
});

test("the Reel views share the bottom row, so they never squeeze the business name", () => {
  const source = read("../src/components/reels/ReelShelf.tsx");
  const top = source.slice(
    source.indexOf("styles.reelBusiness"),
    source.indexOf("styles.cardText"),
  );
  assert.doesNotMatch(top, /viewsChip/);
  const meta = source.slice(source.indexOf("styles.cardMeta"));
  assert.match(meta, /styles\.duration[\s\S]*styles\.viewsChip/);
});
