import { RequestScreen } from "../../../components/support/RequestScreen";
import { msg } from "../../../lib/i18n/translate";
import { indexedPage } from "../../../server/i18n";
export const dynamic = "force-dynamic";
export const generateMetadata = indexedPage(
  "/brisanje-naloga",
  "Brisanje naloga",
  msg("Kako zatražiti brisanje AhiBizz naloga i podataka."),
);
export default function AccountDeletionPage() {
  return <RequestScreen target={{ subject: "deletion", reference: "" }} />;
}
