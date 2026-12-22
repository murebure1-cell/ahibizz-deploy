import assert from "node:assert/strict";
import test from "node:test";
import { directorySearchSuffix } from "../src/lib/directory-navigation";

test("a public profile can return to the same results, city, placement and page", () => {
  const values = {
    q: "masaža & njega",
    mjesto: "Živinice",
    categoryId: "zdravlje",
    subcategoryId: "terapija",
    istaknute: "kategorija",
    otvoreno: "1",
    page: "2",
  };
  const url = new URL(`/pretraga${directorySearchSuffix(values)}`, "https://ahibizz.example");
  assert.deepEqual(Object.fromEntries(url.searchParams), values);
});

test("an unfiltered profile returns to the directory; unrelated URL data is discarded", () => {
  assert.equal(directorySearchSuffix({}), "");
  const values = {
    q: ["two", "values"],
    page: "777",
    istaknute: "x",
    otvoreno: "x",
    next: "//example.org",
  };
  assert.equal(directorySearchSuffix(values), "");
});

test("the Vlasnica je sestra filter survives the way back and keeps the other filter beside it", () => {
  assert.equal(directorySearchSuffix({ sestre: "1" }), "?sestre=1");
  assert.equal(
    directorySearchSuffix({ q: "frizer", otvoreno: "1", sestre: "1", page: "3" }),
    "?q=frizer&otvoreno=1&sestre=1&page=3",
  );
  for (const sestre of ["0", "da", "true", "", ["1", "1"]])
    assert.equal(directorySearchSuffix({ sestre }), "", String(sestre));
});
