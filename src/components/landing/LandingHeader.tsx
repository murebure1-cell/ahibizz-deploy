import Link from "next/link";
import { landingEntry, landingPaths } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import { ThemeSwitch } from "../appearance/ThemeSwitch";
import { AhiLogo } from "../brand/AhiLogo";
import { LandingHeaderArrival } from "./LandingHeaderArrival";
import { LandingMenu } from "./LandingMenu";
import styles from "./landing.module.css";

/**
 * The header of the landing pages ("/", "/ekosistem", "/zajednica", "/investment"), as drawn: the logo, the
 * pages' own menu, and the two ways in. It is not the app's header. `onLanding` is true only on
 * the landing page itself, where the first four menu links jump within the page. `signedIn` is
 * for the pages beside it, which a signed-in visitor can open: they get neither "Prijava"
 * nor the links to parts of the landing page, which they cannot see. `closed` says the app is
 * closed for this visitor: the main button then leads to registration, never into the app.
 * On the pages beside the landing page it fades in a moment after the page, on the first load
 * only (AnimWebUlaz, LandingHeaderArrival); on the landing page itself it stands still
 * (`arrive={false}`), as the drawing of 2026-12-02 moves only four places there. The logo
 * presses and rings when tapped.
 */
export async function LandingHeader({
  onLanding = false,
  signedIn = false,
  closed = false,
  arrive = true,
}: {
  onLanding?: boolean;
  signedIn?: boolean;
  closed?: boolean;
  arrive?: boolean;
}) {
  const t = await getLandingTranslator();
  const entry = landingEntry(closed, signedIn);
  return (
    <header className={styles.header} data-landing-header="" data-arrive={arrive || undefined}>
      {arrive && <LandingHeaderArrival />}
      <div className={`${styles.wrap} ${styles.headerRow}`}>
        <Link
          className={styles.brand}
          href={landingPaths.front}
          data-press=""
          aria-label={t("AhiBizz — početna")}
        >
          {/* Its full stop wakes as AhiDot on the first entry and while a page loads. */}
          <AhiLogo decorative live />
        </Link>
        <LandingMenu onLanding={onLanding} signedIn={signedIn} />
        <div className={styles.headerActions}>
          <ThemeSwitch account={signedIn} />
          {!signedIn && (
            <Link className={`button ${styles.signIn}`} href={landingPaths.signIn}>
              {t("Prijava")}
            </Link>
          )}
          <Link className={`button button-primary ${styles.headerEnter}`} href={entry.href}>
            {t(entry.label)}
          </Link>
        </div>
      </div>
    </header>
  );
}
