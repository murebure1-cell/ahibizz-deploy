import Link from "next/link";
import { landingPaths } from "../../lib/landing";
import { getTranslator } from "../../server/i18n";
import { AhiLogo } from "../brand/AhiLogo";
import { LandingMenu } from "./LandingMenu";
import styles from "./landing.module.css";

/**
 * The header of the landing pages ("/", "/ekosistem", "/zajednica"), as drawn: the logo, the
 * pages' own menu, and the two ways in. It is not the app's header. `onLanding` is true only on
 * the landing page itself, where the first four menu links jump within the page. `signedIn` is
 * for the two pages beside it, which a signed-in visitor can open: they get neither "Prijava"
 * nor the links to parts of the landing page, which they cannot see.
 */
export async function LandingHeader({
  onLanding = false,
  signedIn = false,
}: {
  onLanding?: boolean;
  signedIn?: boolean;
}) {
  const t = await getTranslator();
  return (
    <header className={styles.header}>
      <div className={`${styles.wrap} ${styles.headerRow}`}>
        <Link
          className={styles.brand}
          href={landingPaths.front}
          aria-label={t("AhiBizz — početna")}
        >
          <AhiLogo decorative />
        </Link>
        <LandingMenu onLanding={onLanding} signedIn={signedIn} />
        <div className={styles.headerActions}>
          {!signedIn && (
            <Link className={`button ${styles.ghost}`} href={landingPaths.signIn}>
              {t("Prijava")}
            </Link>
          )}
          <Link className={`button button-primary ${styles.headerEnter}`} href={landingPaths.enter}>
            {t("Uđi u AhiBizz")}
          </Link>
        </div>
      </div>
    </header>
  );
}
