"use client";

import { useEffect, useRef, useState } from "react";
import { adminActorRequest, errorMessage, responseData } from "../../lib/admin-responses";
import { type MailTemplate, mailField, mailLimits } from "../../lib/mailbox";
import { phCaretLeft, phTrash, phX } from "../ph-icons";
import { PanelSearch, Ph, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { MailText, type MailTextHandle } from "./MailText";
import styles from "./mailbox.module.css";

export const templatesPath = "/api/admin/posta/sabloni";

/** A text to look at, its fields in yellow. */
export function FieldWords({ text, plain }: { text: string; plain?: boolean }) {
  const parts = text.split(mailField);
  return parts.map((part, index) =>
    index % 2 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text have no other name.
      <mark key={index} className={plain ? undefined : styles.field}>
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function TemplateList({
  templates,
  current,
  onChoose,
}: {
  templates: readonly MailTemplate[];
  current: string | undefined;
  onChoose: (template: MailTemplate) => void;
}) {
  return [...new Set(templates.map((template) => template.category))].map((category) => (
    <section key={category} aria-label={category}>
      <h2 className={styles.day}>{category}</h2>
      <div className={styles.group}>
        {templates
          .filter((template) => template.category === category)
          .map((template) => (
            <button
              key={template.id}
              type="button"
              className={styles.template}
              aria-current={template.id === current || undefined}
              onClick={() => onChoose(template)}
            >
              {template.name}
            </button>
          ))}
      </div>
    </section>
  ));
}

/** "Izaberi šablon": on a computer with the text beside the list, on a phone a sheet from below. */
export function MailTemplatePicker({
  open,
  templates,
  onClose,
  onPick,
}: {
  open: boolean;
  templates: readonly MailTemplate[];
  onClose: () => void;
  onPick: (template: MailTemplate) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<string>();
  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) element?.showModal();
    if (!open && element?.open) element.close();
  }, [open]);
  const words = q.trim().toLowerCase();
  const found = templates.filter(({ name, body }) =>
    `${name} ${body}`.toLowerCase().includes(words),
  );
  const shown = found.find(({ id }) => id === chosen) ?? found[0];
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the dialog by itself.
    <dialog
      ref={dialog}
      className={styles.picker}
      aria-label="Izaberi šablon"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className={styles.pickerIn}>
        <div className={styles.pickerList}>
          <span className={styles.grabber} aria-hidden="true" />
          <div className={styles.bar} data-still="">
            <button type="button" className={styles.glass} aria-label="Zatvori" onClick={onClose}>
              <Ph icon={phX} size={20} />
            </button>
            <b>Šabloni</b>
            <span />
          </div>
          <PanelSearch label="Traži šablon" placeholder="Traži šablon" value={q} onChange={setQ} />
          <TemplateList
            templates={found}
            current={shown?.id}
            onChoose={(template) => {
              // A phone has no room for the text beside the list: the tap already picks.
              if (window.matchMedia("(max-width: 900px)").matches) onPick(template);
              else setChosen(template.id);
            }}
          />
          {!shown && <p className={panel.empty}>Nema šablona s tom riječju.</p>}
        </div>
        <div className={styles.pickerView}>
          <div>
            {shown && (
              <>
                <h2 className={styles.subject}>
                  <FieldWords text={shown.subject} />
                </h2>
                <p>
                  <FieldWords text={shown.body} />
                </p>
              </>
            )}
          </div>
          <div className={styles.foot}>
            <button type="button" className={panel.quiet} onClick={onClose}>
              Odustani
            </button>
            <button
              type="button"
              className={panel.main}
              disabled={!shown}
              onClick={() => shown && onPick(shown)}
            >
              Ubaci šablon
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

const readyFields = ["ime na profilu", "djelatnost", "dan", "razlog"];
const blank: MailTemplate = {
  id: "novi",
  category: "Moji šabloni",
  name: "",
  subject: "",
  body: "",
};

export function MailTemplates({
  accountId,
  templates,
  open,
  onOpen,
  onWrite,
  onChanged,
}: {
  accountId: string;
  templates: readonly MailTemplate[];
  /** The one in the address; without it a computer shows the first. */
  open: string | null;
  onOpen: (id: string | null) => void;
  onWrite: (id: string) => void;
  onChanged: (id: string, template: MailTemplate | null) => void;
}) {
  const shown =
    open === "novi" ? blank : (templates.find(({ id }) => id === open) ?? templates[0] ?? blank);
  return (
    <div className={styles.templates} data-open={open ? "" : undefined}>
      <div className={styles.pane}>
        <div className={styles.list}>
          <TemplateList
            templates={templates}
            current={shown.id}
            onChoose={(template) => onOpen(template.id)}
          />
        </div>
      </div>
      <TemplateEditor
        key={shown.id}
        accountId={accountId}
        template={shown}
        onBack={() => onOpen(null)}
        onOpen={onOpen}
        onWrite={onWrite}
        onChanged={onChanged}
      />
    </div>
  );
}

function TemplateEditor({
  accountId,
  template,
  onBack,
  onOpen,
  onWrite,
  onChanged,
}: {
  accountId: string;
  template: MailTemplate;
  onBack: () => void;
  onOpen: (id: string | null) => void;
  onWrite: (id: string) => void;
  onChanged: (id: string, template: MailTemplate | null) => void;
}) {
  const [words, setWords] = useState(template);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const [asking, setAsking] = useState<"field" | "delete" | null>(null);
  const [own, setOwn] = useState("");
  const text = useRef<MailTextHandle>(null);
  const fresh = template.id === "novi";
  const changed = (["name", "subject", "body"] as const).some(
    (key) => words[key] !== template[key],
  );
  const full = [words.name, words.subject, words.body].every((value) => value.trim());
  const change = (part: Partial<MailTemplate>) => {
    setNotice(null);
    setWords((now) => ({ ...now, ...part }));
  };
  async function send(method: "POST" | "DELETE") {
    setBusy(true);
    setNotice(null);
    try {
      const { id: _, ...rest } = words;
      const answer = await responseData(
        await adminActorRequest(accountId)(templatesPath, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            method === "DELETE" ? { id: template.id } : { id: fresh ? null : template.id, ...rest },
          ),
        }),
      );
      const id = String(answer.id);
      onChanged(id, method === "DELETE" ? null : { ...words, id });
      if (method === "DELETE") onOpen(null);
      else {
        setNotice({ text: "Šablon je sačuvan." });
        if (fresh) onOpen(id);
      }
    } catch (error) {
      setNotice({ text: errorMessage(error), bad: true });
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }
  return (
    <div className={styles.editorSide}>
      <div className={styles.bar}>
        <button
          type="button"
          className={styles.glass}
          aria-label="Nazad na šablone"
          onClick={onBack}
        >
          <Ph icon={phCaretLeft} size={20} />
        </button>
        <b>{fresh ? "Novi šablon" : "Šablon"}</b>
        <span />
      </div>
      <div className={styles.editor}>
        <label className={styles.line}>
          <span>Naziv</span>
          <input
            value={words.name}
            maxLength={mailLimits.name}
            onChange={(event) => change({ name: event.target.value })}
          />
        </label>
        <label className={styles.line}>
          <span>Naslov</span>
          <input
            value={words.subject}
            maxLength={mailLimits.subject}
            onChange={(event) => change({ subject: event.target.value })}
          />
        </label>
        <MailText
          ref={text}
          atoms
          initial={template.body}
          label="Tekst šablona"
          placeholder="Napiši tekst šablona"
          onChange={(body) => change({ body })}
        />
        <fieldset className={styles.fields}>
          <legend className={panel.srOnly}>Ubaci polje</legend>
          {readyFields.map((name) => (
            <button key={name} type="button" onClick={() => text.current?.field(name)}>
              + {name}
            </button>
          ))}
          <button type="button" onClick={() => setAsking("field")}>
            + svoje polje
          </button>
        </fieldset>
        {notice && (
          <p className={notice.bad ? styles.trouble : styles.fine} role="status">
            {notice.text}
          </p>
        )}
        <div className={styles.foot}>
          {!fresh && (
            <button
              type="button"
              className={panel.round}
              aria-label="Obriši šablon"
              onClick={() => setAsking("delete")}
            >
              <Ph icon={phTrash} size={20} />
            </button>
          )}
          <span className={styles.space} />
          {!fresh && !changed && (
            <button type="button" className={panel.quiet} onClick={() => onWrite(template.id)}>
              Piši s ovim
            </button>
          )}
          <button
            type="button"
            className={panel.main}
            disabled={busy || !full || !changed}
            onClick={() => void send("POST")}
          >
            Sačuvaj
          </button>
        </div>
      </div>
      <Sheet
        open={asking === "delete"}
        onClose={() => setAsking(null)}
        title="Obriši šablon?"
        closeLabel="Zatvori"
      >
        <p className={styles.ask}>„{template.name}” se briše za stalno.</p>
        <button
          type="button"
          className={panel.danger}
          disabled={busy}
          onClick={() => void send("DELETE")}
        >
          Obriši
        </button>
      </Sheet>
      <Sheet
        open={asking === "field"}
        onClose={() => setAsking(null)}
        title="Svoje polje"
        closeLabel="Zatvori"
      >
        <form
          className={styles.askField}
          onSubmit={(event) => {
            event.preventDefault();
            const name = own.replace(/[{}\s]+/g, " ").trim();
            setAsking(null);
            setOwn("");
            // After the sheet has closed and given the focus back to its button.
            if (name) setTimeout(() => text.current?.field(name));
          }}
        >
          <label className={panel.field}>
            <span>Šta se tu upisuje, na primjer: grad</span>
            <input
              className={panel.input}
              value={own}
              maxLength={60}
              onChange={(event) => setOwn(event.target.value)}
            />
          </label>
          <button type="submit" className={panel.main} disabled={!own.trim()}>
            Ubaci
          </button>
        </form>
      </Sheet>
    </div>
  );
}
