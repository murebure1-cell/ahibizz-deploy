"use client";

import Link from "next/link";
import { type FormEvent, useActionState, useEffect, useId, useRef, useState } from "react";
import { searchInput } from "../../lib/content-hub";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import {
  type HelpTicketTopic,
  type HelpTopicId,
  helpLinks,
  helpTopic,
  helpTopicContent,
  helpTopicIds,
  matchHelpTopic,
} from "../../lib/help-center";
import { supportEmail } from "../../lib/support-requests";
import { useT } from "../i18n/LocaleProvider";
import { type AccordionItem, WebAccordion } from "../landing/WebAccordion";
import { WebIcon, type WebIconName } from "../landing/web-icons";
import { submitSupportRequest } from "../support/request-actions";
import { Row, rowStyles } from "../ui/Rows";
import styles from "./help.module.css";

/** The icon of each topic, as the prototype draws them. */
const helpTopicIcons: Record<HelpTopicId, WebIconName> = {
  nalog: "key",
  djelatnost: "store",
  rezervacije: "calendar",
  sigurnost: "shield",
  reels: "video",
};

/** The address of a topic's answer: /pomoc with the topic, as the app has always linked it. */
const helpTopicPath = (id: HelpTopicId) => `/pomoc?tema=${id}`;

type Handoff = { text: string; topic: HelpTicketTopic; stamp: number };

/**
 * The help centre as the fifth version draws it (prototype "Web i ulaz", pomoc; Airbnb's help
 * centre): the question at the top with its short answer, the page's parts, the topics as boxes,
 * the common questions opening one by one beside their heading, and writing to support. What it
 * finds and what it sends are as before.
 */
