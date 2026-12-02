import Link from "next/link";
import { msg } from "../../lib/i18n/translate";
import { type AhiPageContent, landingEntry, landingPaths } from "../../lib/landing";
import { visitorSignedIn } from "../../server/front-visitor";
import { getTranslator } from "../../server/i18n";
import { closedToVisitor } from "../../server/opening-gate";
import { Icon } from "../Icon";
import { ModelList } from "../investment/ModelList";
import styles from "./ahi-page.module.css";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import shared from "./landing.module.css";
import page from "./landing-page.module.css";
import { CommunityVisionSection } from "./vision/CommunityVisionSection";

/**
 * One of the two pages beside the landing page, "AHI ekosistem" and "AHI zajednica", as drawn on
 * "Web AHI": the heading, the cards (the one that works today says "Radi" with a live dot, the
 * ones that do not exist yet say "Uskoro", and the one with a part that is open names it), on
 * "AHI zajednica" the vision with the 3D model of the headquarters and the seven models, and a
 * closing call, between the landing pages' own header
 * and footer. The header marks the current page by its address. A signed-in visitor is
 * not asked to make an account or sign in: the buttons lead into the app instead. While the app
 * is closed for the visitor no button leads into it, and the card that says "Radi" says
 * "Uskoro" like the rest.
 */
export async function AhiPage({ content }: { content: AhiPageContent }) {
  const [t, signedIn, closed] = await Promise.all([
    getTranslator(),
    visitorSignedIn(),
    closedToVisitor(),
  ]);
  const way =
    signedIn || closed
      ? landingEntry(closed, signedIn)
      : { href: landingPaths.register, label: msg("Napravi nalog") };
  const lead = (closed && content.closedLead) || content.lead;
  return (
    <div className={shared.page}>
      <LandingHeader signedIn={signedIn} closed={closed} />
      <main id="glavni-sadrzaj">
        <section className={`${shared.band} ${page.hero}`}>
          <div className={`${shared.wrap} ${page.heroText}`}>
            <p className={shared.eyebrow}>{t(content.eyebrow)}</p>
            <h1 className={`${page.heading} ${styles.heading}`}>{t(content.title)}</h1>
            <p className={`${page.heroLead} ${styles.lead}`}>{t(lead)}</p>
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
              {content.parts.map((part) => {
                // Nothing works for the visitor while the app is closed.
                const state = closed && part.state === "live" ? "soon" : part.state;
                return (
                  <div
                    className={`${shared.card} ${styles.part}`}
                    data-state={state}
                    key={part.title}
                  >
                    {state === "live" && (
                      <span className={`${styles.state} ${styles.live}`}>
                        <span className={shared.ping} aria-hidden="true">
                          <span />
                        </span>
                        {t("Radi")}
                      </span>
                    )}
                    {state === "soon" && <span className={styles.state}>{t("Uskoro")}</span>}
                    {state === "open" && part.stateLabel && (
                      <span className={`${styles.state} ${styles.live}`}>{t(part.stateLabel)}</span>
                    )}
                    <h3>{t(part.title)}</h3>
                    <p>{t(part.text)}</p>
                    {part.link && (
                      <Link className={`text-link ${styles.partLink}`} href={part.link.href}>
                        {t(part.link.label)}
                        <Icon name="arrow" />
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {content.vision && (
          <CommunityVisionSection
            vision={content.vision}
            t={t}
            joinHref={signedIn ? null : landingPaths.register}
          />
        )}

        {content.models && (
          <section className={shared.band}>
            <div className={`${shared.wrap} ${styles.models}`}>
              <div className={shared.intro}>
                <p className={shared.eyebrow}>{t(content.models.eyebrow)}</p>
                <h2 className={shared.title}>{t(content.models.title)}</h2>
                <p className={shared.lead}>{t(content.models.text)}</p>
                <Link className={`text-link ${styles.partLink}`} href={content.models.link.href}>
                  {t(content.models.link.label)}
                  <Icon name="arrow" />
                </Link>
              </div>
              <ModelList t={t} wide />
            </div>
          </section>
        )}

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
      <LandingFooter closed={closed} />
    </div>
  );
}
