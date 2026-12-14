import { LanguageScreen } from "../../../components/i18n/LanguageScreen";
import { menuPath } from "../../../lib/app-menu";
import { titled } from "../../../server/i18n";
import { closedToVisitor } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Jezik");

export default async function LanguagePage() {
  // While the app is closed for the visitor its menu is closed too: the web frame leads on.
  return <LanguageScreen backHref={(await closedToVisitor()) ? undefined : menuPath} />;
}
