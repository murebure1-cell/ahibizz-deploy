import Link from "next/link";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { reportHelpPath } from "../../lib/help-center";
import { landingInstall, landingPaths, landingSections } from "../../lib/landing";
import { advertisingPath } from "../../lib/sponsored";
import { getSupportConfig } from "../../lib/support";
import { billingConfiguration } from "../../server/billing/config";
import { getLandingTranslator } from "../../server/landing-content";
import styles from "./landing.module.css";
import { WebFooterTools } from "./WebFooterTools";

/**
 * The footer of the web pages (prototype "Web i ulaz", podnožje): three columns (Podrška, Za
 * vlasnike, AhiBizz), the slogan, the legal links, the language and the dark theme. While the
 * app is closed for the visitor it leaves out the link that leads into the app. The three AHI
 * pages and installing from the browser do not exist in the Play edition, nor "Oglašavanje"
 * where Ahi credits cannot be bought.
 */
export async function LandingFooter({
  closed = false,
  signedIn = false,
}: {
  closed?: boolean;
  signedIn?: boolean;
}) {
  const t = await getLandingTranslator();
  const advertising = !IS_PLAY_EDITION && Boolean(billingConfiguration()?.creditProducts);
  // The AHI pages are web only: the Play edition closes them.
  const ecosystemHref = !IS_PLAY_EDITION && landingPaths.ecosystem;
  const communityHref = !IS_PLAY_EDITION && landingPaths.community;
  const investmentHref = !IS_PLAY_EDITION && landingPaths.investment;
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <div className={styles.footerColumns}>
          <div>
            <h2>{t("Podrška")}</h2>
            <ul>
              <li>
                <Link href="/pomoc">{t("Pomoć")}</Link>
              </li>
              <li>
                <Link href="/pomoc#kontakt">{t("Kontakt")}</Link>
              </li>
              <li>
                <Link href={reportHelpPath}>{t("Kako prijaviti sadržaj")}</Link>
              </li>
              <li>
                <Link href="/brisanje-naloga">{t("Brisanje naloga")}</Link>
              </li>
            </ul>
          </div>
          <div>
            <h2>{t("Za vlasnike")}</h2>
            <ul>
              <li>
                <Link href={`${landingPaths.front}#${landingSections.features}`}>
                  {t("Mogućnosti")}
                </Link>
              </li>
              <li>
                <Link href={`${landingPaths.front}#${landingSections.packages}`}>
                  {t("Članarine")}
                </Link>
              </li>
              {advertising && (
                <li>
                  <Link href={advertisingPath}>{t("Oglašavanje")}</Link>
                </li>
              )}
              {!IS_PLAY_EDITION && (
                <li>
                  <Link href={landingInstall.href}>{t("Instaliraj aplikaciju")}</Link>
                </li>
              )}
            </ul>
          </div>
          <div>
            <h2>AhiBizz</h2>
            <ul>
              <li>
                <Link href="/o-nama">{t("O nama")}</Link>
              </li>
              {ecosystemHref && (
                <li>
                  <Link href={ecosystemHref}>{t("AHI ekosistem")}</Link>
                </li>
              )}
              {communityHref && (
                <li>
                  <Link href={communityHref}>{t("AHI zajednica")}</Link>
                </li>
              )}
              {investmentHref && (
                <li>
                  <Link href={investmentHref}>{t("AHI Investment")}</Link>
                </li>
              )}
              {!closed && getSupportConfig() && (
                <li>{!closed && <Link href="/podrzi">{t("Podrži AhiBizz")}</Link>}</li>
              )}
            </ul>
          </div>
        </div>
        <p className={styles.footerSlogan}>
          {t("Pronađimo jedne druge,")} {t("jačajmo jedne druge.")}
        </p>
        <div className={styles.footerBottom}>
          <div className={styles.footerLegal}>
            <span dir="ltr">© {new Date().getFullYear()} AhiBizz</span>
            <span aria-hidden="true">·</span>
            <Link href="/pravila-zajednice">{t("Pravilnik")}</Link>
            <span aria-hidden="true">·</span>
            <Link href="/privatnost">{t("Privatnost")}</Link>
          </div>
          <WebFooterTools account={signedIn} />
        </div>
      </div>
    </footer>
  );
}
