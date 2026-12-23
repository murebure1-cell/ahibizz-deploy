"use client";

import { useActionState, useState } from "react";
import { supportAnswerLimit } from "../../lib/support-requests";
import { PanelItem, PanelList, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { answerQuestion, closeRequest } from "./report-actions";
import styles from "./reports.module.css";

/** What was typed and not yet sent, by question: a look at another case does not lose it. */
const drafts = new Map<string, string>();

/** The answer to a question: written here or taken from the ready ones, then sent and closed. */
export function AnswerForm({
  id,
  operatorId,
  ready,
}: {
  id: string;
  operatorId: string;
  /** The questions and answers of Pomoć. */
  ready: { question: string; answer: string }[];
}) {
  const [words, setWords] = useState(() => drafts.get(id) ?? "");
  const [error, send, sending] = useActionState(answerQuestion, "");
  const [choosing, setChoosing] = useState(false);
  function write(text: string) {
    drafts.set(id, text);
    setWords(text);
  }
  return (
    <>
      <form action={send} className={styles.form}>
        <input type="hidden" name="operator" value={operatorId} />
        <input type="hidden" name="id" value={id} />
        <label className={styles.answer}>
          <span>Odgovor ide na email i u obavijesti</span>
          <textarea
            className={panel.input}
            name="answer"
            rows={5}
            maxLength={supportAnswerLimit}
            required
            value={words}
            onChange={(event) => write(event.target.value)}
          />
        </label>
        {error && (
          <p className={panel.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button type="submit" className={panel.main} disabled={sending || !words.trim()}>
            {sending ? "Šaljem…" : "Pošalji i zatvori"}
          </button>
          <button
            type="submit"
            className={panel.quiet}
            formAction={closeRequest}
            formNoValidate
            disabled={sending}
          >
            Zatvori bez odgovora
          </button>
          <button
            type="button"
            className={`${panel.quiet} ${styles.end}`}
            onClick={() => setChoosing(true)}
          >
            Gotovi odgovori
          </button>
        </div>
      </form>
      <Sheet
        open={choosing}
        onClose={() => setChoosing(false)}
        title="Gotovi odgovori"
        closeLabel="Zatvori"
      >
        <PanelList>
          {ready.map(({ question, answer }) => (
            <PanelItem
              key={question}
              title={question}
              sub={answer}
              chevron={false}
              onClick={() => {
                // Added under what is already typed, never over it.
                write([words.trim(), answer].filter(Boolean).join("\n\n"));
                setChoosing(false);
              }}
            />
          ))}
        </PanelList>
      </Sheet>
    </>
  );
}
