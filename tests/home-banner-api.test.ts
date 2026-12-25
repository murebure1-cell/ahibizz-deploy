import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { HomeBannerView } from "../src/lib/home-banner";
import { sponsoredBannerTurn } from "../src/server/promotions/home-banner";

test("the app's home banner endpoint follows the home page's own rule", () => {
  const route = readFileSync("src/app/api/home-banner/route.ts", "utf8");
  const slot = readFileSync("src/components/home/HomeSponsoredSlot.tsx", "utf8");
  // Every paid banner is a slide; the administration's own stands only where none is paid.
  assert.ok(slot.includes("await readSponsoredBanners(place, viewer)"));
  assert.ok(slot.includes("paid.length ? null : await readHomeBanner(viewer)"));
  // The route reads the city's banners once and picks the turn from that same list.
  assert.equal(route.match(/readSponsoredBanners\(/g)?.length, 1);
  assert.doesNotMatch(route, /readSponsoredBanner\(/);
  assert.ok(route.includes("sponsoredBannerTurn(banners) ?? (await readHomeBanner(viewer))"));
  // "Istaknuto" is the administration's list, never a paid place.
  assert.match(route, /readHomeFeatured\(viewer\)/);
  assert.match(route, /featured: featured \?\? \[\]/);
  assert.match(route, /export const GET = administrationWhileClosed\(banner\);/);
  assert.match(route, /"Cache-Control": "private, no-store"/);
});

test("the banner whose turn it is comes from the list, a minute each", () => {
  const banners = ["a", "b", "c"].map((id) => ({ id }) as HomeBannerView);
  assert.equal(sponsoredBannerTurn([], 0), null);
  assert.equal(sponsoredBannerTurn(banners, 0)?.id, "a");
  assert.equal(sponsoredBannerTurn(banners, 60_000)?.id, "b");
  assert.equal(sponsoredBannerTurn(banners, 5 * 60_000 + 59_999)?.id, "c");
  for (let minute = 0; minute < 10; minute++) {
    assert.ok(banners.includes(sponsoredBannerTurn(banners, minute * 60_000) as HomeBannerView));
  }
});
