import Link from "next/link";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { landingPaths } from "../../lib/landing";
import { advertisingPath } from "../../lib/sponsored";
import { getSupportConfig } from "../../lib/support";
import { billingConfiguration } from "../../server/billing/config";
import { getLandingTranslator } from "../../server/landing-content";
import { AhiLogo } from "../brand/AhiLogo";
import { LanguagePicker } from "../i18n/LanguagePicker";
import styles from "./landing.module.css";

/**
 * The footer of the landing pages, as drawn, with the choice of language the app's footer has.
 * While the app is closed for the visitor it leaves out the link that leads into the app. The
 * three AHI pages do not exist in the Play edition, so its footer does not name them.
 */
export async function LandingFooter({ closed = false }: { closed?: boolean }) {
  const t = await getLandingTranslator();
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
          <Link href="/o-nama">{t("O nama")}</Link>
          <Link href="/pravila-zajednice">{t("Pravila zajednice")}</Link>
          <Link href="/privatnost">{t("Privatnost")}</Link>
          <Link href="/pomoc#kontakt">{t("Kontakt")}</Link>
          {!closed && getSupportConfig() && <Link href="/podrzi">{t("Podrži AhiBizz")}</Link>}
          {!IS_PLAY_EDITION && <Link href={landingPaths.ecosystem}>{t("AHI ekosistem")}</Link>}
          {!IS_PLAY_EDITION && <Link href={landingPaths.community}>{t("AHI zajednica")}</Link>}
          {!IS_PLAY_EDITION && <Link href={landingPaths.investment}>{t("AHI Investment")}</Link>}
          {!IS_PLAY_EDITION && billingConfiguration()?.creditProducts && (
            <Link href={advertisingPath}>{t("Oglašavanje")}</Link>
          )}
        </nav>
        <LanguagePicker className={styles.language} />
      </div>
    </footer>
  );
}
