import styles from "../../../../components/directory/public-search.module.css";
import { EmptyState } from "../../../../components/EmptyState";
import { NotFoundTitle } from "../../../../components/NotFoundTitle";
import { getTranslator } from "../../../../server/i18n";

// A business that is gone or not published yet: the empty state as drawn, with a way to search.
export default async function BusinessNotFound() {
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <NotFoundTitle title={t("Stranica ne postoji")} />
      <EmptyState
        heading="h1"
        icon="shop"
        title={t("Profil nije pronađen.")}
        text={t("Možda je uklonjen ili još nije objavljen.")}
        action={{ href: "/pretraga", label: t("Istraži djelatnosti") }}
      />
    </main>
  );
}
