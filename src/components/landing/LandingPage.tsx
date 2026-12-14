import type { ReactNode } from "react";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { localeMessages } from "../../lib/i18n/translate-catalog";
import { type LandingSectionId, landingThemeCss } from "../../lib/landing-editor";
import { getLocale } from "../../server/i18n";
import { landingDoc, landingTextOverrides } from "../../server/landing-content";
import { currentOpening } from "../../server/opening-gate";
import { LocaleProvider } from "../i18n/LocaleProvider";
import { LandingAbout } from "./LandingAbout";
import { LandingCategories } from "./LandingCategories";
import { LandingClosing } from "./LandingClosing";
import { LandingCommunity } from "./LandingCommunity";
import { LandingDot } from "./LandingDot";
import { LandingFaq } from "./LandingFaq";
import { LandingFeatures } from "./LandingFeatures";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import { LandingHero } from "./LandingHero";
import { LandingLoops } from "./LandingLoops";
import { LandingMemberships } from "./LandingMemberships";
import { LandingSisters } from "./LandingSisters";
import { LandingSteps } from "./LandingSteps";
import { LandingWhy } from "./LandingWhy";
import shared from "./landing.module.css";

/**
 * The landing page a visitor without a session sees at "/", in the fifth version (prototype "Web
 * i ulaz", v5/web.html, the owner's "1:1" of 2026-12-11): Airbnb's web with our colours. The web
 * header with the large search, the heading with its photos, what AhiBizz is as a row of photo
 * cards, what you can do in tabs, the categories, why AhiBizz, the part for sisters, the five
 * steps for owners, AhiDot and the business plan, the memberships ("članarine") with their cards,
 * the questions, AHI zajednica (web only) and the closing call with the install card. Each part
 * is its own component. Since 2026-12-08 the owner sets their order, hides any of them and gives
 * each a width, background and motion in the landing editor (lib/landing-editor.ts); his own
 * texts and photos replace the built ones (server/landing-content.ts). The only loop, the hero's
 * ping, waits off the screen (LandingLoops).
 *
 * While the app is closed (lib/opening.ts) no link here leads into it: the main button is
 * "Registruj se", the second "Prijava", and the page says that we open soon and tell a
 * registered person by e-mail. Only a guest ever sees this page, so the state of the opening
 * alone decides. The Play edition never draws this page (lib/front-page.ts).
 */
export async function LandingPage() {
  const closed = currentOpening().closed;
  const [doc, overrides, locale] = await Promise.all([
    landingDoc(),
    landingTextOverrides(),
    getLocale(),
  ]);
  const parts: Record<LandingSectionId, ReactNode> = {
    hero: <LandingHero closed={closed} />,
    about: <LandingAbout />,
    features: <LandingFeatures />,
    categories: <LandingCategories />,
    why: <LandingWhy />,
    sisters: <LandingSisters closed={closed} />,
    steps: <LandingSteps />,
    dot: <LandingDot />,
    memberships: <LandingMemberships />,
    faq: <LandingFaq closed={closed} />,
    community: !IS_PLAY_EDITION && <LandingCommunity />,
    closing: <LandingClosing closed={closed} />,
  };
  // His accent colours, already checked for contrast and shape (parseLandingDoc): hex only.
  const themeCss = landingThemeCss(doc.theme);
  return (
    <LocaleProvider locale={locale} messages={localeMessages(locale)} overrides={overrides}>
      {themeCss && (
        // biome-ignore lint/security/noDangerouslySetInnerHtml: Only validated #rrggbb colours reach this rule.
        <style dangerouslySetInnerHTML={{ __html: themeCss }} />
      )}
      <div className={shared.page} data-landing-theme="" data-search="">
        <LandingHeader onLanding closed={closed} arrive={false} />
        <main id="glavni-sadrzaj" className={shared.content}>
          {doc.sections.map((section) =>
            section.hidden || !parts[section.id] ? null : (
              <div
                key={section.id}
                className={shared.part}
                data-landing-part={section.id}
                data-width={section.width}
                data-background={section.background}
                data-motion={section.motion}
              >
                {parts[section.id]}
              </div>
            ),
          )}
        </main>
        <LandingFooter closed={closed} />
        <LandingLoops />
      </div>
    </LocaleProvider>
  );
}
