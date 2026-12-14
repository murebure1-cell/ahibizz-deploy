import { landingAbout, landingSections } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import { LandingClip } from "./LandingClip";
import shared from "./landing.module.css";
import styles from "./landing-clip.module.css";

/**
 * "Šta je AhiBizz?" (approved drawing of 2026-12-02): the question, the positioning in one
 * sentence, the Dot clip and where the name comes from. The clip is a picture; what it says is
 * also here as text for assistive technology.
 */
export async function LandingAbout() {
  const t = await getLandingTranslator();
  return (
    <section className={`${shared.band} ${styles.about}`} id={landingSections.about}>
      <div className={`${shared.wrap} ${styles.aboutStack}`}>
        <div className={styles.aboutIntro}>
          <h2 className={styles.aboutTitle}>{t(landingAbout.title)}</h2>
          <p className={styles.aboutLead}>{t(landingAbout.lead)}</p>
        </div>
        <LandingClip />
        <ul className={styles.srOnly}>
          <li>
            {t(landingAbout.intro.title)} {t(landingAbout.intro.text)}
          </li>
          {landingAbout.scenes.map((scene) => (
            <li key={scene.pill}>
              {t(scene.title)} {t(scene.text)}
            </li>
          ))}
          <li>
            {t(landingAbout.end.title)} {t(landingAbout.end.text)}
          </li>
        </ul>
        <p className={styles.origin}>{t(landingAbout.origin)}</p>
      </div>
    </section>
  );
}
