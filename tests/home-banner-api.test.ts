import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the app's home banner endpoint follows the home page's own rule", () => {
  const route = readFileSync("src/app/api/home-banner/route.ts", "utf8");
  const slot = readFileSync("src/components/home/HomeSponsoredSlot.tsx", "utf8");
  const rule = "(await readSponsoredBanner(place, viewer)) ?? (await readHomeBanner(viewer))";
  assert.ok(slot.includes(rule));
  assert.ok(route.includes(rule.replace("place", "city")));
  assert.match(route, /export const GET = administrationWhileClosed\(banner\);/);
  assert.match(route, /"Cache-Control": "private, no-store"/);
});
