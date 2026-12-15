import { InstallPage } from "../../../components/pwa/InstallPage";
import { msg } from "../../../lib/i18n/translate";
import { getTranslator, indexedPage } from "../../../server/i18n";
import { closedToVisitor } from "../../../server/opening-gate";
import { placeBack } from "../../../server/screen-back";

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
export default async function Install() {
  const t = await getTranslator();
  // Reached from the profile or the menu; while the app is closed, from the landing page.
  if (await closedToVisitor()) return <InstallPage backHref="/" backLabel={t("Početna")} />;
  const back = await placeBack();
  return <InstallPage backHref={back.href} backLabel={t(back.label)} />;
}
