import { administrationWhileClosed } from "../../../server/closed-api";
import { readHomeBanner } from "../../../server/home-banner";
import { readSponsoredBanners, sponsoredBannerTurn } from "../../../server/promotions/home-banner";
import { currentReelViewer } from "../../../server/reels/viewer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The home's "Sponzorisano" banner for the native app, by the same rule as HomeSponsoredSlot:
 * the credit-paid banner of the city, else the administration's own, else none. `banners` are all
 * the city's credit-paid banners now (up to five, oldest first), for the app's turning banner.
 */
async function banner(request: Request) {
  const city = (new URL(request.url).searchParams.get("mjesto") ?? "").trim().slice(0, 120);
  const viewer = await currentReelViewer();
  // One read: `banner` is always one of `banners` (or the administration's own when none).
  const banners = await readSponsoredBanners(city, viewer);
  const shown = sponsoredBannerTurn(banners) ?? (await readHomeBanner(viewer));
  return Response.json(
    { banner: shown, banners },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export const GET = administrationWhileClosed(banner);
