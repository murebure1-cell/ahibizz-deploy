import { LanguageScreen } from "../../../components/i18n/LanguageScreen";
import { languageFromSettings } from "../../../lib/app-menu";
import { getTranslator, titled } from "../../../server/i18n";
import { closedToVisitor } from "../../../server/opening-gate";
import { placeBack } from "../../../server/screen-back";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Jezik");

export default async function LanguagePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTranslator();
  // While the app is closed for the visitor its menu is closed too: back leads to the front.
  if (await closedToVisitor()) return <LanguageScreen backHref="/" backLabel={t("Početna")} />;
  // Opened from Postavke it goes back there; otherwise to the profile or, for a guest, the menu.
  if ((await searchParams).od === languageFromSettings)
    return <LanguageScreen backHref="/nalog?odjeljak=postavke" backLabel={t("Postavke")} />;
  const back = await placeBack();
  return <LanguageScreen backHref={back.href} backLabel={t(back.label)} />;
}
