import { PeopleSearch } from "../../../components/connections/PeopleSearch";
import { rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { homePath } from "../../../lib/front-page";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const generateMetadata = titled("Ljudi");

export default async function PeoplePage() {
  await requireOpen();
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      {/* A place of the dock: its way back is the home page, like Kategorije. */}
      <ScreenBar title={t("Članovi")} backHref={homePath} backLabel={t("Početna")} />
      <PeopleSearch heading={false} />
    </main>
  );
}
