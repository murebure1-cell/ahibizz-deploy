"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { IS_PLAY_EDITION } from "../../../lib/distribution";
import { helpLinks, helpTopicContent } from "../../../lib/help-center";
import { askDot, type DotReply, dotLook, dotSuggestions } from "../../../lib/home-dot";
import { tokenMs } from "../../../lib/motion-tokens";
import { DotCharacter, type DotMood } from "../../brand/DotCharacter";
import { Icon } from "../../Icon";
import { useT } from "../../i18n/LocaleProvider";
import styles from "./web-home.module.css";

/** A mood that plays for its own round (or two) and then settles back into breathing. */
const settles: Partial<Record<DotMood, [token: string, fallback: number, rounds: number]>> = {
  greet: ["--motion-dot-greet", 2600, 1],
  happy: ["--motion-dot-happy", 1040, 2],
  confused: ["--motion-dot-confused", 3200, 1],
};

/**
 * "Pitaj Dota" (board RacPocetna): Dot answers with the help centre's own topics, the same texts
 * and links as /pomoc. A question it cannot place gets no made-up answer: Dot says it does not
 * know yet and sends the question on to the search and to the help centre. Nothing is sent
 * anywhere while typing; the answer is worked out on this page.
 */
export function HomeAskDot() {
  const t = useT();
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<DotReply | null>(null);
  const [mood, setMood] = useState<DotMood>("greet");
  const typing = question.trim() !== "" && question.trim() !== reply?.question;
  const shown: DotMood = typing ? "listen" : mood;

  useEffect(() => {
    const plan = settles[mood];
    if (!plan) return;
    const [token, fallback, rounds] = plan;
    const timer = window.setTimeout(() => setMood("idle"), tokenMs(token, fallback) * rounds);
    return () => window.clearTimeout(timer);
  }, [mood]);

  function answer(next: DotReply | null) {
    if (!next) return;
    setReply(next);
    setMood(next.kind === "topic" ? "happy" : "confused");
  }
  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = askDot(question);
    answer(next);
    if (next) setQuestion(next.question);
  }

  const topic = reply?.kind === "topic" ? reply : null;
  const content = topic ? helpTopicContent(topic.topic, IS_PLAY_EDITION) : null;
  return (
    <section className={`${styles.card} ${styles.dot}`} aria-labelledby="home-dot-title">
      <div className={styles.dotHead}>
        <h2 id="home-dot-title">{t("Pitaj Dota")}</h2>
        <span className={styles.dotRole}>{t("savjetnik")}</span>
      </div>
      <div className={styles.dotTalk}>
        <DotCharacter
          className={styles.dotFigure}
          mood={shown}
          look={typing ? dotLook(question.length) : undefined}
        />
        <div className={styles.bubble} aria-live="polite">
          {typing ? (
            <p>{t("Slušam… Napiši šta ti treba, pa ću ti pokazati gdje i kako.")}</p>
          ) : topic && content ? (
            <>
              <span className={styles.bubbleQuestion}>
                <bdi>{topic.question}</bdi>
              </span>
              <p>{t(content.answer)}</p>
              <ul className={styles.bubbleLinks}>
                {helpLinks(content.links, false).map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} prefetch={false}>
                      {t(link.label)}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href={`/pomoc?tema=${topic.topic}`} prefetch={false}>
                    {t("Više u pomoći")}
                  </Link>
                </li>
              </ul>
            </>
          ) : reply ? (
            <>
              <span className={styles.bubbleQuestion}>
                <bdi>{reply.question}</bdi>
              </span>
              <p>{t("To još ne znam. Mogu te poslati na pretragu ili u pomoć.")}</p>
              <ul className={styles.bubbleLinks}>
                <li>
                  <Link
                    href={`/pretraga?${new URLSearchParams({ q: reply.question })}`}
                    prefetch={false}
                  >
                    {t("Traži u djelatnostima")}
                  </Link>
                </li>
                <li>
                  <Link href="/pomoc" prefetch={false}>
                    {t("Otvori pomoć")}
                  </Link>
                </li>
              </ul>
            </>
          ) : (
            <p>
              {t(
                "Selam! Ja sam Dot, savjetnik AhiBizza. Pitaj me kako naći uslugu, zakazati termin ili objaviti djelatnost.",
              )}
            </p>
          )}
        </div>
      </div>
      <form className={styles.ask} onSubmit={ask}>
        <label className={styles.srOnly} htmlFor="home-dot-question">
          {t("Pitanje za Dota")}
        </label>
        <input
          id="home-dot-question"
          className={styles.askField}
          type="text"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={t("Napiši Dotu…")}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button type="submit" className={styles.askSend} aria-label={t("Pošalji pitanje")}>
          <Icon name="arrow" />
        </button>
      </form>
      <div className={styles.suggestions}>
        {dotSuggestions.map((suggestion) => (
          <button
            key={suggestion.topic}
            type="button"
            aria-pressed={reply?.kind === "topic" && reply.topic === suggestion.topic}
            onClick={() => {
              setQuestion("");
              answer({ kind: "topic", topic: suggestion.topic, question: t(suggestion.label) });
            }}
          >
            {t(suggestion.label)}
          </button>
        ))}
      </div>
      <p className={styles.dotNote}>{t("Dot kaže kad nešto ne zna i šalje te na pravu stranu.")}</p>
    </section>
  );
}
