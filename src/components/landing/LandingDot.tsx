import { landingAnchors, landingBot } from "../../lib/landing";
import { localNumber } from "../../lib/number-format";
import { getLocale } from "../../server/i18n";
import { getLandingTranslator } from "../../server/landing-content";
import { DotCharacter, DotLoop } from "../brand/DotCharacter";
import shared from "./landing.module.css";
import styles from "./landing-dot.module.css";

/** The ring's circumference (r = 38) and the accent arc, the share that is still missing. */
const ringLength = 2 * Math.PI * 38;
const neededShare = 100 - landingBot.sample.ownShare;
const arc = {
  strokeDasharray: `${((ringLength * neededShare) / 100).toFixed(1)} ${ringLength.toFixed(1)}`,
};

/**
 * Dot, the advisor, on the landing page, as drawn on "Web početna" (approved 2026-12-02): the "Uskoro"
 * mark, three steps and a made-up conversation whose bubbles appear in turn, then an estimate
 * whose ring draws itself (WebPocetna bp-b1 to bp-b5, bp-arc, bp-val). Nothing of it works yet,
 * and it names no investors and no way of financing. Under reduced motion the whole conversation
 * and the full ring stand on the page; the loop runs only while the picture is on the screen
 * (data-loop, LandingLoops). Dot (approved 2026-12-03, in place of the robot) stands beside the
 * conversation (above it on a phone) and follows the same loop: it listens while you write,
 * thinks before it answers and is glad of the estimate.
 */
export async function LandingDot() {
  const [t, locale] = await Promise.all([getLandingTranslator(), getLocale()]);
  const km = (amount: number) => t("{amount} KM", { amount: localNumber(locale, amount) });
  const { sample } = landingBot;
  return (
    <section className={`${shared.band} ${styles.band}`} id={landingAnchors.bot}>
      <div className={`${shared.wrap} ${shared.stack}`}>
        <div className={styles.row}>
          <div className={styles.text}>
            <div className={shared.intro}>
              <p className={styles.chip}>{t("Uskoro")}</p>
              <h2 className={shared.title}>{t(landingBot.title)}</h2>
              <p className={shared.lead}>{t(landingBot.lead)}</p>
            </div>
            <ol className={styles.steps}>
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
          <div className={styles.stage} data-loop="">
            <DotLoop className={styles.dot} />
            {/* A picture of a conversation, not a chat: made-up words and figures, nothing to press. */}
            <figure className={styles.mock} aria-label={t(landingBot.mockLabel)}>
              <div className={styles.mockHead} aria-hidden="true">
                <DotLoop className={styles.headDot} size={32} />
                <span>
                  <b>{t("AhiDot")}</b>
                  <small>{t(landingBot.mockTopic)}</small>
                </span>
              </div>
              <div className={styles.chat} aria-hidden="true">
                {landingBot.chat.map((line) =>
                  line.from === "bot" ? (
                    <div className={`${styles.bubble} ${styles.fromBot}`} key={line.text}>
                      <DotCharacter className={styles.bubbleDot} size={28} />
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
                </div>
              </div>
            </figure>
          </div>
        </div>
        <aside className={styles.calm} aria-label={t(landingBot.noteLabel)}>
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
