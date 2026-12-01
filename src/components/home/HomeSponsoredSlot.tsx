import { readHomeBanner } from "../../server/home-banner";
import { getTranslator } from "../../server/i18n";
import { currentReelViewer } from "../../server/reels/viewer";
import { HomeSponsoredBanner } from "./HomeSponsoredBanner";

/**
 * The banner's place on the home page: reads the one banner that stands now for this viewer
 * (src/server/home-banner.ts) and draws it, or nothing. Wrap it in its own Suspense.
 */
export async function HomeSponsoredSlot() {
  const [banner, t] = await Promise.all([
    currentReelViewer().then(readHomeBanner),
    getTranslator(),
  ]);
  return <HomeSponsoredBanner banner={banner} t={t} />;
}
