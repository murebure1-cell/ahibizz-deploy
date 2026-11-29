import { AhiPage } from "../../../components/landing/AhiPage";
import { ecosystemPage } from "../../../lib/landing";
import { titled } from "../../../server/i18n";
import { currentOpening } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
const open = titled("AHI ekosistem", { description: ecosystemPage.lead });
const closed = titled("AHI ekosistem", {
  description: ecosystemPage.closedLead ?? ecosystemPage.lead,
});
/** The description says what the page says: while the app is closed, that it opens soon. */
export const generateMetadata = () => (currentOpening().closed ? closed() : open());

/**
 * "AHI ekosistem", beside the landing page and with its header and footer, which is why it
 * stands outside app/(public). Closed in the Play edition (next.config.ts).
 */
export default function EcosystemRoute() {
  return <AhiPage content={ecosystemPage} />;
}
