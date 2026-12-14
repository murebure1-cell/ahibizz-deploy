import Link from "next/link";
import { payingAnswerOfferedText, payingQuestion } from "../../lib/billing-texts";
import { landingQuestionsFor, landingQuestionsIntro, landingSections } from "../../lib/landing";
import { billingOffered } from "../../server/billing/config";
import { getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import { WebAccordion } from "./WebAccordion";

/**
 * "Često pitate" in the fifth version (prototype "Web i ulaz", pitanja): the heading, its lead and
 * "Kontakt" stay in view on the start side, the six questions open one by one on the other. While
 * the app is closed the last answer does not say AhiBizz already works in the browser
 * (landingQuestionsFor).
 */
export async function LandingFaq({ closed }: { closed: boolean }) {
  const t = await getLandingTranslator();
  const titleId = `${landingSections.questions}-naslov`;
  const items = (await landingFaqItems(closed)).map((item) => ({
    question: item.question,
    answer: <p>{item.answer}</p>,
  }));
  return (
    <section className={shared.section} id={landingSections.questions} aria-labelledby={titleId}>
      <div className={`${shared.wrap} ${shared.split}`}>
        <div className={shared.sticky}>
          <h2 className={shared.sectionTitle} id={titleId}>
            {t(landingQuestionsIntro.title)}
          </h2>
          <p className={shared.sectionLead}>{t(landingQuestionsIntro.lead)}</p>
          <div className={shared.actions}>
            <Link className={`button ${shared.press}`} href={landingQuestionsIntro.contactHref}>
              {t(landingQuestionsIntro.contact)}
            </Link>
          </div>
        </div>
        <WebAccordion items={items} />
      </div>
    </section>
  );
}

/**
 * The common questions with their answers, translated as the owner set them. Pomoć shows the
 * same ones (prototype pomoc, "Česta pitanja").
 */
export async function landingFaqItems(closed: boolean) {
  const t = await getLandingTranslator();
  // With web billing offered the answer about paying says where and how; otherwise as before.
  const offered = billingOffered();
  return landingQuestionsFor(closed).map((item) => ({
    question: t(item.question),
    answer: t(offered && item.question === payingQuestion ? payingAnswerOfferedText : item.answer),
  }));
}
