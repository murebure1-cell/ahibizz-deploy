import { InvestmentPage } from "../../../components/landing/InvestmentPage";
import { investmentPage } from "../../../lib/investment";
import { titled } from "../../../server/i18n";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("AHI Investment", { description: investmentPage.lead });

/**
 * "AHI Investment", beside the landing page and with its header and footer, which is why it
 * stands outside app/(public). It stays open while the app is closed (lib/opening.ts) and is
 * closed in the Play edition (next.config.ts).
 */
export default function InvestmentRoute() {
  return <InvestmentPage />;
}
