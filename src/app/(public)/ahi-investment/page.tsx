import { InvestmentScreen } from "../../../components/investment/InvestmentScreen";
import { investmentScreen } from "../../../lib/investment";
import { titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("AHI Investment", { description: investmentScreen.lead });

/**
 * The app's own "AHI Investment" screen, where the menu leads. It is a page of the app, so it is
 * closed with it until the opening; the application itself is on the public page /investment.
 * Closed in the Play edition (next.config.ts), where the menu row leads nowhere.
 */
export default async function InvestmentScreenPage() {
  await requireOpen();
  return <InvestmentScreen />;
}
