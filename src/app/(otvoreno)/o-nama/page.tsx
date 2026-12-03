import Link from "next/link";
import styles from "../../../components/content-hub/help.module.css";
import { Icon } from "../../../components/Icon";
import { aboutSections, ahiBizzRole, ahiDefinition } from "../../../lib/about-ahi";
import { getSupportConfig } from "../../../lib/support";
import { getTranslator, indexedPage } from "../../../server/i18n";
import { closedToVisitor } from "../../../server/opening-gate";

export const generateMetadata = indexedPage("/o-nama", "O AhiBizzu", ahiDefinition);

/**
 * About AhiBizz: what AHI ekosistem is and its rules, in the owner's words (lib/about-ahi.ts),
 * then where to go next. It stays open while the app is closed (the owner's decision of
 * 2026-11-30), beside the landing page; then it leaves out the cards that lead into the app.
 */
export default async function AboutPage() {
  const closed = await closedToVisitor();
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <section className={styles.hero}>
        <h1>{t("O AhiBizzu")}</h1>
        <p>{t(ahiDefinition)}</p>
        <p>{t(ahiBizzRole)}</p>
      </section>
      {aboutSections.map((section) => (
        <section key={section.title} className={styles.card}>
          <h2>{t(section.title)}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{t(paragraph)}</p>
          ))}
          {section.list && (
            <ol className={styles.aboutList}>
              {section.list.map((item) => (
                <li key={item}>{t(item)}</li>
              ))}
            </ol>
          )}
          {section.after?.map((paragraph) => (
            <p key={paragraph}>{t(paragraph)}</p>
          ))}
        </section>
      ))}
      {!closed && (
        <section className={styles.card}>
          <h2>{t("Poslovni imenik")}</h2>
          <p>{t("Pretraži djelatnosti po nazivu, kategoriji ili mjestu.")}</p>
          <Link className={styles.main} href="/pretraga">
            {t("Pogledaj imenik")}
            <Icon name="arrow" aria-hidden="true" />
          </Link>
        </section>
      )}
      {!closed && getSupportConfig() && (
        <section className={styles.card}>
          <h2>{t("Podrži razvoj AhiBizza.")}</h2>
          <p>{t("Dobrovoljna podrška razvoju platforme.")}</p>
          <Link className={styles.main} href="/podrzi">
            {t("Doniraj")}
            <Icon name="arrow" aria-hidden="true" />
          </Link>
        </section>
      )}
      <nav className={styles.rows} aria-label={t("Dodatni izvori pomoći")}>
        <Link href="/pomoc#kontakt">
          <Icon name="mail" aria-hidden="true" />
          <span>{t("Kontakt")}</span>
          <Icon name="chevron" aria-hidden="true" />
        </Link>
        <Link href="/pravila-zajednice">
          <Icon name="doc" aria-hidden="true" />
          <span>{t("Pravila zajednice")}</span>
          <Icon name="chevron" aria-hidden="true" />
        </Link>
        <Link href="/privatnost">
          <Icon name="lock" aria-hidden="true" />
          <span>{t("Privatnost")}</span>
          <Icon name="chevron" aria-hidden="true" />
        </Link>
      </nav>
    </main>
  );
}
