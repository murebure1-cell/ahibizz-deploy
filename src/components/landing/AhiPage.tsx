import Link from "next/link";
import { msg } from "../../lib/i18n/translate";
import { type AhiPageContent, landingPaths } from "../../lib/landing";
import { visitorSignedIn } from "../../server/front-visitor";
import { getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import styles from "./ahi-page.module.css";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import shared from "./landing.module.css";
import page from "./landing-page.module.css";

/**
 * One of the two pages beside the landing page, "AHI ekosistem" and "AHI zajednica", as drawn on
 * "Web AHI": the heading, the cards (the one that works today says "Radi" with a live dot, the
 * ones that do not exist yet say "Uskoro") and a closing call, between the landing pages' own
 * header and footer. The header marks the current page by its address. A signed-in visitor is
 * not asked to make an account or sign in: the buttons lead into the app instead.
 */
export async function AhiPage({ content }: { content: AhiPageContent }) {
  const [t, signedIn] = await Promise.all([getTranslator(), visitorSignedIn()]);
  const way = signedIn
    ? { href: landingPaths.enter, label: msg("Uđi u AhiBizz") }
    : { href: landingPaths.register, label: msg("Napravi nalog") };
  return (
    <div className={shared.page}>
      <LandingHeader signedIn={signedIn} />
      <main id="glavni-sadrzaj">
        <section className={`${shared.band} ${page.hero}`}>
          <div className={`${shared.wrap} ${page.heroText}`}>
            <p className={shared.eyebrow}>{t(content.eyebrow)}</p>
            <h1 className={`${page.heading} ${styles.heading}`}>{t(content.title)}</h1>
            <p className={`${page.heroLead} ${styles.lead}`}>{t(content.lead)}</p>
            <div className={shared.actions}>
              <Link className={`button button-primary ${shared.cta}`} href={way.href}>
                {t(way.label)}
              </Link>
              <Link className={`button ${shared.cta} ${shared.ghost}`} href={content.other.href}>
                {t(content.other.label)}
              </Link>
            </div>
          </div>
        </section>

        <section className={shared.band}>
          <div className={`${shared.wrap} ${shared.stack}`}>
            <div className={shared.intro}>
              <p className={shared.eyebrow}>{t(content.partsEyebrow)}</p>
              <h2 className={shared.title}>{t(content.partsTitle)}</h2>
              {content.partsLead && <p className={shared.lead}>{t(content.partsLead)}</p>}
            </div>
            <div className={shared.cards}>
              {content.parts.map((part) => (
                <div
                  className={`${shared.card} ${styles.part}`}
                  data-state={part.state}
                  key={part.title}
                >
                  {part.state === "live" && (
                    <span className={`${styles.state} ${styles.live}`}>
                      <span className={shared.ping} aria-hidden="true">
                        <span />
                      </span>
                      {t("Radi")}
                    </span>
                  )}
                  {part.state === "soon" && <span className={styles.state}>{t("Uskoro")}</span>}
                  <h3>{t(part.title)}</h3>
                  <p>{t(part.text)}</p>
                  {part.link && (
                    <Link className={`text-link ${styles.partLink}`} href={part.link.href}>
                      {t(part.link.label)}
                      <Icon name="arrow" />
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={page.closingBand}>
          <div className={shared.wrap}>
            <div className={page.closing}>
              <div>
                <h2 className={shared.title}>{t(content.closingTitle)}</h2>
                <p className={shared.lead}>{t(content.closingText)}</p>
              </div>
              <div className={shared.actions}>
                <Link className={`button button-primary ${shared.cta}`} href={way.href}>
                  {t(way.label)}
                </Link>
                {!signedIn && (
                  <Link
                    className={`button ${shared.cta} ${shared.ghost}`}
                    href={landingPaths.signIn}
                  >
                    {t(content.signInLabel)}
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
