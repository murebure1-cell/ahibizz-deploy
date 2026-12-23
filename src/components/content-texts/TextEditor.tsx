"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AdminRequestError,
  adminActorRequest,
  errorMessage,
  responseData,
} from "../../lib/admin-responses";
import {
  type ContentText,
  contentTextLimit,
  type TextWords,
  wordsNow,
  wordsProblem,
} from "../../lib/content-texts";
import { isRtl, type Locale, locales } from "../../lib/i18n/locales";
import { placeholders, translatedLocales } from "../../lib/landing-editor";
import styles from "../admin/content-admin.module.css";
import { panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";

const languages: Record<Locale, string> = {
  bs: "Bosanski",
  en: "Engleski",
  de: "Njemački",
  ar: "Arapski",
  tr: "Turski",
};
const blank: Record<Locale, string> = { bs: "", en: "", de: "", ar: "", tr: "" };
/** A text as it was opened: one saved meanwhile is another, so old words do not cover new ones. */
const opened = ({ built, updatedAt }: ContentText) => `${updatedAt} ${built.bs}`;

/**
 * One text of the website in its five languages. Nothing changes before "Sačuvaj"; then the
 * website says it at once. An emptied field returns to the built words.
 */
export function TextEditor({
  accountId,
  title,
  text,
  onClose,
  onChanged,
}: {
  accountId: string;
  title: string;
  text: ContentText | null;
  onClose: () => void;
  /** The text was changed, here or meanwhile somewhere else: the list reads it again. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const [words, setWords] = useState(blank);
  const [hold, setHold] = useState(false);
  const [state, setState] = useState<"idle" | "translating" | "saving">("idle");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  // Words not saved yet: a sheet closed by accident opens with them again.
  const unsaved = useRef(new Map<string, Record<Locale, string>>());
  // An answer that arrives after the sheet was closed must not touch the next text's fields.
  const shown = useRef(text);
  shown.current = text;
  useEffect(() => {
    if (!text) return;
    const left = unsaved.current.get(opened(text));
    setWords(left ?? wordsNow(text));
    setHold(translatedLocales.some((locale) => text.changed[locale] === text.built[locale]));
    setState("idle");
    setError("");
    setNote(left ? "Ove izmjene još nisu sačuvane." : "");
    setSaved(false);
  }, [text]);
  function write(text: ContentText, next: Record<Locale, string>) {
    unsaved.current.set(opened(text), next);
    if (shown.current === text) setWords(next);
  }

  async function send(path: string, body: object) {
    setError("");
    setNote("");
    return responseData(
      await adminActorRequest(accountId)(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  }
  async function translate(text: ContentText) {
    setState("translating");
    try {
      const answer = await send("/api/admin/tekstovi/prijevod", {
        source: text.built.bs,
        bs: words.bs,
      });
      const made = answer.words as TextWords;
      write(text, { ...words, ...made });
      if (shown.current !== text) return;
      const missing = translatedLocales.filter((locale) => !made[locale]);
      setNote(
        missing.length === 0
          ? "Prijevodi su upisani. Pročitaj ih pa sačuvaj."
          : missing.length === translatedLocales.length
            ? "Prijevod trenutno nije dostupan. Upiši ga u polja."
            : `Nije prevedeno: ${missing.map((locale) => languages[locale].toLowerCase()).join(", ")}.`,
      );
    } catch (failure) {
      if (shown.current !== text) return;
      setError(errorMessage(failure));
    }
    setState("idle");
  }
  async function save(text: ContentText) {
    setState("saving");
    try {
      await send("/api/admin/tekstovi", {
        source: text.built.bs,
        words,
        hold,
        expected: text.updatedAt,
      });
      unsaved.current.delete(opened(text));
      onChanged();
      if (shown.current === text) onClose();
      setSaved(true);
      // The pages this browser already holds still have the old words.
      router.refresh();
    } catch (failure) {
      const stale = failure instanceof AdminRequestError && failure.status === 409;
      if (stale) onChanged();
      if (shown.current !== text) return;
      setError(
        stale
          ? "Ovaj tekst je u međuvremenu izmijenjen. Zatvori ga i otvori ponovo."
          : errorMessage(failure),
      );
      setState("idle");
    }
  }

  return (
    <>
      {saved && (
        <p className={panel.done} role="status">
          Sačuvano. Web stranica to već pokazuje.
        </p>
      )}
      <Sheet open={text !== null} onClose={onClose} title={title} closeLabel="Zatvori">
        {text && (
          <Fields
            text={text}
            words={words}
            onWords={(locale, said) => write(text, { ...words, [locale]: said })}
            hold={hold}
            onHold={setHold}
            state={state}
            error={error}
            note={note}
            onTranslate={() => void translate(text)}
            onBuilt={() => {
              write(text, text.built);
              setNote("Vraćen je ugrađeni tekst. Na webu će biti kad ga sačuvaš.");
            }}
            onSave={() => void save(text)}
          />
        )}
      </Sheet>
    </>
  );
}

function Fields({
  text: { built },
  words,
  onWords,
  hold,
  onHold,
  state,
  error,
  note,
  onTranslate,
  onBuilt,
  onSave,
}: {
  text: ContentText;
  words: Record<Locale, string>;
  onWords: (locale: Locale, words: string) => void;
  hold: boolean;
  onHold: (hold: boolean) => void;
  state: "idle" | "translating" | "saving";
  error: string;
  note: string;
  onTranslate: () => void;
  onBuilt: () => void;
  onSave: () => void;
}) {
  const busy = state !== "idle";
  const said = (locale: Locale) => words[locale].trim();
  const asBuilt = (locale: Locale) => !said(locale) || said(locale) === built[locale];
  const problems = Object.fromEntries(
    locales.map((locale) => [locale, said(locale) && wordsProblem(built.bs, said(locale))]),
  );
  return (
    <>
      {placeholders(built.bs).length > 0 && (
        <p className={panel.lead}>
          Dijelove u vitičastim zagradama stranica zamijeni imenom ili brojem. Ostavi ih kako jesu.
        </p>
      )}
      {locales.map((locale) => (
        <div key={locale} className={panel.field}>
          <label className={panel.field}>
            <span>{languages[locale]}</span>
            <textarea
              className={panel.input}
              lang={locale}
              dir={isRtl(locale) ? "rtl" : "ltr"}
              value={words[locale]}
              placeholder={built[locale]}
              maxLength={contentTextLimit}
              rows={Math.min(8, Math.max(2, Math.ceil(words[locale].length / 45)))}
              disabled={busy}
              aria-invalid={problems[locale] ? true : undefined}
              aria-describedby={problems[locale] ? `tekst-${locale}` : undefined}
              onChange={(event) => onWords(locale, event.target.value)}
            />
          </label>
          {problems[locale] && (
            <p id={`tekst-${locale}`} className={panel.error}>
              {problems[locale]}
            </p>
          )}
          {locale === "bs" && !asBuilt("bs") && (
            <>
              <p className={panel.lead}>Ostali jezici ostaju kako jesu dok ih ne promijeniš.</p>
              <button
                type="button"
                className={panel.quiet}
                disabled={busy || Boolean(problems.bs)}
                onClick={onTranslate}
              >
                {state === "translating" ? "Prevodim…" : "Prevedi"}
              </button>
            </>
          )}
        </div>
      ))}
      {!asBuilt("bs") && translatedLocales.some(asBuilt) && (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={hold}
            disabled={busy}
            onChange={(event) => onHold(event.target.checked)}
          />
          Stari prijevodi i dalje važe
        </label>
      )}
      {note && (
        <p className={panel.lead} role="status">
          {note}
        </p>
      )}
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      {!locales.every(asBuilt) && (
        <button type="button" className={panel.quiet} disabled={busy} onClick={onBuilt}>
          Vrati ugrađeni tekst
        </button>
      )}
      <button
        type="button"
        className={panel.main}
        disabled={busy || locales.some((locale) => problems[locale])}
        onClick={onSave}
      >
        {state === "saving" ? "Čuvam…" : "Sačuvaj"}
      </button>
    </>
  );
}
