import { landingAnchors, landingBot } from "../../lib/landing";
import { localNumber } from "../../lib/number-format";
import { getLocale } from "../../server/i18n";
import { getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import styles from "./landing-dot.module.css";

/**
 * AhiDot and the business plan in the fifth version (prototype "Web i ulaz", dot): the heading,
 * its lead and three numbered steps on the start side; on the other a made-up conversation marked
 * "Primjer", an estimate with its bar and the note that it is only an estimate. The business plan
 * does not work yet, so the heading carries "Uskoro" as it did; nothing here names investors or a
 * way of financing. The conversation is a picture (one label for screen readers) and stands still.
 */
export async function LandingDot() {
  const [t, locale] = await Promise.all([getLandingTranslator(), getLocale()]);
  const km = (amount: number) => t("{amount} KM", { amount: localNumber(locale, amount) });
  const { sample } = landingBot;
  const titleId = `${landingAnchors.bot}-naslov`;
  return (
    <section className={shared.section} id={landingAnchors.bot} aria-labelledby={titleId}>
      <div className={`${shared.wrap} ${shared.split}`}>
        <div>
          <p className={shared.smallChip} data-tone="wait">
            {t("Uskoro")}
          </p>
          <h2 className={`${shared.sectionTitle} ${styles.title}`} id={titleId}>
            {t(landingBot.title)}
          </h2>
          <p className={shared.sectionLead}>{t(landingBot.lead)}</p>
          <ol className={`${shared.steps} ${styles.steps}`}>
            {landingBot.steps.map((step) => (
              <li key={step.title}>
                <div>
                  <h3>{t(step.title)}</h3>
                  <p>{t(step.text)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        {/* A picture of a conversation, not a chat: made-up words and figures, nothing to press. */}
        <figure className={styles.board} aria-label={t(landingBot.mockLabel)}>
          <div className={styles.topic}>
            <span>{t(landingBot.mockTopic)}</span>
            <span className={shared.smallChip}>{t("Primjer")}</span>
          </div>
          <div className={styles.chat} aria-hidden="true">
            {landingBot.chat.map((line) => (
              <p className={styles.bubble} data-from={line.from} key={line.text}>
                {t(line.text)}
              </p>
            ))}
          </div>
          <div className={styles.estimate} aria-hidden="true">
            <div className={styles.estimateRow}>
              <span>
                {t(landingBot.total)} <small>· {t(landingBot.estimate)}</small>
              </span>
              <strong>{km(sample.total)}</strong>
            </div>
            <div className={styles.share}>
              <span style={{ width: `${sample.ownShare}%` }} />
            </div>
            <div className={styles.estimateRow}>
              <span>{t(landingBot.own)}</span>
              <strong>{km(sample.own)}</strong>
            </div>
            <div className={styles.estimateRow}>
              <span>{t(landingBot.needed)}</span>
              <strong>{km(sample.needed)}</strong>
            </div>
          </div>
          <figcaption className={styles.caption}>{t(landingBot.note)}</figcaption>
        </figure>
      </div>
    </section>
  );
}
