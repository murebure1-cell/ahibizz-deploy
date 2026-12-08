import Link from "next/link";
import { closedInvitation, landingClosing, landingEntry, landingPaths } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import { InstallCard } from "./InstallCard";
import { LogoWatermark } from "./LogoPattern";
import shared from "./landing.module.css";
import styles from "./landing-hero.module.css";

/**
 * The closing call with the install card beside it. While the app is closed it says we open
 * soon and write by e-mail, and leads to registration and sign-in only.
 */
export async function LandingClosing({ closed }: { closed: boolean }) {
  const t = await getLandingTranslator();
  const entry = landingEntry(closed);
  return (
    <section className={styles.closingBand}>
      <div className={shared.wrap}>
        <div className={styles.closing}>
          <LogoWatermark className={styles.closingMark} />
          <div>
            <h2 className={shared.title}>
              {closed ? t(landingClosing.closedTitle) : t(landingClosing.openTitle)}
            </h2>
            <p className={shared.lead}>
              {closed ? t(closedInvitation) : t(landingClosing.openText)}
            </p>
            <div className={`${shared.actions} ${styles.closingActions}`}>
              <Link className={`button button-primary ${shared.cta}`} href={entry.href}>
                {t(entry.label)}
              </Link>
              <Link
                className={`button ${shared.cta} ${shared.ghost}`}
                href={closed ? landingPaths.signIn : landingPaths.register}
              >
                {closed ? t("Prijava") : t(landingClosing.openSecond)}
              </Link>
            </div>
          </div>
          <InstallCard className={styles.closingInstall} />
        </div>
      </div>
    </section>
  );
}
