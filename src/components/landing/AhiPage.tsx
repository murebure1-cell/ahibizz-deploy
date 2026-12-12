import Link from "next/link";
import type { ReactNode } from "react";
import { msg } from "../../lib/i18n/translate";
import { type AhiPageContent, type AhiPart, landingEntry, landingPaths } from "../../lib/landing";
import { visitorSignedIn } from "../../server/front-visitor";
import { getTranslator } from "../../server/i18n";
import { closedToVisitor } from "../../server/opening-gate";
import styles from "./ahi-page.module.css";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import shared from "./landing.module.css";
import { CommunityVisionSection } from "./vision/CommunityVisionSection";
import { WebIcon, type WebIconName } from "./web-icons";

/** Each part's picture, by its name (prototype "Web i ulaz", ekosistem and zajednica). */
const partIcons: Record<string, WebIconName> = {
  AhiBizz: "house",
  "Ahi zajednica": "users",
  "Ahi Credits": "credits",
  AhiDot: "dot",
  "AHI Investment": "chart",
  Projekti: "layers",
  Članovi: "users",
  Objave: "posts",
};

/**
 * One of the two pages beside the landing page, "AHI ekosistem" and "AHI zajednica", as the fifth
 * version draws them (prototype "Web i ulaz"): the chip, the heading, the lead and the way to the
 * other page; the parts as boxes with their state (the one that works today says "Radi", the ones
 * that do not exist yet say "Uskoro", the one with a part that is open names it), and a box that
 * leads somewhere is a link as a whole; on "AHI zajednica" the support of entrepreneurs and the
 * vision with the 3D model of the headquarters; and the closing call. Between the landing pages'
 * own header and footer. A signed-in visitor is not asked to make an account or sign in: the
 * buttons lead into the app instead. While the app is closed for the visitor no button leads into
 * it, and the part that says "Radi" says "Uskoro" like the rest.
 */
export async function AhiPage({
  content,
  chip = "accent",
}: {
  content: AhiPageContent;
  /** The chip above the heading: in the accent, or plain where it only says "Uskoro". */
  chip?: "accent" | "plain";
}) {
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

  const part = (item: AhiPart) => {
    // Nothing works for the visitor while the app is closed.
    const state = closed && item.state === "live" ? "soon" : item.state;
    let badge: ReactNode = null;
    if (state === "live")
      badge = (
        <span className={shared.smallChip} data-tone="accent">
          <span className={shared.chipDot} aria-hidden="true" />
          {t("Radi")}
        </span>
      );
    else if (state === "soon") badge = <span className={shared.smallChip}>{t("Uskoro")}</span>;
    else if (state === "open" && item.stateLabel)
      badge = (
        <span className={shared.smallChip} data-tone="accent">
          <span className={shared.chipDot} aria-hidden="true" />
          {t(item.stateLabel)}
        </span>
      );
    const icon = partIcons[item.title];
    const inside = (
      <>
        {icon && (
          <span className={shared.iconBox} aria-hidden="true">
            <WebIcon name={icon} />
          </span>
        )}
        <div className={styles.stateRow}>
          <h3>{t(item.title)}</h3>
          {badge}
        </div>
        <p>{t(item.text)}</p>
        {item.link && (
          <span className={`${shared.linkText} ${styles.bottomLink}`}>{t(item.link.label)}</span>
        )}
      </>
    );
    return item.link ? (
      <Link className={`${shared.panelBox} ${shared.lift}`} href={item.link.href} key={item.title}>
        {inside}
      </Link>
    ) : (
      <div className={shared.panelBox} key={item.title}>
        {inside}
      </div>
    );
  };

  return (
    <div className={shared.page}>
      <LandingHeader signedIn={signedIn} closed={closed} />
      <main id="glavni-sadrzaj" className={shared.content}>
        <div className={`${shared.wrap} ${shared.pageTop}`}>
          <span className={shared.smallChip} data-tone={chip === "accent" ? "accent" : undefined}>
            {t(content.eyebrow)}
          </span>
          <h1>{t(content.title)}</h1>
          <p className={shared.pageLead}>{t(lead)}</p>
          <div className={shared.links}>
            <Link className={shared.linkText} href={content.other.href}>
              {t(content.other.label)}
            </Link>
          </div>
        </div>

        <section className={shared.section} data-plain="" aria-labelledby="dijelovi-naslov">
          <div className={shared.wrap}>
            <div className={shared.rowHead}>
              <div>
                <h2 id="dijelovi-naslov">{t(content.partsTitle)}</h2>
                {content.partsLead && <p>{t(content.partsLead)}</p>}
              </div>
            </div>
            <div className={shared.grid3}>{content.parts.map(part)}</div>
          </div>
        </section>

        {content.models && (
          <section className={shared.section} aria-labelledby="podrska-naslov">
            <div className={`${shared.wrap} ${shared.split}`}>
              <div>
                <p className={shared.label}>{t(content.models.eyebrow)}</p>
                <h2 className={`${shared.sectionTitle} ${styles.supportTitle}`} id="podrska-naslov">
                  {t(content.models.title)}
                </h2>
              </div>
              <div>
                <p className={styles.supportText}>{t(content.models.text)}</p>
                <div className={shared.links}>
                  <Link className={shared.linkText} href={content.models.link.href}>
                    {t(content.models.link.label)}
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}

        {content.vision && (
          <CommunityVisionSection
            vision={content.vision}
            t={t}
            joinHref={signedIn ? null : landingPaths.register}
          />
        )}

        <section className={shared.section} data-plain="">
          <div className={shared.wrap}>
            <div className={shared.closing}>
              <div className={shared.closingText}>
                <h2>{t(content.closingTitle)}</h2>
                <p>{t(content.closingText)}</p>
                <div className={shared.actions}>
                  <Link
                    className={`button button-primary ${shared.big} ${shared.press}`}
                    href={way.href}
                  >
                    {t(way.label)}
                  </Link>
                  {!signedIn && (
                    <Link
                      className={`button ${shared.big} ${shared.press}`}
                      href={landingPaths.signIn}
                    >
                      {t(content.signInLabel)}
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <LandingFooter closed={closed} signedIn={signedIn} />
    </div>
  );
}
