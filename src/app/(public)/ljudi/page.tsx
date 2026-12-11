import Link from "next/link";
import { PeopleSearch } from "../../../components/connections/PeopleSearch";
import styles from "../../../components/connections/people-search-page.module.css";
import { Icon } from "../../../components/Icon";
import { rowStyles } from "../../../components/ui/Rows";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const generateMetadata = titled("Ljudi");

/** "Ljudi na AhiBizzu" (prototype v5): the way back, the big title and who is shown, then the search. */
export default async function PeoplePage() {
  await requireOpen();
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <header className={styles.head}>
        <Link className="ui-round" href="/nalog?odjeljak=profil" aria-label={t("Nazad")}>
          <Icon name="chevron" data-back="" />
        </Link>
        <h1>{t("Ljudi na AhiBizzu")}</h1>
        <p>{t("Vide se samo ljudi koji su svoj profil postavili kao javan.")}</p>
      </header>
      <PeopleSearch heading={false} publicNote={false} />
    </main>
  );
}
