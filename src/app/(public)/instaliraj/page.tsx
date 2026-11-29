import { InstallPage } from "../../../components/pwa/InstallPage";
import { titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const generateMetadata = titled("Instaliraj AhiBizz");

export default async function Install() {
  await requireOpen();
  return <InstallPage />;
}
