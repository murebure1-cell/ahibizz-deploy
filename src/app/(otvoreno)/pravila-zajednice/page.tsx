import Link from "next/link";
import styles from "../../../components/content-hub/help.module.css";
import legal from "../../../components/content-hub/legal.module.css";
import { WebIcon } from "../../../components/landing/web-icons";
import { communityRules } from "../../../lib/community-rules";
import { reportHelpPath } from "../../../lib/help-center";
import { msg } from "../../../lib/i18n/translate";
import { getTranslator, indexedPage } from "../../../server/i18n";

export const generateMetadata = indexedPage(
  "/pravila-zajednice",
  "Pravila zajednice",
  msg("Pravila koja vrijede za sve članove i djelatnosti na AhiBizzu."),
);

/**
 * The community rules as the fifth version draws them (prototype "Web i ulaz",
 * pravila-zajednice): the heading, the rules numbered in round marks, then rows to reporting
 * content and to support.
 */
export default async function CommunityRulesPage() {
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={`${styles.page} ${legal.legal}`}>
      <h1 className={styles.title}>{t("Pravila AhiBizz zajednice")}</h1>
      <ol className={styles.numbered}>
        {communityRules.map((rule) => (
          <li key={rule}>
            <span>{t(rule)}</span>
          </li>
        ))}
      </ol>
      <nav aria-label={t("Pitanja o ovom tekstu")}>
        <ul className={styles.rows}>
          <li>
            <Link href={reportHelpPath}>
              <WebIcon name="warning" />
              <span>{t("Kako prijaviti sadržaj")}</span>
              <WebIcon name="next" size={18} />
            </Link>
          </li>
          <li>
            <Link href="/pomoc#kontakt">
              <WebIcon name="mail" />
              <span>{t("Piši podršci")}</span>
              <WebIcon name="next" size={18} />
            </Link>
          </li>
        </ul>
      </nav>
    </main>
  );
}
