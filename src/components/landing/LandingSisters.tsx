import Link from "next/link";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { landingAnchors, landingPaths, landingSisters } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import styles from "./landing-sisters.module.css";
import { WebIcon } from "./web-icons";

/**
 * "Za sestre." in the fifth version (prototype "Web i ulaz", za-sestre): the heading, its lead
 * and the button that makes an account like every other on the start side; on the other two
 * panels, a heart for the women-only service and a shield for the benefits. Both work today: the
 * owner marks the service herself (SisterLedSetting) and the benefits are a switch in the
 * account's settings, which the second panel links to once the app is open.
 */
export async function LandingSisters({ closed = true }: { closed?: boolean }) {
  const t = await getLandingTranslator();
  const titleId = `${landingAnchors.sisters}-naslov`;
  return (
    <section className={shared.section} id={landingAnchors.sisters} aria-labelledby={titleId}>
      <div className={`${shared.wrap} ${shared.split}`}>
        <div>
          <h2 className={shared.sectionTitle} id={titleId}>
            {t(landingSisters.title)}
          </h2>
          <p className={shared.sectionLead}>{t(landingSisters.lead)}</p>
          <div className={shared.actions}>
            <Link className={`button button-primary ${shared.press}`} href={landingPaths.register}>
              {t(landingSisters.action)}
            </Link>
          </div>
          <p className={styles.note}>{t(landingSisters.actionNote)}</p>
        </div>
        <div className={shared.grid2}>
          <div className={shared.panelBox}>
            <span className={shared.iconBox}>
              <WebIcon name="heart" />
            </span>
            <h3>{t(landingSisters.womenOnly.title)}</h3>
            <p>{t(landingSisters.womenOnly.text)}</p>
          </div>
          <div className={shared.panelBox}>
            <span className={shared.iconBox}>
              <WebIcon name="shield" />
            </span>
            <h3>{t(landingSisters.benefits.title)}</h3>
            <p>{t(landingSisters.benefits.text)}</p>
            {!closed && (
              <Link className={shared.linkText} href={accountShortcuts.settings} prefetch={false}>
                {t(landingSisters.benefits.action)}
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
