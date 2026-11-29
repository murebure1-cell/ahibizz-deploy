import Link from "next/link";
import { landingPaths } from "../../lib/landing";
import { getSupportConfig } from "../../lib/support";
import { getTranslator } from "../../server/i18n";
import { AhiLogo } from "../brand/AhiLogo";
import { LanguagePicker } from "../i18n/LanguagePicker";
import styles from "./landing.module.css";

/**
 * The footer of the landing pages, as drawn, with the choice of language the app's footer has.
 * While the app is closed for the visitor it leaves out the two links that lead into the app.
 */
export async function LandingFooter({ closed = false }: { closed?: boolean }) {
  const t = await getTranslator();
  return (
    <footer className={styles.footer}>
      <div className={`${styles.wrap} ${styles.footerRow}`}>
        <Link
          className={styles.footerBrand}
          href={landingPaths.front}
          aria-label={t("AhiBizz — početna")}
        >
          <AhiLogo decorative />
        </Link>
        <span>© {new Date().getFullYear()} AhiBizz</span>
        <nav className={styles.footerNav} aria-label={t("Navigacija podnožja")}>
          {!closed && <Link href="/o-nama">{t("O nama")}</Link>}
          <Link href="/pravila-zajednice">{t("Pravilnik")}</Link>
          <Link href="/privatnost">{t("Privatnost")}</Link>
          <Link href="/pomoc#kontakt">{t("Kontakt")}</Link>
          {!closed && getSupportConfig() && <Link href="/podrzi">{t("Podrži AhiBizz")}</Link>}
        </nav>
        <LanguagePicker className={styles.language} />
      </div>
    </footer>
  );
}
