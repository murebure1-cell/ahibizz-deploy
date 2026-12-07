import assert from "node:assert/strict";
import test from "node:test";
import { socialPostLimit } from "../src/lib/social-posts";
import { postBody, postText } from "../src/server/social-posts";

test("the proposed post names the business, its first sentence and tags", () => {
  assert.equal(
    postBody({
      title: "Pekara Sunce",
      city: "Banja Luka",
      description: "Svježi somun od 6:00.  Dostava po gradu.",
      category: "Pekare i slastičarne",
    }),
    "Pekara Sunce · Banja Luka\nSvježi somun od 6:00.\nPronađi na AhiBizzu: ahibizz.com\n#ahibizz #pekareislasticarne #banjaluka",
  );
  assert.equal(
    postBody({ title: "Đulići", city: null, description: null, category: null }),
    "Đulići\nPronađi na AhiBizzu: ahibizz.com\n#ahibizz",
  );
});

test("the owner's text is checked and packages give their posts", () => {
  assert.equal(postText("  Tekst\r\nred  "), "Tekst\nred");
  assert.throws(() => postText("   "));
  assert.throws(() => postText("x".repeat(1001)));
  assert.throws(() => postText("a\u0000b"));
  assert.deepEqual(["basic", "startup", "business", undefined].map(socialPostLimit), [0, 1, 4, 0]);
});
