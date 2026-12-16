import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Owner's decision (docs/PROIZVOD.md, part 5): the category comes first, because it decides
// which steps follow; then the basic data, then the place.
test("a new business is entered as category, basic data, place", () => {
  const editor = readFileSync(
    new URL("../src/components/directory/BusinessEditor.tsx", import.meta.url),
    "utf8",
  );
  const at = (step: number) => editor.indexOf(`data-publish-step="${step}"`);
  const category = editor.indexOf('t("Čime se baviš?")');
  const basic = editor.indexOf('t("Osnovni podaci")');
  const place = editor.indexOf('t("Gdje te ljudi nalaze?")');
  assert.ok(at(1) > 0 && at(1) < category && category < at(2));
  assert.ok(at(2) < basic && basic < at(3));
  assert.ok(at(3) < place);
  // Each step checks its own fields before "Dalje".
  assert.match(editor, /step === 1 && !category/);
  assert.match(editor, /'\[data-step="2"\] :is\(input, textarea\)'/);
  assert.match(editor, /data-step="2"\n\s*data-publish-step="2"/);
});
