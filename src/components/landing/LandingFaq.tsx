import Link from "next/link";
import { payingAnswerOfferedText, payingQuestion } from "../../lib/billing-texts";
import { landingQuestionsFor, landingQuestionsIntro, landingSections } from "../../lib/landing";
import { billingOffered } from "../../server/billing/config";
import { getLandingTranslator } from "../../server/landing-content";
import { Icon } from "../Icon";
import shared from "./landing.module.css";
import styles from "./landing-hero.module.css";

/**
 * "Često pitate": six questions, the first open. While the app is closed the last answer does
 * not say AhiBizz already works in the browser (landingQuestionsFor).
 */
export async function LandingFaq({ closed }: { closed: boolean }) {
  const t = await getLandingTranslator();
  // With web billing offered the answer about paying says where and how; otherwise as before.
  const offered = billingOffered();
  return (
    <section className={`${shared.band} ${styles.questionsBand}`} id={landingSections.questions}>
      <div className={`${shared.wrap} ${styles.questions}`}>
        <div className={styles.questionsIntro}>
          <h2 className={shared.title}>{t(landingQuestionsIntro.title)}</h2>
          <p className={shared.lead}>{t(landingQuestionsIntro.lead)}</p>
          <Link className="text-link" href={landingQuestionsIntro.contactHref}>
            {t(landingQuestionsIntro.contact)}
            <Icon name="arrow" />
          </Link>
        </div>
        <div>
          {landingQuestionsFor(closed).map((item, index) => (
            <details className={styles.question} key={item.question} open={index === 0}>
              <summary>
                {t(item.question)}
                <Icon name="chevron" />
              </summary>
              <p>
                {t(
                  offered && item.question === payingQuestion
                    ? payingAnswerOfferedText
                    : item.answer,
                )}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
