import Link from "next/link";
import { landingAnchors, landingCommunity } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import { WebIcon } from "./web-icons";

/**
 * "AHI zajednica" in the fifth version (prototype "Web i ulaz", ahi-zajednica; web only, the Play
 * edition never draws the landing page and LandingPage leaves this out there too): one wide panel
 * with the building, the vision in one paragraph and the ways to the community's page and to the
 * ecosystem. It names no fees, memberships or financing.
 */
export async function LandingCommunity() {
  const t = await getLandingTranslator();
  const titleId = `${landingAnchors.community}-naslov`;
  return (
    <section className={shared.section} id={landingAnchors.community} aria-labelledby={titleId}>
      <div className={shared.wrap}>
        <div className={`${shared.panelBox} ${shared.panelWide}`}>
          <span className={shared.iconBox}>
            <WebIcon name="home" />
          </span>
          <h2 className={shared.sectionTitle} id={titleId}>
            {t(landingCommunity.title)}
          </h2>
          <p className={shared.panelText}>{t(landingCommunity.text)}</p>
          <div className={shared.links}>
            {landingCommunity.links.map((link) => (
              <Link className={shared.linkText} key={link.href} href={link.href}>
                {t(link.label)}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
