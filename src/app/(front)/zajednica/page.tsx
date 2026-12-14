import { AhiPage } from "../../../components/landing/AhiPage";
import { msg } from "../../../lib/i18n/translate";
import { communityPage } from "../../../lib/landing";
import { indexedPage } from "../../../server/i18n";

export const dynamic = "force-dynamic";
export const generateMetadata = indexedPage(
  "/zajednica",
  "AHI zajednica",
  msg("Mjesto gdje članovi AhiBizza pokreću stvari zajedno. Otvaramo je kad bude spremna."),
);

/**
 * "AHI zajednica", beside the landing page and with its header and footer, which is why it
 * stands outside app/(public). Closed in the Play edition (next.config.ts).
 */
export default function CommunityRoute() {
  return <AhiPage content={communityPage} chip="plain" />;
}
