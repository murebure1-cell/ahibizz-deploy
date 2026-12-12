import Link from "next/link";
import { landingAnchors, landingCommunity } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import { Icon } from "../Icon";
import { LogoPattern } from "./LogoPattern";
import shared from "./landing.module.css";
import styles from "./landing-hero.module.css";

/**
 * "AHI zajednica" on the landing page (web only; the Play edition never draws the landing page
 * and LandingPage leaves this out there too): the vision in one paragraph and the ways to the
 * community's page and to the ecosystem. It names no fees, memberships or financing.
 */
export async function LandingCommunity() {
  const t = await getLandingTranslator();
  return (
    <section className={styles.community} id={landingAnchors.community}>
      <div className={shared.wrap}>
        <div className={styles.communityCard}>
          <LogoPattern tile={50} className={styles.communityPattern} />
          <h2 className={shared.title}>{t(landingCommunity.title)}</h2>
          <p className={`${shared.lead} ${styles.communityText}`}>{t(landingCommunity.text)}</p>
          <div className={styles.communityLinks}>
            {landingCommunity.links.map((link) => (
              <Link key={link.href} href={link.href}>
                {t(link.label)}
                <Icon name="arrow" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