export function HelpDesk({
  actor,
  requestId,
  closed = false,
  questions,
}: {
  actor?: string;
  requestId?: string;
  /** The app is closed for the visitor: the answers keep only the links she can open. */
  closed?: boolean;
  /** The common questions, translated (the landing page's, as the prototype shows them). */
  questions: { question: string; answer: string }[];
}) {
  const t = useT();
  const [question, setQuestion] = useState("");
  const [previous, setPrevious] = useState("");
  const [matched, setMatched] = useState<HelpTopicId | null>(null);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const answer = matched ? helpTopicContent(matched, IS_PLAY_EDITION) : null;
  const faq: AccordionItem[] = questions.map((item) => ({
    question: item.question,
    answer: <p>{item.answer}</p>,
  }));

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = searchInput(question);
    if (!text) return;
    setPrevious(text);
    setMatched(matchHelpTopic(text));
  }

  return (
    <>
      <div className={styles.helpTop}>
        <h1>{t("Kako ti možemo pomoći?")}</h1>
        <p className={styles.lead}>{t("Kratki odgovori na najčešća pitanja, na jednom mjestu.")}</p>
        <search>
          <form className={styles.search} onSubmit={ask}>
            <WebIcon name="search" />
            <input
              type="search"
              aria-label={t("Šta želiš saznati?")}
              autoComplete="off"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              required
              maxLength={100}
              placeholder={t("Npr. lozinka, termin, članarina")}
            />
            <button className="button button-primary" type="submit">
              {t("Traži")}
            </button>
          </form>
        </search>

        {previous && (
          <div className={styles.answer} aria-live="polite">
            <p className={styles.asked}>
              {t("Šta želiš saznati?")} <q>{previous}</q>
            </p>
            {answer && matched ? (
              <>
                <strong>{t(answer.question)}</strong>
                <p>{t(answer.answer)}</p>
                <ul className={styles.links}>
                  {helpLinks(answer.links, closed).map((link) => (
                    <li key={link.href}>
                      <Link href={link.href}>{t(link.label)}</Link>
                    </li>
                  ))}
                  <li>
                    <Link href={helpTopicPath(matched)}>{t(answer.label)}</Link>
                  </li>
                </ul>
              </>
            ) : (
              <>
                <p>{t("Probaj kraće pitanje, odaberi temu iznad ili piši podršci.")}</p>
                <ul className={styles.links}>
                  <li>
                    <a href="#kontakt">{t("Piši podršci")}</a>
                  </li>
                </ul>
              </>
            )}
            {actor && (
              <button
                className={styles.linkButton}
                type="button"
                onClick={() =>
                  setHandoff({ text: previous, topic: matched ?? "ostalo", stamp: Date.now() })
                }
              >
                {t("Prenesi pitanje u zahtjev")}
              </button>
            )}
          </div>
        )}

        <nav className={styles.tabs} aria-label={t("Dijelovi pomoći")}>
          <a href="#teme" aria-current="true">
            {t("Teme")}
          </a>
          <a href="#pitanja">{t("Česta pitanja")}</a>
          <a href="#kontakt">{t("Kontakt")}</a>
        </nav>
      </div>

      <section className={styles.section} id="teme" aria-labelledby="pomoc-teme" data-plain="">
        <div className={styles.wrap}>
          <h2 className={styles.sectionTitle} id="pomoc-teme">
            {t("Teme")}
          </h2>
          <ul className={styles.topics}>
            {helpTopicIds.map((id) => {
              const content = helpTopicContent(id, IS_PLAY_EDITION);
              return (
                <li key={id}>
                  <Link className={styles.topic} href={helpTopicPath(id)}>
                    <span className={styles.topicIcon}>
                      <WebIcon name={helpTopicIcons[id]} />
                    </span>
                    <div>
                      <h3>{t(content.label)}</h3>
                      <p>{t(content.question)}</p>
                    </div>
                    <WebIcon name="next" size={18} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className={styles.section} id="pitanja" aria-labelledby="pomoc-pitanja">
        <div className={`${styles.wrap} ${styles.split}`}>
          <div className={styles.sticky}>
            <h2 className={styles.sectionTitle} id="pomoc-pitanja">
              {t("Česta pitanja")}
            </h2>
          </div>
          <WebAccordion items={faq} />
        </div>
      </section>

      <section className={styles.section} id="kontakt" aria-labelledby="pomoc-kontakt">
        <div className={styles.wrap}>
          <HelpContact
            actor={actor}
            requestId={requestId}
            initialTopic={null}
            handoff={handoff}
            titleId="pomoc-kontakt"
          />
        </div>
      </section>
    </>
  );
}

/** A guest's unsent request, kept in this tab while she signs in (sessionStorage). */
const draftKey = "ahibizz-pomoc-nacrt";

/**
 * Writing to support (prototype kontakt-karta): the heading and the support address on one side,
 * the request on the other. Signed in, the request is sent from here. A guest sees the same
 * fields and signs in to send them; what she wrote waits in this tab and is back in the fields
 * when she returns signed in.
 */
export function HelpContact({
  actor,
  requestId,
  initialTopic,
  handoff = null,
  titleId,
}: {
  actor?: string;
  requestId?: string;
  initialTopic: HelpTopicId | null;
  /** A question carried over from the answer at the top ("Prenesi pitanje u zahtjev"). */
  handoff?: Handoff | null;
  titleId: string;
}) {
  const t = useT();
  const id = useId();
  const [topic, setTopic] = useState<HelpTicketTopic>(initialTopic ?? "ostalo");
  const [detail, setDetail] = useState("");
  const detailsField = useRef<HTMLTextAreaElement>(null);
  const sentTitle = useRef<HTMLHeadingElement>(null);
  const [result, action, pending] = useActionState(submitSupportRequest, {
    sent: false,
    message: "",
  });
  const member = Boolean(actor && requestId);

  useEffect(() => {
    if (!handoff) return;
    setDetail(handoff.text);
    setTopic(handoff.topic);
    detailsField.current?.focus();
  }, [handoff]);

  useEffect(() => {
    if (result.sent) sentTitle.current?.focus();
  }, [result.sent]);

  // Signed in: a request a guest began in this tab returns to the fields, once.
  useEffect(() => {
    if (!member) return;
    try {
      const saved = window.sessionStorage.getItem(draftKey);
      if (!saved) return;
      window.sessionStorage.removeItem(draftKey);
      const draft = JSON.parse(saved) as { topic?: unknown; detail?: unknown };
      if (typeof draft.detail === "string") setDetail(draft.detail.slice(0, 800));
      setTopic(helpTopic(draft.topic) ?? "ostalo");
    } catch {
      // Storage is optional; the fields simply start empty.
    }
  }, [member]);

  function keepDraft() {
    try {
      if (detail.trim()) window.sessionStorage.setItem(draftKey, JSON.stringify({ topic, detail }));
    } catch {
      // Storage is optional; signing in works without it.
    }
  }

  // iPhone look (owner, 2026-12-14; canvas PostavkeApp, kontakt): the topic and the message as
  // fields in one grouped card, the label small above each, and the hint under the card.
  const fields = (
    <>
      <div className={rowStyles.card}>
        <div className={rowStyles.field}>
          <label htmlFor={`${id}-tema`}>{t("Tema")}</label>
          <select
            id={`${id}-tema`}
            value={topic}
            onChange={(event) => setTopic(helpTopic(event.target.value) ?? "ostalo")}
          >
            {helpTopicIds.map((topicId) => (
              <option key={topicId} value={topicId}>
                {t(helpTopicContent(topicId, IS_PLAY_EDITION).label)}
              </option>
            ))}
            <option value="ostalo">{t("Ostalo")}</option>
          </select>
        </div>
        <div className={rowStyles.field}>
          <label htmlFor={`${id}-poruka`}>{t("Poruka")}</label>
          <textarea
            ref={detailsField}
            id={`${id}-poruka`}
            name="details"
            required
            rows={5}
            maxLength={800}
            aria-describedby={`${id}-uputa`}
            value={detail}
            onChange={(event) => setDetail(event.target.value)}
            placeholder={t("Kada se desilo i na kojoj stranici?")}
          />
        </div>
      </div>
      <p className={rowStyles.footnote} id={`${id}-uputa`}>
        {t("Izostavi lozinke, kodove za prijavu i podatke kartice.")}
      </p>
    </>
  );

  return (
    <div className={styles.contact}>
      <div>
        <h2 id={titleId}>{t("Kontakt")}</h2>
        <p>{t("Piši nam. Odgovor stiže na email naloga.")}</p>
        <div className={`${rowStyles.card} ${styles.contactRows}`}>
          <Row
            icon="mail"
            title={supportEmail}
            sub={t("Email podrške")}
            href={`mailto:${supportEmail}?subject=AhiBizz%20podr%C5%A1ka`}
          />
        </div>
      </div>
      <div>
        {member && actor && requestId ? (
          result.sent ? (
            <div className={styles.sent} role="status">
              <span className={styles.sentMark}>
                <WebIcon name="check" />
              </span>
              <h3 ref={sentTitle} tabIndex={-1}>
                {t(result.message)}
              </h3>
            </div>
          ) : (
            <form action={action}>
              {result.message && (
                <p className={styles.error} role="alert">
                  <WebIcon name="warning" />
                  <span>{t(result.message)}</span>
                </p>
              )}
              <input type="hidden" name="actor" value={actor} />
              <input type="hidden" name="subject" value="help" />
              <input type="hidden" name="reference" value={`${topic}--${requestId}`} />
              {fields}
              <div className={rowStyles.actions}>
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={pending}
                  aria-busy={pending || undefined}
                >
                  {pending ? t("Šaljem…") : t("Pošalji")}
                </button>
              </div>
            </form>
          )
        ) : (
          <div>
            {fields}
            <div className={rowStyles.actions}>
              <Link
                href="/prijava?nastavi=%2Fpomoc"
                className="button button-primary"
                onClick={keepDraft}
              >
                {t("Prijavi se za slanje zahtjeva")}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
