import Image from "next/image";
import Link from "next/link";
import styles from "../../../components/content-hub/help.module.css";
import { WebIcon } from "../../../components/landing/web-icons";
import { aboutSections, ahiBizzRole, ahiDefinition } from "../../../lib/about-ahi";
import { getSupportConfig } from "../../../lib/support";
import { getTranslator, indexedPage } from "../../../server/i18n";
import { closedToVisitor } from "../../../server/opening-gate";

export const generateMetadata = indexedPage("/o-nama", "O AhiBizzu", ahiDefinition);

/** The three photos under the lead (prototype o-nama-foto); they only set the mood. */
const aboutPhotos = [
  "/foto/enterijer.webp",
  "/foto/v4-enterijer-kuhinja.webp",
  "/foto/v4-boravak-fotelje.webp",
] as const;

/**
 * About AhiBizz as the fifth version draws it (prototype "Web i ulaz", o-nama): what AHI
 * ekosistem is, three photos, then each part of its rules in the owner's words (lib/about-ahi.ts)
 * with its heading beside it, and rows to contact, the rules and privacy. It stays open while the
 * app is closed (the owner's decision of 2026-11-30), beside the landing page; then it leaves out
 * the parts that lead into the app.
 */
export default async function AboutPage() {
  const closed = await closedToVisitor();
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <h1 className={styles.title}>{t("O AhiBizzu")}</h1>
      <p className={styles.lead}>{t(ahiDefinition)}</p>
      <p className={styles.lead}>{t(ahiBizzRole)}</p>
      <div className={styles.photos} aria-hidden="true">
        {aboutPhotos.map((src) => (
          <Image key={src} src={src} alt="" width={720} height={540} unoptimized loading="eager" />
        ))}
      </div>
      {aboutSections.map((section) => (
        <section key={section.title} className={styles.aboutRow}>
          <h2>{t(section.title)}</h2>
          <div>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{t(paragraph)}</p>
            ))}
            {section.list && (
              <ol>
                {section.list.map((item) => (
                  <li key={item}>{t(item)}</li>
                ))}
              </ol>
            )}
            {section.after?.map((paragraph) => (
              <p key={paragraph}>{t(paragraph)}</p>
            ))}
          </div>
        </section>
      ))}
      {!closed && (
        <section className={styles.aboutRow}>
          <h2>{t("Poslovni imenik")}</h2>
          <div>
            <p>{t("Pretraži djelatnosti po nazivu, kategoriji ili mjestu.")}</p>
            <Link className="button" href="/pretraga">
              {t("Pogledaj imenik")}
            </Link>
          </div>
        </section>
      )}
      {!closed && getSupportConfig() && (
        <section className={styles.aboutRow}>
          <h2>{t("Podrži razvoj AhiBizza.")}</h2>
          <div>
            <p>{t("Dobrovoljna podrška razvoju platforme.")}</p>
            <Link className="button" href="/podrzi">
              {t("Doniraj")}
            </Link>
          </div>
        </section>
      )}
      <nav aria-label={t("Dodatni izvori pomoći")}>
        <ul className={styles.rows}>
          <li>
            <Link href="/pomoc#kontakt">
              <WebIcon name="mail" />
              <span>{t("Kontakt")}</span>
              <WebIcon name="next" size={18} />
            </Link>
          </li>
          <li>
            <Link href="/pravila-zajednice">
              <WebIcon name="shield" />
              <span>{t("Pravila zajednice")}</span>
              <WebIcon name="next" size={18} />
            </Link>
          </li>
          <li>
            <Link href="/privatnost">
              <WebIcon name="key" />
              <span>{t("Privatnost")}</span>
              <WebIcon name="next" size={18} />
            </Link>
          </li>
        </ul>
      </nav>
    </main>
  );
}
