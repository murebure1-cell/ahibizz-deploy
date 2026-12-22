import { administrationWhileClosed } from "../../../server/closed-api";
import { readHomeBanner } from "../../../server/home-banner";
import { readHomeFeatured } from "../../../server/home-featured";
import { readSponsoredBanners, sponsoredBannerTurn } from "../../../server/promotions/home-banner";
import { currentReelViewer } from "../../../server/reels/viewer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The home's "Sponzorisano" banner for the native app, by the same rule as HomeSponsoredSlot:
 * the credit-paid banner seen from the city (without one, from the
 * viewer's own), else the administration's own, else none. `banners` are all
 * the credit-paid banners seen from there now (oldest first), for the app's turning banner.
 * `featured` are the businesses the administration chose for "Istaknuto", as on the web's home.
 */
async function banner(request: Request) {
  const city = (new URL(request.url).searchParams.get("mjesto") ?? "").trim().slice(0, 120);
  const viewer = await currentReelViewer();
  // One read: `banner` is always one of `banners` (or the administration's own when none).
  const [banners, featured] = await Promise.all([
    readSponsoredBanners(city, viewer),
    readHomeFeatured(viewer),
  ]);
  const shown = sponsoredBannerTurn(banners) ?? (await readHomeBanner(viewer));
  return Response.json(
    { banner: shown, banners, featured: featured ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export const GET = administrationWhileClosed(banner);
