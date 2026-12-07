import { readHomeBanner } from "../../server/home-banner";
import { getTranslator } from "../../server/i18n";
import { readSponsoredBanner } from "../../server/promotions/home-banner";
import { currentReelViewer } from "../../server/reels/viewer";
import { HomeSponsoredBanner } from "./HomeSponsoredBanner";

/**
 * The banner's place on the home page: a banner bought with Ahi credits for the city "U blizini"
 * shows (src/server/promotions/home-banner.ts), else the administration's own banner
 * (src/server/home-banner.ts), else nothing. Wrap it in its own Suspense.
 */
export async function HomeSponsoredSlot({ city }: { city: Promise<string> }) {
  const [viewer, place, t] = await Promise.all([currentReelViewer(), city, getTranslator()]);
  const banner = (await readSponsoredBanner(place, viewer)) ?? (await readHomeBanner(viewer));
  return <HomeSponsoredBanner banner={banner} t={t} />;
}
