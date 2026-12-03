import { IS_PLAY_EDITION } from "../../lib/distribution";
import { currentOpening } from "../../server/opening-gate";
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
 * The landing page a visitor without a session sees at "/", as drawn on "Web početna" and
 * "Web početna mobilna" and approved by the owner on 2026-12-02: the heading, what AhiBizz is
 * with the Dot clip, what you can do, the categories, why AhiBizz, the five steps for owners,
 * the part for sisters, Dot the advisor, the memberships ("članarine") with their cards, AHI zajednica
 * (web only), the questions and the closing call with the install card. Each part is its own
 * component; this only puts them in order. Motion is decoration only and stays in five places:
 * the heading, the Dot clip, the globe in "Zašto AhiBizz" (owner, 2026-12-03), the five steps
 * and Dot; their loops run while on the screen (LandingLoops; the globe watches the screen
 * itself, WhyGlobe).
 *
 * While the app is closed (lib/opening.ts) no link here leads into it: the main button is
 * "Registruj se", the second "Prijava", and the page says that we open soon and tell a
 * registered person by e-mail. Only a guest ever sees this page, so the state of the opening
 * alone decides. The Play edition never draws this page (lib/front-page.ts).
 */
export async function LandingPage() {
  const closed = currentOpening().closed;
  return (
    <div className={shared.page}>
      <LandingHeader onLanding closed={closed} arrive={false} />
      <main id="glavni-sadrzaj">
        <LandingHero closed={closed} />
        <LandingAbout />
        <LandingFeatures />
        <LandingCategories />
        <LandingWhy />
        <LandingSteps />
        <LandingSisters />
        <LandingDot />
        <LandingMemberships />
        {!IS_PLAY_EDITION && <LandingCommunity />}
        <LandingFaq closed={closed} />
        <LandingClosing closed={closed} />
      </main>
      <LandingFooter closed={closed} />
      <LandingLoops />
    </div>
  );
}
