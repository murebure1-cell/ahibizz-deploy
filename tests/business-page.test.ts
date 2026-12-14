import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { photoIsWide } from "../src/lib/business-page";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the grid of all photos goes one wide, then two side by side, and leaves no photo alone", () => {
  const rows = (total: number) =>
    Array.from({ length: total }, (_, position) => (photoIsWide(position, total) ? "W" : "s")).join(
      "",
    );
  assert.equal(rows(1), "W");
  assert.equal(rows(2), "WW");
  assert.equal(rows(3), "Wss");
  assert.equal(rows(4), "WssW");
  assert.equal(rows(5), "WssWW");
  assert.equal(rows(6), "WssWss");
  assert.equal(rows(9), "WssWssWss");
  // Narrow photos always come in pairs.
  for (let total = 1; total <= 9; total += 1)
    assert.equal((rows(total).match(/s/g) ?? []).length % 2, 0, `${total}`);
});

test("the business page opens its photos, its reviews and what it offers from the page itself", () => {
  const page = read("components/directory/PublicBusinessProfile.tsx");
  assert.match(page, /<BusinessPhotos /);
  assert.match(page, /<BusinessOffer /);
  // The photos are reached from the top of the page; no second gallery stands in the body.
  assert.equal(page.includes("business-gallery"), false);
  assert.match(page, /t\("Gdje se nalazi"\)/);
  // One way to the directions, inside the app; walking or driving is chosen on that screen.
  assert.match(page, /href=\{`\/djelatnosti\/\$\{business\.id\}\/uputstva`\}/);
  assert.equal(page.includes("nacin=auto"), false);

  const photos = read("components/directory/BusinessPhotos.tsx");
  // The grid and the photo are steps in the history: the phone's back closes them in turn.
  assert.match(photos, /useHistoryLayer\("ahiPhotos"/);
  assert.match(photos, /useHistoryLayer\("ahiPhoto"/);
  assert.match(photos, /ArrowLeft/);
  assert.match(photos, /aria-live="polite"/);

  const reviews = read("components/reviews/BusinessReviews.tsx");
  assert.match(reviews, /useHistoryLayer\("ahiReviews"/);
  assert.match(reviews, /t\("Prikaži sve recenzije \(\{n\}\)", \{ n: page\.summary\.count \}\)/);
  // The owner's answer stays under its review on the screen of all reviews.
  assert.match(reviews, /<ReviewReply/);
  // The spread is drawn only from what the server counted, never from the reviews on the screen.
  const views = read("components/reviews/ReviewViews.tsx");
  assert.match(views, /\{stars && \(/);
  assert.equal(/items\.(filter|reduce)/.test(views), false);
});

test("the origin of the meat stays the owner's statement, on the page and in the sheet", () => {
  const view = read("components/menu-offer/BusinessMenuView.tsx");
  assert.match(view, /t\("Navod vlasnika"\)/);
  assert.match(view, /t\("Podatak o dobavljaču\. Nije Halal certifikat\."\)/);
  // The note is one element shown in both places where suppliers are listed.
  assert.equal((view.match(/\{note\}/g) ?? []).length, 2);
  // No badge of a check stands beside a supplier.
  assert.equal(/VerificationBadge|halal-badge|HalalBadge/.test(view), false);
});
