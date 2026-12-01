import { landingBot, landingShowcase } from "../../lib/landing";
import { localNumber } from "../../lib/number-format";
import { getLocale, getTranslator } from "../../server/i18n";
import { AhiHead, AhiRobot } from "./AhiRobot";
import shared from "./landing.module.css";
import styles from "./landing-bot.module.css";

/** The ring's circumference (r = 38) and the accent arc, the share still to be invested. */
const ringLength = 2 * Math.PI * 38;
const neededShare = 100 - landingBot.sample.ownShare;
const arc = {
  strokeDasharray: `${((ringLength * neededShare) / 100).toFixed(1)} ${ringLength.toFixed(1)}`,
};

/**
 * "Ahi bot" on the landing page, as drawn on "Web početna" (2026-11-30): three steps and a
 * made-up conversation whose bubbles appear in turn, then an estimate whose ring draws itself
 * (WebPocetna bp-b1 to bp-b5, bp-arc, bp-val). It is marked "Uskoro": nothing of it works yet.
 * At rest, under reduced motion and without script the whole conversation and the full ring
 * stand on the page; the loop waits until the picture is on the screen. Ahi, the mascot (variant 1,
 * 2026-12-01), stands beside the conversation (above it on a phone) and follows the same loop.
 */
export async function AhiBotSection() {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const km = (amount: number) => t("{amount} KM", { amount: localNumber(locale, amount) });
  const { sample } = landingBot;
  return (
    <section className={shared.band} id={landingShowcase.bot}>
      <div className={`${shared.wrap} ${shared.stack}`}>
        <div className={styles.row}>
          <div className={styles.text}>
            <div className={shared.intro} data-reveal>
              <p className={shared.eyebrow}>
                {t("Ahi bot")}
                <span className={styles.chip}>{t("Uskoro")}</span>
              </p>
              <h2 className={shared.title}>{t(landingBot.title)}</h2>
              <p className={shared.lead}>{t(landingBot.lead)}</p>
            </div>
            <ol className={styles.steps} data-reveal="stagger">
              {landingBot.steps.map((step, index) => (
                <li key={step.title}>
                  <span className={styles.stepNumber} aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className={styles.stepText}>
                    <b>{t(step.title)}</b>
                    <span>{t(step.text)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className={styles.stage} data-reveal>
            <AhiRobot className={styles.robot} />
            {/* A picture of a conversation, not a chat: made-up words and figures, nothing to press. */}
            <figure className={styles.mock} aria-label={t(landingBot.mockLabel)}>
              <div className={styles.mockHead} aria-hidden="true">
                <AhiHead size={32} live />
                <span>
                  <b>{t("Ahi bot")}</b>
                  <small>{t(landingBot.mockTopic)}</small>
                </span>
              </div>
              <div className={styles.chat} aria-hidden="true">
                {landingBot.chat.map((line) =>
                  line.from === "bot" ? (
                    <div className={`${styles.bubble} ${styles.fromBot}`} key={line.text}>
                      <AhiHead size={28} />
                      <p>{t(line.text)}</p>
                    </div>
                  ) : (
                    <p className={`${styles.bubble} ${styles.fromYou}`} key={line.text}>
                      {t(line.text)}
                    </p>
                  ),
                )}
                <div className={`${styles.bubble} ${styles.estimate}`}>
                  <div className={styles.estimateHead}>
                    <span>
                      <small>{t(landingBot.total)}</small>
                      <b>≈ {km(sample.total)}</b>
                    </span>
                    <span className={styles.estimateTag}>{t(landingBot.estimate)}</span>
                  </div>
                  <div className={styles.estimateBody}>
                    <span className={styles.ring}>
                      <svg viewBox="4 4 96 96" aria-hidden="true">
                        <circle className={styles.ringOwn} cx="52" cy="52" r="38" />
                        <g className={styles.ringValue}>
                          <text x="52" y="54">
                            {neededShare} %
                          </text>
                          <text className={styles.ringLabel} x="52" y="70">
                            {t(landingBot.ringLabel)}
                          </text>
                        </g>
                      </svg>
                      <svg className={styles.arc} viewBox="4 4 96 96" aria-hidden="true">
                        <circle
                          className={styles.ringNeeded}
                          cx="52"
                          cy="52"
                          r="38"
                          transform="rotate(-90 52 52)"
                          style={arc}
                        />
                      </svg>
                    </span>
                    <span className={styles.legend}>
                      <span>
                        <i className={styles.keyOwn} />
                        <span>
                          <small>{t(landingBot.own)}</small>
                          <b>
                            {sample.ownShare} % · ≈ {km(sample.own)}
                          </b>
                        </span>
                      </span>
                      <span>
                        <i className={styles.keyNeeded} />
                        <span>
                          <small>{t(landingBot.needed)}</small>
                          <b>
                            {neededShare} % · ≈ {km(sample.needed)}
                          </b>
                        </span>
                      </span>
                    </span>
                  </div>
                  <small className={styles.suggestion}>{t(landingBot.suggestion)}</small>
                </div>
              </div>
            </figure>
          </div>
        </div>
        <aside className={styles.calm} aria-label={t(landingBot.noteLabel)} data-reveal>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14Z" />
            <path d="M5 19 13 11" />
          </svg>
          <span className={styles.calmBody}>
            <p className={styles.calmText}>{t(landingBot.note)}</p>
            <small className={styles.calmSmall}>{t(landingBot.noteSmall)}</small>
          </span>
        </aside>
      </div>
    </section>
  );
}
