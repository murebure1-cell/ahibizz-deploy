"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { bosnianDateTime } from "../../lib/display-date";
import { type Locale, localeNames } from "../../lib/i18n/locales";
import {
  accentProblem,
  contrast,
  fullBleedSections,
  type LandingDoc,
  type LandingSection,
  type LandingSectionId,
  type LandingText,
  type LandingTheme,
  type LandingTranslation,
  landingImageUrl,
  landingPreviewPath,
  landingSectionIds,
  landingSectionNames,
  type TranslatedLocale,
  translatedLocales,
  uncheckedTexts,
} from "../../lib/landing-editor";
import type { LandingTextField } from "../../server/landing-content";
import type { LandingEditorState } from "../../server/landing-editor-store";
import { phArrowUp, phEye, phEyeSlash } from "../ph-icons";
import { PanelItem, PanelList, PanelSegment, Ph, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import {
  type LandingEditorReply,
  publishLanding,
  restoreLanding,
  saveLanding,
  setLandingText,
  uploadLandingImage,
} from "./actions";
import { landingChanges, oneAtATime } from "./draft";
import { EditorFrame, type EditorPane, EditorParts, editor, ScaledPage } from "./EditorFrame";
import styles from "./landing-editor.module.css";

const tabs = [
  ["content", "Sadržaj"],
  ["look", "Izgled"],
  ["motion", "Animacija"],
  ["theme", "Tema"],
] as const;
const widths = [
  ["narrow", "Uska"],
  ["medium", "Kao sada"],
  ["full", "Šira"],
] as const;
const backgrounds = [
  ["theme", "Kao sada"],
  ["soft", "Istaknuta"],
] as const;
const motions = [
  ["built", "Kao sada", "Pokreti kakvi su napravljeni za ovaj dio."],
  ["none", "Bez pokreta", "Ovaj dio stoji mirno."],
] as const;

type Change = (doc: LandingDoc) => LandingDoc;
const noProblem = { message: "", conflict: false };

/**
 * "Web stranica" (drawing "Urednik", 2026-12-23): the parts of the landing page with their order
 * and the eye that hides one, the draft drawn as the real page, and the texts, look and motion of
 * the chosen part. The draft saves itself, a choice at once and a text when its field is left;
 * visitors see it once it is published. A changed text is translated into the four other
 * languages, which wait to be confirmed beside it.
 */
export function LandingEditor({
  actor,
  initial,
  words,
  sectionTexts,
  sectionImages,
}: {
  actor: string;
  initial: LandingEditorState;
  /** The built texts that "Prijevodi" changed: the page shows them where this editor says nothing. */
  words: Record<string, string>;
  sectionTexts: Record<LandingSectionId, LandingTextField[]>;
  sectionImages: Partial<Record<LandingSectionId, string[]>>;
}) {
  // What the server has confirmed, and over it the changes that are still on their way there.
  const [state, setState] = useState(initial);
  const [shown, setShown] = useState<Change[]>([]);
  const [inTurn] = useState(() => oneAtATime(initial));
  const [writes, setWrites] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [problem, setProblem] = useState(noProblem);
  const [undo, setUndo] = useState<LandingDoc[]>([]);
  // What stands in a field and is not in the draft yet, with the part it belongs to.
  const [typed, setTyped] = useState<Record<string, { value: string; where: string }>>({});

  const [selected, setSelected] = useState<LandingSectionId>("hero");
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("content");
  const [width, setWidth] = useState(1280);
  const [pane, setPane] = useState<EditorPane>("preview");
  const [sheet, setSheet] = useState<"publish" | "history" | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  const doc = shown.reduce((draft, change) => change(draft), state.draft);
  // Every section is always in the document (parseLandingDoc), so the chosen one is found.
  const place = doc.sections.findIndex((item) => item.id === selected);
  const section = doc.sections[place] as LandingSection;
  const name = landingSectionNames[selected];

  /** A refusal is read until the next try, also when something sent beside it was accepted. */
  function tryAgain() {
    if (!writes && !problem.conflict) setProblem(noProblem);
  }
  async function write(
    send: (now: LandingEditorState) => Promise<LandingEditorReply>,
    { show, back }: { show?: Change; back?: boolean } = {},
  ): Promise<boolean> {
    tryAgain();
    if (show) setShown((list) => [...list, show]);
    setWrites((count) => count + 1);
    const { before, reply } = await inTurn<LandingEditorReply>(send, {
      ok: false,
      message: "Veza je prekinuta i izmjena nije potvrđena. Pokušaj ponovo ili osvježi stranicu.",
    });
    if (reply.ok) {
      setState(reply.state);
      setSavedAt(new Date());
      if (back) setUndo((list) => list.slice(1));
      else if (landingChanges(reply.state.draft, before.draft).length)
        setUndo((list) => [before.draft, ...list].slice(0, 30));
    } else setProblem({ message: reply.message, conflict: Boolean(reply.conflict) });
    if (show) setShown((list) => list.filter((item) => item !== show));
    setWrites((count) => count - 1);
    return reply.ok;
  }
  /** A change of the whole draft is seen at once, and taken back when the server refuses it. */
  const save = (show: Change) =>
    write((now) => saveLanding(actor, now.revision, show(now.draft)), { show });
  const restyle = (id: LandingSectionId, patch: Partial<LandingSection>) =>
    void save((draft) => ({
      ...draft,
      sections: draft.sections.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  const move = (by: -1 | 1) =>
    void save((draft) => {
      const sections = [...draft.sections];
      const from = sections.findIndex((item) => item.id === selected);
      sections.splice(Math.max(0, from + by), 0, ...sections.splice(from, 1));
      return { ...draft, sections };
    });
  async function publish() {
    setPublishing(true);
    await write((now) => publishLanding(actor, now.revision));
    setPublishing(false);
    setSheet(null);
  }
  async function restore(version: string) {
    await write((now) => restoreLanding(actor, now.revision, version));
    setSheet(null);
  }

  function keep(id: string, value: string | undefined, where: string) {
    if (value === undefined) tryAgain();
    setTyped(({ [id]: _, ...rest }) =>
      value === undefined ? rest : { ...rest, [id]: { value, where } },
    );
  }
  /** What was typed stays in its field until the server has it, and longer if it went on. */
  async function store(id: string, saving: Promise<boolean>) {
    const sent = typed[id]?.value;
    const saved = await saving;
    if (saved)
      setTyped(({ [id]: field, ...rest }) =>
        field && field.value !== sent ? { ...rest, [id]: field } : rest,
      );
    return saved;
  }

  /** Marks the chosen part in the preview and brings it into view. */
  const mark = useCallback(() => {
    const page = frame.current?.contentDocument;
    if (!page) return;
    for (const part of page.querySelectorAll<HTMLElement>("[data-landing-part]"))
      part.style.outline =
        part.dataset.landingPart === selected ? "3px solid var(--ui-accent)" : "";
    // Scroll the preview only: scrollIntoView would also move the editor's own page.
    const part = page.querySelector(`[data-landing-part="${selected}"]`);
    const view = page.defaultView;
    if (part && view)
      view.scrollTo({ top: part.getBoundingClientRect().top + view.scrollY, behavior: "instant" });
  }, [selected]);
  // Again when a phone comes back to the preview: hidden, it had nothing to measure.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the pane is the trigger.
  useEffect(mark, [mark, pane]);
  // On a phone the computer's width would be too small to read.
  useEffect(() => {
    if (window.matchMedia("(max-width: 900px)").matches) setWidth(390);
  }, []);

  const [previous] = undo;
  const changes = landingChanges(doc, state.published);
  const unchecked = uncheckedTexts(doc);
  const busy = writes > 0;
  // A translation whose text went back to the built one has no field that could still save it.
  const unsaved =
    Object.entries(typed).find(
      ([id]) =>
        !translatedLocales.some((locale) => id.startsWith(`${locale} `)) ||
        doc.texts[id.slice(id.indexOf(" ") + 1)],
    )?.[1].where ?? false;

  return (
    <EditorFrame
      title="Web stranica"
      draft={{
        busy: publishing ? "publish" : busy ? "save" : null,
        conflict: problem.conflict,
        unsaved,
        changed: changes.length > 0,
        savedAt,
      }}
      problem={problem.message}
      onUndo={
        previous &&
        (() =>
          void write((now) => saveLanding(actor, now.revision, previous), {
            show: () => previous,
            back: true,
          }))
      }
      actions={
        <>
          <button type="button" className={panel.quiet} onClick={() => setSheet("history")}>
            Historija
          </button>
          <button
            type="button"
            className={panel.main}
            disabled={busy || problem.conflict || unsaved !== false || !changes.length}
            onClick={() => setSheet("publish")}
          >
            Objavi
          </button>
        </>
      }
      width={width}
      onWidth={setWidth}
      pane={pane}
      onPane={setPane}
      parts={
        <>
          <EditorParts
            current={selected}
            onChoose={(id) => {
              setSelected(id);
              if (tab === "theme") setTab("content");
              setPane("fields");
            }}
            parts={doc.sections.map(({ id, hidden }) => ({
              id,
              name: landingSectionNames[id],
              hidden,
              end: (
                <button
                  type="button"
                  className={styles.eye}
                  aria-label={`${hidden ? "Prikaži" : "Sakrij"} ${landingSectionNames[id]}`}
                  onClick={() => restyle(id, { hidden: !hidden })}
                >
                  <Ph icon={hidden ? phEyeSlash : phEye} size={20} />
                </button>
              ),
            }))}
          />
          <div className={styles.order}>
            <span>Redoslijed</span>
            <button
              type="button"
              className={panel.round}
              aria-label={`Pomjeri gore: ${name}`}
              disabled={place === 0}
              onClick={() => move(-1)}
            >
              <Ph icon={phArrowUp} size={20} />
            </button>
            <button
              type="button"
              className={panel.round}
              aria-label={`Pomjeri dolje: ${name}`}
              disabled={place === doc.sections.length - 1}
              onClick={() => move(1)}
            >
              <Ph icon={phArrowUp} size={20} className={panel.down} />
            </button>
          </div>
        </>
      }
      preview={
        <ScaledPage
          ref={frame}
          title="Pregled nacrta"
          src={`${landingPreviewPath}?v=${state.revision}`}
          width={width}
          onLoad={mark}
        />
      }
      part={selected}
      heading={tab === "theme" ? "Tema" : name}
      fields={
        <>
          <div className={`${editor.even} ${editor.tabs}`}>
            <PanelSegment
              label="Šta uređuješ"
              parts={tabs.map(([id, label]) => ({
                label,
                current: tab === id,
                onSelect: () => setTab(id),
              }))}
            />
          </div>
          {tab === "content" && (
            <>
              {sectionTexts[selected].map(({ key, label }) => (
                <TextField
                  key={key}
                  label={label}
                  built={key}
                  shown={words[key] ?? key}
                  entry={doc.texts[key]}
                  typed={(locale) => typed[`${locale} ${key}`]?.value}
                  onType={(locale, value) => keep(`${locale} ${key}`, value, name)}
                  // What is on its way to the server closes by itself once it is there.
                  onDrop={(locale) => {
                    if (!busy) keep(`${locale} ${key}`, undefined, name);
                  }}
                  onText={(bs) =>
                    store(
                      `bs ${key}`,
                      write((now) => setLandingText(actor, now.revision, key, bs)),
                    )
                  }
                  onTranslation={(locale, translation) =>
                    store(
                      `${locale} ${key}`,
                      save((draft) => {
                        const entry = draft.texts[key];
                        if (!entry) return draft;
                        const translations = { ...entry.translations, [locale]: translation };
                        return {
                          ...draft,
                          texts: { ...draft.texts, [key]: { ...entry, translations } },
                        };
                      }),
                    )
                  }
                />
              ))}
              {sectionTexts[selected].length === 0 && (
                <p className={editor.note}>Ovaj dio nema tekstova koji se ovdje mijenjaju.</p>
              )}
              {(sectionImages[selected] ?? []).map((src) => (
                <PictureField
                  key={src}
                  alsoIn={landingSectionIds
                    .filter((id) => id !== selected && sectionImages[id]?.includes(src))
                    .map((id) => landingSectionNames[id])}
                  current={doc.images[src] ? landingImageUrl(doc.images[src]) : src}
                  replaced={Boolean(doc.images[src])}
                  onUpload={(file) => {
                    const form = new FormData();
                    form.set("slika", file);
                    return write((now) => uploadLandingImage(actor, now.revision, src, form));
                  }}
                  onReset={() =>
                    void save((draft) => {
                      const { [src]: _, ...images } = draft.images;
                      return { ...draft, images };
                    })
                  }
                />
              ))}
            </>
          )}
          {tab === "look" && (
            <>
              <div className={panel.field}>
                <span>Širina</span>
                {fullBleedSections.includes(selected) ? (
                  <p className={editor.note}>Ovaj dio ide cijelom širinom ekrana.</p>
                ) : (
                  <PanelSegment
                    label="Širina"
                    parts={widths.map(([id, label]) => ({
                      label,
                      current: section.width === id,
                      onSelect: () => restyle(selected, { width: id }),
                    }))}
                  />
                )}
              </div>
              <div className={panel.field}>
                <span>Pozadina</span>
                <PanelSegment
                  label="Pozadina"
                  parts={backgrounds.map(([id, label]) => ({
                    label,
                    current: section.background === id,
                    onSelect: () => restyle(selected, { background: id }),
                  }))}
                />
              </div>
              <p className={editor.note}>
                Boje i fontovi su iz teme, pa stranica ostaje u izgledu AhiBizza. Zlatna je samo za
                riječ Business.
              </p>
            </>
          )}
          {tab === "motion" && (
            <>
              <PanelSegment
                label="Animacija"
                parts={motions.map(([id, label]) => ({
                  label,
                  current: section.motion === id,
                  onSelect: () => restyle(selected, { motion: id }),
                }))}
              />
              <p className={editor.note}>
                {motions.find(([id]) => id === section.motion)?.[2]} Ko je na telefonu isključio
                animacije, ionako ga vidi bez pokreta.
              </p>
            </>
          )}
          {tab === "theme" && (
            <ThemeFields
              theme={doc.theme}
              typed={(mode) => typed[mode]?.value}
              onType={(mode, value) => keep(mode, value, "Tema")}
              onColour={(mode, hex) =>
                void store(
                  mode,
                  save((draft) => ({ ...draft, theme: { ...draft.theme, [mode]: hex } })),
                )
              }
            />
          )}
          <p className={editor.note}>Nacrt se čuva sam. Gosti ga vide tek kad klikneš Objavi.</p>
        </>
      }
    >
      <Sheet
        open={sheet === "publish"}
        onClose={() => setSheet(null)}
        title="Objaviti promjene?"
        closeLabel="Zatvori"
      >
        <div className={editor.sheet}>
          <p>Gosti ih vide čim klikneš Objavi sada.</p>
          <ul className={styles.changes}>
            {changes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {unchecked > 0 && (
            <p>
              <span className={panel.tone} data-tone="warn">
                Tekstovi s prijevodom koji nije potvrđen: {unchecked}.
              </span>{" "}
              Možeš objaviti i potvrditi ih kasnije.
            </p>
          )}
          <div className={editor.sheetActions}>
            <button type="button" className={panel.quiet} onClick={() => setSheet(null)}>
              Nastavi uređivati
            </button>
            <button type="button" className={panel.main} disabled={busy} onClick={publish}>
              {publishing ? "Objavljujem…" : "Objavi sada"}
            </button>
          </div>
        </div>
      </Sheet>
      <Sheet
        open={sheet === "history"}
        onClose={() => setSheet(null)}
        title="Objavljene verzije"
        closeLabel="Zatvori"
      >
        <div className={`${editor.sheet} ${styles.history}`}>
          {state.history.length === 0 && (
            <p className={editor.note}>Još ništa nije objavljeno odavde.</p>
          )}
          <PanelList>
            {[
              ...state.history.map(({ at }, index) => ({
                version: at,
                title: bosnianDateTime(at),
                sub: index === 0 ? "Uživo" : undefined,
              })),
              { version: "built", title: "Izvorna stranica", sub: "Bez ijedne izmjene odavde" },
            ].map(({ version, title, sub }) => (
              <PanelItem
                key={version}
                title={title}
                sub={sub}
                end={
                  <button
                    type="button"
                    className={panel.link}
                    aria-label={`Vrati: ${title}`}
                    disabled={busy}
                    onClick={() => restore(version)}
                  >
                    Vrati
                  </button>
                }
              />
            ))}
          </PanelList>
          <p className={editor.note}>
            Vraćena verzija postaje nacrt. Gosti je vide tek kad klikneš Objavi, pa ništa nije
            izgubljeno.
          </p>
        </div>
      </Sheet>
    </EditorFrame>
  );
}

/** As many rows as the text takes in the drawn column, and a spare one when it takes several. */
function rowsOf(text: string): number {
  const rows = text
    .split("\n")
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 31)), 0);
  return rows > 1 ? Math.min(14, rows + 1) : 1;
}

/** A text that is saved as its field is left; the button under it saves it without leaving. */
function TextBox({
  label,
  dir,
  stored,
  typed,
  action,
  doing,
  onType,
  onSave,
}: {
  label: string;
  dir?: "rtl";
  stored: string;
  typed: string | undefined;
  action: string;
  doing: string;
  onType: (value: string | undefined) => void;
  onSave: (text: string) => Promise<boolean>;
}) {
  const [sent, setSent] = useState<string | null>(null);
  const value = typed ?? stored;
  const text = value.trim();
  const ready = text !== "" && text !== stored;
  async function save() {
    setSent(text);
    await onSave(text);
    setSent((now) => (now === text ? null : now));
  }
  return (
    <>
      <label className={panel.field}>
        <span>{label}</span>
        <textarea
          className={panel.input}
          dir={dir}
          rows={rowsOf(value)}
          value={value}
          onChange={(event) => onType(event.target.value)}
          onBlur={() => {
            if (typed === undefined || text === sent) return;
            if (ready) void save();
            else onType(undefined);
          }}
        />
      </label>
      {typed !== undefined && !text && <p className={editor.note}>Tekst ne može biti prazan.</p>}
      {ready && (
        <button type="button" className={panel.quiet} disabled={text === sent} onClick={save}>
          {text === sent ? doing : action}
        </button>
      )}
    </>
  );
}

function TextField({
  label,
  built,
  shown,
  entry,
  typed,
  onType,
  onDrop,
  onText,
  onTranslation,
}: {
  label: string;
  built: string;
  /** What the page says while nothing is written here. */
  shown: string;
  entry: LandingText | undefined;
  typed: (locale: Locale) => string | undefined;
  onType: (locale: Locale, value: string | undefined) => void;
  onDrop: (locale: Locale) => void;
  onText: (bs: string) => Promise<boolean>;
  onTranslation: (locale: TranslatedLocale, translation: LandingTranslation) => Promise<boolean>;
}) {
  return (
    <div className={styles.text}>
      <TextBox
        label={label}
        stored={entry?.bs ?? shown}
        typed={typed("bs")}
        action="Sačuvaj i prevedi"
        doing="Čuvam i prevodim…"
        onType={(value) => onType("bs", value)}
        onSave={onText}
      />
      {entry && typed("bs") === undefined && (
        <button type="button" className={panel.link} onClick={() => onText(built)}>
          Vrati izvorni tekst
        </button>
      )}
      {entry && (
        <ul className={styles.translations}>
          {translatedLocales.map((locale) => (
            <TranslationField
              key={locale}
              locale={locale}
              current={entry.translations[locale]}
              renewed={typed("bs") !== undefined}
              typed={typed(locale)}
              onType={(value) => onType(locale, value)}
              onDrop={() => onDrop(locale)}
              onSave={(translation) => onTranslation(locale, translation)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function TranslationField({
  locale,
  current,
  renewed,
  typed,
  onType,
  onDrop,
  onSave,
}: {
  locale: TranslatedLocale;
  current: LandingTranslation | undefined;
  /** The Bosnian text is being changed: this translation is of the one before it. */
  renewed: boolean;
  typed: string | undefined;
  onType: (value: string | undefined) => void;
  onDrop: () => void;
  onSave: (translation: LandingTranslation) => Promise<boolean>;
}) {
  // A text the server did not take stays open, so it is not lost behind the stored one.
  const [open, setOpen] = useState(typed !== undefined);
  const editing = open || typed !== undefined;
  const dir = locale === "ar" ? "rtl" : undefined;
  return (
    <li>
      {editing ? (
        <TextBox
          label={localeNames[locale]}
          dir={dir}
          stored={current?.text ?? ""}
          typed={typed}
          action="Sačuvaj"
          doing="Čuvam…"
          onType={onType}
          onSave={async (text) => {
            const saved = await onSave({ text, checked: true, manual: true });
            if (saved) setOpen(false);
            return saved;
          }}
        />
      ) : (
        <>
          <span className={styles.language}>
            {localeNames[locale]}
            {current?.checked && <span>Potvrđeno</span>}
          </span>
          <p dir={dir} lang={current && locale}>
            {current?.text ?? "Prijevod nije stigao; ostaje stari prijevod."}
          </p>
        </>
      )}
      <div className={styles.acts}>
        {!editing && current && !current.checked && (
          <button
            type="button"
            className={panel.link}
            aria-label={`Potvrdi: ${localeNames[locale]}`}
            disabled={renewed}
            onClick={() => onSave({ ...current, checked: true })}
          >
            Potvrdi
          </button>
        )}
        <button
          type="button"
          className={panel.link}
          data-quiet=""
          aria-label={`${editing ? "Zatvori" : "Uredi"}: ${localeNames[locale]}`}
          onClick={() => {
            if (editing) onDrop();
            setOpen(!editing);
          }}
        >
          {editing ? "Zatvori" : "Uredi"}
        </button>
      </div>
    </li>
  );
}

/** A phone photo is large: shrink it to at most 1600 px as WebP before it is sent. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("image"))),
      "image/webp",
      0.85,
    ),
  );
}

function PictureField({
  alsoIn,
  current,
  replaced,
  onUpload,
  onReset,
}: {
  alsoIn: string[];
  current: string;
  replaced: boolean;
  onUpload: (file: Blob) => Promise<unknown>;
  onReset: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className={styles.text}>
      <div className={panel.field}>
        <span>Slika u nacrtanom telefonu</span>
        <div className={styles.picture}>
          {/* biome-ignore lint/performance/noImgElement: A small preview of the chosen picture. */}
          <img src={current} alt="" width={72} height={72} />
          <label className={panel.quiet}>
            {sending ? "Šaljem…" : "Zamijeni sliku"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className={panel.srOnly}
              disabled={sending}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setError("");
                setSending(true);
                try {
                  await onUpload(await shrink(file));
                } catch {
                  setError("Ovu sliku nije moguće otvoriti. Izaberi JPG, PNG ili WEBP.");
                }
                setSending(false);
              }}
            />
          </label>
        </div>
      </div>
      {error && (
        <p className={editor.note} role="alert">
          {error}
        </p>
      )}
      {replaced && (
        <button type="button" className={panel.link} onClick={onReset}>
          Vrati izvornu sliku
        </button>
      )}
      {alsoIn.length > 0 && (
        <p className={editor.note}>
          Ista slika je i u: {alsoIn.join(", ")}. Mijenja se na oba mjesta.
        </p>
      )}
    </div>
  );
}

const themes = [
  { mode: "light", label: "Svijetla tema", page: "#e8ebef", built: "#0a6e4b" },
  { mode: "dark", label: "Tamna tema", page: "#0b0d10", built: "#3ccb8f" },
] as const;
type Mode = keyof LandingTheme;

function ThemeFields({
  theme,
  typed,
  onType,
  onColour,
}: {
  theme: LandingTheme;
  typed: (mode: Mode) => string | undefined;
  onType: (mode: Mode, value: string | undefined) => void;
  /** Null brings the built colour back. */
  onColour: (mode: Mode, hex: string | null) => void;
}) {
  return (
    <>
      <p className={editor.note}>
        Boja isticanja na cijeloj web stranici: dugmad, linkovi i oznake. Aplikacija ostaje u svojim
        bojama. Boja se sačuva samo ako se tekst na njoj i oko nje može čitati.
      </p>
      {themes.map(({ mode, label, page, built }) => {
        const stored = theme[mode] ?? built;
        const value = typed(mode) ?? stored;
        const hex = value.trim().toLowerCase();
        const issue = accentProblem(hex, mode);
        const ready = !issue && hex !== stored;
        const save = () => onColour(mode, hex === built ? null : hex);
        return (
          <fieldset
            key={mode}
            className={styles.accent}
            onBlur={(event) => {
              if (typed(mode) === undefined || event.currentTarget.contains(event.relatedTarget))
                return;
              if (ready) save();
              else onType(mode, undefined);
            }}
          >
            <legend>{label}</legend>
            <div className={styles.colour}>
              <input
                type="color"
                className={panel.input}
                aria-label={`${label}: boja`}
                value={/^#[0-9a-f]{6}$/.test(hex) ? hex : stored}
                onChange={(event) => onType(mode, event.target.value)}
              />
              <input
                type="text"
                className={panel.input}
                aria-label={`${label}: kod boje`}
                value={value}
                maxLength={7}
                onChange={(event) => onType(mode, event.target.value)}
              />
              <button type="button" className={panel.quiet} disabled={!ready} onClick={save}>
                Sačuvaj
              </button>
            </div>
            <p className={editor.note} data-bad={issue ? "" : undefined}>
              {issue ??
                `Čitljivo: ${contrast(hex, page).toFixed(1).replace(".", ",")} : 1 prema stranici.`}
            </p>
            {theme[mode] !== null && (
              <button
                type="button"
                className={panel.link}
                onClick={() => {
                  onType(mode, undefined);
                  onColour(mode, null);
                }}
              >
                Vrati izvornu boju
              </button>
            )}
          </fieldset>
        );
      })}
      <p className={editor.note}>Zlatna ostaje samo za riječ Business, a font ostaje Figtree.</p>
    </>
  );
}
