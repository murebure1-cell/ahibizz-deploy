"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { IS_PLAY_EDITION } from "../../../lib/distribution";
import { helpLinks, helpTopic, helpTopicContent } from "../../../lib/help-center";
import {
  askDot,
  type DotReply,
  dotLook,
  dotQuestionMax,
  dotSuggestions,
} from "../../../lib/home-dot";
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
 * "Pitaj AhiDota" (board RacPocetna). Dot first answers with the help centre's own topics, the same
 * texts and links as /pomoc, worked out on this page. A question those do not place goes, for a
 * signed-in person, to the server (server/dot): Claude answers in a sentence or two and may name
 * a help topic or the words for the search. Without an answer Dot says it does not know yet and
 * sends the question on to the search and to the help centre. Nothing is sent while typing.
 */
export function HomeAskDot({
  accountId = null,
  plain = false,
}: {
  accountId?: string | null;
  /** Inside the phone's sheet, which has the title and the surface already. */
  plain?: boolean;
}) {
  const t = useT();
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<DotReply | null>(null);
  const [mood, setMood] = useState<DotMood>("greet");
  const asking = reply?.kind === "asking";
  const typing = !asking && question.trim() !== "" && question.trim() !== reply?.question;
  const shown: DotMood = typing ? "listen" : mood;

  useEffect(() => {
    const plan = settles[mood];
    if (!plan) return;
    const [token, fallback, rounds] = plan;
    const timer = window.setTimeout(() => setMood("idle"), tokenMs(token, fallback) * rounds);
    return () => window.clearTimeout(timer);
  }, [mood]);

  function answer(next: DotReply) {
    setReply(next);
    setMood(next.kind === "topic" || next.kind === "model" ? "happy" : "confused");
  }
  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (asking) return;
    const next = askDot(question);
    if (!next) return;
    setQuestion(next.question);
    if (next.kind !== "unknown" || !accountId) return answer(next);
    setReply({ kind: "asking", question: next.question });
    setMood("think");
    let got: DotReply = next;
    try {
      const response = await fetch("/api/dot", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
        body: JSON.stringify({ question: next.question }),
      });
      if (response.status === 429) got = { kind: "limit", question: next.question };
      else if (response.ok) {
        const data = (await response.json()) as Record<string, unknown>;
        if (typeof data.answer === "string")
          got = {
            kind: "model",
            question: next.question,
            answer: data.answer,
            topic: helpTopic(data.topic),
            search: typeof data.search === "string" && data.search ? data.search : null,
          };
      }
    } catch {
      // No connection: Dot's own "I do not know yet" stands.
    }
    answer(got);
  }

  const answered = reply?.kind === "topic" || reply?.kind === "model" ? reply : null;
  const content = answered?.topic ? helpTopicContent(answered.topic, IS_PLAY_EDITION) : null;
  return (
    <section
      className={plain ? styles.dotPlain : `${styles.card} ${styles.dot}`}
      aria-label={t("Pitaj AhiDota")}
    >
      {!plain && (
        <div className={styles.dotHead}>
          <h2>{t("Pitaj AhiDota")}</h2>
          <span className={styles.dotRole}>{t("savjetnik")}</span>
        </div>
      )}
      <div className={styles.dotTalk}>
        <DotCharacter
          className={styles.dotFigure}
          mood={shown}
          look={typing ? dotLook(question.length) : undefined}
        />
        <div className={styles.bubble} aria-live="polite">
          {typing ? (
            <p>{t("Slušam… Napiši šta ti treba, pa ću ti pokazati gdje i kako.")}</p>
          ) : asking ? (
            <>
              <span className={styles.bubbleQuestion}>
                <bdi>{reply.question}</bdi>
              </span>
              <p>{t("Razmišljam…")}</p>
            </>
          ) : answered ? (
            <>
              <span className={styles.bubbleQuestion}>
                <bdi>{answered.question}</bdi>
              </span>
              {/* The model writes in the language of the question; the help text is translated. */}
              <p>
                {answered.kind === "model" ? answered.answer : content ? t(content.answer) : ""}
              </p>
              <ul className={styles.bubbleLinks}>
                {answered.kind === "model" && answered.search && (
                  <li>
                    <Link
                      href={`/pretraga?${new URLSearchParams({ q: answered.search })}`}
                      prefetch={false}
                    >
                      {t("Traži u djelatnostima")}
                    </Link>
                  </li>
                )}
                {content &&
                  helpLinks(content.links, false).map((link) => (
                    <li key={link.href}>
                      <Link href={link.href} prefetch={false}>
                        {t(link.label)}
                      </Link>
                    </li>
                  ))}
                {answered.topic && (
                  <li>
                    <Link href={`/pomoc?tema=${answered.topic}`} prefetch={false}>
                      {t("Više u pomoći")}
                    </Link>
                  </li>
                )}
              </ul>
            </>
          ) : reply ? (
            <>
              <span className={styles.bubbleQuestion}>
                <bdi>{reply.question}</bdi>
              </span>
              <p>
                {reply.kind === "limit"
                  ? t("Danas si me već dosta pitao. Javi se sutra; dotad su tu pretraga i pomoć.")
                  : t("To još ne znam. Mogu te poslati na pretragu ili u pomoć.")}
              </p>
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
                "Selam! Ja sam AhiDot, savjetnik AhiBizza. Pitaj me kako naći uslugu, zakazati termin ili objaviti djelatnost.",
              )}
            </p>
          )}
        </div>
      </div>
      <form className={styles.ask} onSubmit={ask}>
        <label className={styles.srOnly} htmlFor="home-dot-question">
          {t("Pitanje za AhiDota")}
        </label>
        <input
          id="home-dot-question"
          className={styles.askField}
          type="text"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={t("Napiši AhiDotu…")}
          maxLength={dotQuestionMax}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button
          type="submit"
          className={styles.askSend}
          aria-label={t("Pošalji pitanje")}
          disabled={asking}
        >
          <Icon name="arrow" />
        </button>
      </form>
      <div className={styles.suggestions}>
        {dotSuggestions.map((suggestion) => (
          <button
            key={suggestion.topic}
            type="button"
            aria-pressed={reply?.kind === "topic" && reply.topic === suggestion.topic}
            disabled={asking}
            onClick={() => {
              setQuestion("");
              answer({ kind: "topic", topic: suggestion.topic, question: t(suggestion.label) });
            }}
          >
            {t(suggestion.label)}
          </button>
        ))}
      </div>
      <p className={styles.dotNote}>
        {t("AhiDot kaže kad nešto ne zna i šalje te na pravu stranu.")}
      </p>
    </section>
  );
}
