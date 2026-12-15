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
import { SendGlyph } from "../../messaging/SendGlyph";
import chat from "./ask-dot.module.css";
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
  // What Dot says now, the question it answers and where it sends: one model for both looks.
  const asked = typing ? null : (reply?.question ?? null);
  const said = typing
    ? t("Slušam… Napiši šta ti treba, pa ću ti pokazati gdje i kako.")
    : asking
      ? t("Razmišljam…")
      : answered
        ? // The model writes in the language of the question; the help text is translated.
          answered.kind === "model"
          ? answered.answer
          : content
            ? t(content.answer)
            : ""
        : reply
          ? reply.kind === "limit"
            ? t("Danas je bilo dosta pitanja. Javi se sutra; dotad su tu pretraga i pomoć.")
            : t("To još ne znam. Mogu te poslati na pretragu ili u pomoć.")
          : t(
              "Selam! Ja sam AhiDot, savjetnik AhiBizza. Pitaj me kako naći uslugu, zakazati termin ili objaviti djelatnost.",
            );
  const links: { href: string; label: string; icon: "search" | "help" }[] =
    typing || asking || !reply
      ? []
      : answered
        ? [
            ...(answered.kind === "model" && answered.search
              ? [
                  {
                    href: `/pretraga?${new URLSearchParams({ q: answered.search })}`,
                    label: t("Traži u djelatnostima"),
                    icon: "search" as const,
                  },
                ]
              : []),
            ...(content
              ? helpLinks(content.links, false).map((link) => ({
                  href: link.href,
                  label: t(link.label),
                  icon: "help" as const,
                }))
              : []),
            ...(answered.topic
              ? [
                  {
                    href: `/pomoc?tema=${answered.topic}`,
                    label: t("Više u pomoći"),
                    icon: "help" as const,
                  },
                ]
              : []),
          ]
        : [
            {
              href: `/pretraga?${new URLSearchParams({ q: reply.question })}`,
              label: t("Traži u djelatnostima"),
              icon: "search",
            },
            { href: "/pomoc", label: t("Otvori pomoć"), icon: "help" },
          ];
  const form = (
    <form className={plain ? chat.compose : styles.ask} onSubmit={ask}>
      <label className={styles.srOnly} htmlFor="home-dot-question">
        {t("Pitanje za AhiDota")}
      </label>
      <input
        id="home-dot-question"
        className={plain ? undefined : styles.askField}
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
        className={plain ? chat.send : styles.askSend}
        aria-label={t("Pošalji pitanje")}
        disabled={asking}
      >
        {plain ? <SendGlyph /> : <Icon name="arrow" />}
      </button>
    </form>
  );
  const suggestions = (
    <div className={plain ? chat.chips : styles.suggestions}>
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
  );

  // In the phone's sheet, as drawn (KomunikacijaApp "ahidot", 2026-12-14): Dot's face and name,
  // his greeting and the suggestions, the question asked on the right and his answer on the left
  // with where to go next, and the field at the foot.
  if (plain)
    return (
      <section className={chat.chat} aria-label={t("Pitaj AhiDota")}>
        <div className={chat.head}>
          <DotCharacter
            className={chat.figure}
            mood={shown}
            look={typing ? dotLook(question.length) : undefined}
          />
          <strong>{t("AhiDot")}</strong>
          <span>{t("Savjetnik AhiBizza")}</span>
        </div>
        <div className={chat.talk} aria-live="polite">
          <p className={chat.bubble}>
            {t(
              "Selam! Ja sam AhiDot, savjetnik AhiBizza. Pitaj me kako naći uslugu, zakazati termin ili objaviti djelatnost.",
            )}
          </p>
          {suggestions}
          {asked !== null && (
            <p className={chat.bubble} data-me="">
              <bdi>{asked}</bdi>
            </p>
          )}
          {(reply || typing) && (
            <p className={chat.bubble} data-waiting={typing || asking || undefined}>
              {said}
            </p>
          )}
          {links.length > 0 && (
            <ul className={chat.links}>
              {links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} prefetch={false}>
                    <Icon name={link.icon} />
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className={chat.note}>
            {t("AhiDot kaže kad nešto ne zna i šalje te na pravu stranu.")}
          </p>
        </div>
        {form}
      </section>
    );

  return (
    <section className={`${styles.card} ${styles.dot}`} aria-label={t("Pitaj AhiDota")}>
      <div className={styles.dotHead}>
        <h2>{t("Pitaj AhiDota")}</h2>
        <span className={styles.dotRole}>{t("savjetnik")}</span>
      </div>
      <div className={styles.dotTalk}>
        <DotCharacter
          className={styles.dotFigure}
          mood={shown}
          look={typing ? dotLook(question.length) : undefined}
        />
        <div className={styles.bubble} aria-live="polite">
          {asked !== null && (
            <span className={styles.bubbleQuestion}>
              <bdi>{asked}</bdi>
            </span>
          )}
          <p>{said}</p>
          {links.length > 0 && (
            <ul className={styles.bubbleLinks}>
              {links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} prefetch={false}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {form}
      {suggestions}
      <p className={styles.dotNote}>
        {t("AhiDot kaže kad nešto ne zna i šalje te na pravu stranu.")}
      </p>
    </section>
  );
}
