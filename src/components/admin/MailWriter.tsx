"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { adminActorRequest, responseData } from "../../lib/admin-responses";
import {
  isEmail,
  type MailDraft,
  type MailTemplate,
  mailLimits,
  openFields,
} from "../../lib/mailbox";
import { phArrowUp, phArticle, phImage, phPaperPlaneTilt, phPlus, phX } from "../ph-icons";
import { Ph, panel } from "../ui/Panel";
import { MailTemplatePicker } from "./MailTemplates";
import { MailText, type MailTextHandle } from "./MailText";
import styles from "./mailbox.module.css";

export type Written = Pick<MailDraft, "to" | "subject" | "body">;
export const draftsPath = "/api/admin/posta/nacrti";

/** What was typed is kept as a draft by itself, a moment after the last letter. */
export function useMailDraft(
  accountId: string,
  start: MailDraft,
  onSaved: (id: string, draft: MailDraft | null) => void,
) {
  const [draft, setDraft] = useState(start);
  const [failed, setFailed] = useState(false);
  const latest = useRef(start);
  const kept = useRef(JSON.stringify(start));
  const known = useRef(Boolean(start.updatedAt));
  const queue = useRef<Promise<void>>(Promise.resolve());
  const saved = useRef(onSaved);
  saved.current = onSaved;

  /** One after another, so an older text never lands over a newer one. */
  const save = useCallback(() => {
    const run = queue.current.then(async () => {
      const now = latest.current;
      const words = JSON.stringify(now);
      if (words === kept.current) return;
      const { updatedAt: _, ...body } = now;
      const empty = !now.body.trim() && (now.answers || (!now.to && !now.subject.trim()));
      if (empty && !known.current) return;
      await adminActorRequest(accountId)(draftsPath, {
        method: empty ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(empty ? { id: now.id } : body),
        keepalive: true,
      }).then(responseData);
      kept.current = words;
      known.current = !empty;
      setFailed(false);
      saved.current(now.id, empty ? null : { ...now, updatedAt: new Date().toISOString() });
    });
    queue.current = run.catch(() => setFailed(true));
    return run;
  }, [accountId]);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const change = useCallback(
    (part: Partial<Written>) => {
      latest.current = { ...latest.current, ...part };
      setDraft(latest.current);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save().catch(() => {}), 900);
    },
    [save],
  );
  const leaving = useRef(false);
  const [locked, setLocked] = useState(false);
  /** The sender takes the draft over, once: nothing more is typed or saved from here. */
  const hand = useCallback(
    (over: (draft: MailDraft) => void) => {
      if (leaving.current) return;
      leaving.current = true;
      setLocked(true);
      save().then(
        () => {
          clearTimeout(timer.current);
          kept.current = JSON.stringify(latest.current);
          over({ ...latest.current, updatedAt: new Date().toISOString() });
        },
        () => {
          leaving.current = false;
          setLocked(false);
        },
      );
    },
    [save],
  );
  useEffect(() => {
    const leave = () => {
      clearTimeout(timer.current);
      void save().catch(() => {});
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [save]);
  return { draft, change, hand, locked, failed };
}

/** The text with what stands under it: a template, files, what is still to be filled, "Pošalji". */
export function MailWriter({
  draft,
  templates,
  known,
  files,
  placeholder,
  failed,
  locked,
  busy,
  onChange,
  onFiles,
  onSend,
  top,
}: {
  draft: MailDraft;
  templates: readonly MailTemplate[];
  /** What is known about the reader, put into the fields of the same name. */
  known: Record<string, string>;
  files: readonly File[];
  placeholder: string;
  failed: boolean;
  /** This one is leaving. */
  locked: boolean;
  /** Another letter is on its way: one at a time, so its undo stays in sight. */
  busy: boolean;
  onChange: (part: Partial<Written>) => void;
  onFiles: (files: File[]) => void;
  onSend: () => void;
  top?: (send: ReactNode) => ReactNode;
}) {
  const [picking, setPicking] = useState(false);
  const [round, setRound] = useState(0);
  const [refused, setRefused] = useState("");
  const text = useRef<MailTextHandle>(null);
  const input = useRef<HTMLInputElement>(null);
  const left = openFields(draft).length;
  const long = draft.body.length > mailLimits.body;
  const ready =
    !busy &&
    !locked &&
    !left &&
    !long &&
    Boolean(draft.body.trim() && draft.subject.trim()) &&
    isEmail(draft.to);
  const fill = (words: string) =>
    words.replace(/\{\{([^{}\n]+)\}\}/g, (whole, name: string) => known[name] ?? whole);

  function add(list: FileList | null) {
    const next = [...files, ...(list ?? [])];
    const size = next.reduce((sum, file) => sum + file.size, 0);
    if (next.length > mailLimits.files) setRefused(`Najviše ${mailLimits.files} priloga.`);
    else if (size > mailLimits.bytes) setRefused("Prilozi zajedno mogu imati najviše 10 MB.");
    else {
      setRefused("");
      onFiles(next);
    }
    if (input.current) input.current.value = "";
  }
  return (
    <>
      {top?.(
        <button
          type="button"
          className={styles.glass}
          data-go=""
          aria-label="Pošalji"
          disabled={!ready}
          onClick={onSend}
        >
          <Ph icon={phArrowUp} size={20} />
        </button>,
      )}
      <MailText
        key={round}
        ref={text}
        initial={draft.body}
        label="Tekst maila"
        placeholder={placeholder}
        locked={locked}
        onChange={(body) => onChange({ body })}
      />
      {files.length > 0 && (
        <ul className={styles.files}>
          {files.map((file, index) => (
            <li key={`${file.name}-${file.lastModified}-${file.size}`} className={styles.held}>
              <Ph icon={phImage} size={20} />
              <span>
                {file.name}, {fileSize(file.size)}
              </span>
              <button
                type="button"
                className={panel.round}
                aria-label={`Ukloni ${file.name}`}
                onClick={() => onFiles(files.filter((_, at) => at !== index))}
              >
                <Ph icon={phX} size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {(refused || failed || long) && (
        <p className={styles.trouble} role="alert">
          {refused ||
            (long
              ? `Tekst može imati najviše ${mailLimits.body} znakova.`
              : "Nacrt nije sačuvan. Provjeri internet.")}
        </p>
      )}
      <div className={styles.foot}>
        <button type="button" className={panel.quiet} onClick={() => setPicking(true)}>
          <Ph icon={phArticle} size={18} />
          Šablon
        </button>
        <button
          type="button"
          className={panel.round}
          aria-label="Dodaj prilog"
          onClick={() => input.current?.click()}
        >
          <Ph icon={phPlus} size={20} />
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          onChange={(event) => add(event.target.files)}
        />
        <span className={styles.space} />
        <output className={styles.left}>
          {left > 0 && (
            <>
              <span className={panel.wide}>
                {left === 1 ? "Popuni još 1 polje" : `Popuni još ${left} polja`}
              </span>
              <span className={panel.narrow}>Polja: {left}</span>
            </>
          )}
        </output>
        <button
          type="button"
          className={`${panel.main} ${styles.send}`}
          data-moved={top ? "" : undefined}
          disabled={!ready}
          onClick={onSend}
        >
          <Ph icon={phPaperPlaneTilt} size={18} />
          <Ph icon={phArrowUp} size={20} />
          <span>Pošalji</span>
        </button>
      </div>
      <MailTemplatePicker
        open={picking}
        templates={templates}
        onClose={() => setPicking(false)}
        onPick={(template) => {
          setPicking(false);
          // An answer keeps the subject of its conversation.
          onChange({
            body: fill(template.body),
            ...(draft.answers ? {} : { subject: fill(template.subject) }),
          });
          setRound((value) => value + 1);
        }}
      />
    </>
  );
}

export const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
