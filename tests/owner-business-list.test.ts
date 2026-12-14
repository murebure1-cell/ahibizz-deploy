import assert from "node:assert/strict";
import test from "node:test";
import {
  businessListViewKey,
  matchesBusinessSearch,
  readBusinessListView,
} from "../src/lib/owner-business-list";

test("the owner's list opens as photo cards unless the device remembers the list", () => {
  assert.equal(readBusinessListView(null), "cards");
  assert.equal(readBusinessListView("cards"), "cards");
  assert.equal(readBusinessListView("grid"), "cards");
  assert.equal(readBusinessListView("list"), "list");
  assert.match(businessListViewKey, /^ahibizz\./);
});

test("the search finds a business by name, place or category, with or without marks", () => {
  const fields = ["Ćevabdžinica Željo", "Sarajevo", "Ugostiteljski objekti"];
  assert.equal(matchesBusinessSearch("", fields), true);
  assert.equal(matchesBusinessSearch("   ", fields), true);
  assert.equal(matchesBusinessSearch("zeljo", fields), true);
  assert.equal(matchesBusinessSearch("CEVAB", fields), true);
  assert.equal(matchesBusinessSearch("sarajevo ugost", fields), true);
  assert.equal(matchesBusinessSearch("mostar", fields), false);
  assert.equal(matchesBusinessSearch("zeljo mostar", fields), false);
  assert.equal(matchesBusinessSearch("djon", ["Đon", null, undefined]), false);
  assert.equal(matchesBusinessSearch("don", ["Đon", null, undefined]), true);
});
