import { InstallPage } from "../../../components/pwa/InstallPage";
import { msg } from "../../../lib/i18n/translate";
import { indexedPage } from "../../../server/i18n";

export const generateMetadata = indexedPage(
  "/instaliraj",
  "Instaliraj AhiBizz",
  msg("Instaliraj AhiBizz na telefon ili računar."),
);

/**
 * Installing AhiBizz from the browser. It stays open while the app is closed (lib/opening.ts),
 * so the landing page's install card can lead here; the installed app itself then waits at
 * "Uskoro otvaramo" like the browser does, until the opening.
 */
export default function Install() {
  return <InstallPage />;
}
