import { AhiPage } from "../../../components/landing/AhiPage";
import { msg } from "../../../lib/i18n/translate";
import { ecosystemPage } from "../../../lib/landing";
import { titled } from "../../../server/i18n";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("AHI ekosistem", {
  description: msg("Više dijelova, jedan nalog. AhiBizz radi danas, ostalo dodajemo redom."),
});

/**
 * "AHI ekosistem", beside the landing page and with its header and footer, which is why it
 * stands outside app/(public). Closed in the Play edition (next.config.ts).
 */
export default function EcosystemRoute() {
  return <AhiPage content={ecosystemPage} />;
}
