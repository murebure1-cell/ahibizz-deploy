import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Google Play refuses a listing over these lengths, and the Play edition sells nothing.
test("Play listing texts fit Google's limits in all five languages and name no price", () => {
  const doc = readFileSync(
    new URL("../docs/handover/PLAY-STORE-TEKSTOVI.md", import.meta.url),
    "utf8",
  );
  const sections = doc.split(/^## /m).slice(1);
  assert.deepEqual(
    sections.map((s) => s.slice(0, 2)),
    ["bs", "en", "de", "ar", "tr"],
  );
  for (const section of sections) {
    const lang = section.slice(0, 2);
    const title = /\*\*Naziv:\*\* (.+)/.exec(section)?.[1] ?? "";
    const short = /\*\*Kratki opis:\*\* (.+)/.exec(section)?.[1] ?? "";
    const full = section.split("**Puni opis:**")[1]?.trim() ?? "";
    assert.ok(title.length > 0 && [...title].length <= 30, `${lang} title`);
    assert.ok(short.length > 0 && [...short].length <= 80, `${lang} short`);
    assert.ok(full.length > 200 && [...full].length <= 4000, `${lang} full`);
    assert.doesNotMatch(
      full + short,
      /\bKM\b|€|\bBAM\b|članarin|membership fee|Mitgliedsbeitrag/i,
      lang,
    );
  }
});
