import { PeopleSearch } from "../../../components/connections/PeopleSearch";
import { rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const generateMetadata = titled("Ljudi");

export default async function PeoplePage() {
  await requireOpen();
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar title={t("Članovi")} backHref="/nalog?odjeljak=profil" backLabel={t("Nazad")} />
      <PeopleSearch heading={false} />
    </main>
  );
}
