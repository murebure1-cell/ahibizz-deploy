"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adminSectionPath } from "../../lib/admin-navigation";
import { bosnianDateTime } from "../../lib/display-date";
import { localeNames } from "../../lib/i18n/locales";
import {
  accentProblem,
  contrast,
  fullBleedSections,
  type LandingDoc,
  type LandingSection,
  type LandingSectionId,
  type LandingTheme,
  landingImageUrl,
  landingPreviewPath,
  landingSectionIds,
  landingSectionNames,
  translatedLocales,
  uncheckedTexts,
} from "../../lib/landing-editor";
import type { LandingTextField } from "../../server/landing-content";
import type { LandingEditorState } from "../../server/landing-editor-store";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { ScreenBar } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import {
  type LandingEditorReply,
  publishLanding,
  restoreLanding,
  saveLanding,
  setLandingText,
  uploadLandingImage,
} from "./actions";
import styles from "./landing-editor.module.css";

const devices = [
  { id: "phone", label: "Telefon", width: 390 },
  { id: "tablet", label: "Tablet", width: 768 },
  { id: "desktop", label: "Računar", width: 1280 },
] as const;
type Device = (typeof devices)[number]["id"];
type Tab = "content" | "look" | "motion" | "theme";

/**
 * The landing editor (canvas "AhiBizz uređivač naslovne", 2026-12-08): the sections on the left
 * (order, hide), the draft drawn as the real page at phone, tablet or computer width, and the
 * chosen section's texts, look and motion on the right. Every change is saved to the draft at
 * once; visitors see nothing until he publishes. A changed text is translated into the four
 * other languages, which wait for his confirmation beside it.
 */
export function LandingEditor({
  actor,
  initial,
  sectionTexts,
  sectionImages,
}: {
  actor: string;
  initial: LandingEditorState;
  sectionTexts: Record<LandingSectionId, LandingTextField[]>;
  sectionImages: Partial<Record<LandingSectionId, string[]>>;
}) {
  const t = useT();
  const [state, setState] = useState(initial);
  const [selected, setSelected] = useState<LandingSectionId>("hero");
  const [device, setDevice] = useState<Device>("desktop");
  const [tab, setTab] = useState<Tab>("content");
  const [view, setView] = useState<"edit" | "history">("edit");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [undo, setUndo] = useState<LandingDoc[]>([]);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 800, height: 700 });

  const doc = state.draft;
  // Every section is always in the document (parseLandingDoc), so the chosen one is found.
  const section = (doc.sections.find((item) => item.id === selected) ??
    doc.sections[0]) as LandingSection;

  const take = useCallback((reply: LandingEditorReply) => {
    if (reply.ok) {
      setState(reply.state);
      setSavedAt(new Date());
      setError("");
      return true;
    }
    setError(reply.message);
    return false;
  }, []);

  async function save(next: LandingDoc) {
    setUndo((list) => [doc, ...list].slice(0, 30));
    setState((current) => ({ ...current, draft: next }));
    setBusy("save");
    take(await saveLanding(actor, state.revision, next));
    setBusy("");
  }
  const change = (id: LandingSectionId, patch: Partial<LandingSection>) =>
    save({
      ...doc,
      sections: doc.sections.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  function move(id: LandingSectionId, by: -1 | 1) {
    const list = [...doc.sections];
    const at = list.findIndex((item) => item.id === id);
    const to = at + by;
    if (to < 0 || to >= list.length) return;
    const [moved] = list.splice(at, 1);
    if (moved) list.splice(to, 0, moved);
    void save({ ...doc, sections: list });
  }
  async function back() {
    const [previous, ...rest] = undo;
    if (!previous) return;
    setUndo(rest);
    setBusy("save");
    take(await saveLanding(actor, state.revision, previous));
    setBusy("");
  }

  // The preview is the real page at the chosen width, shrunk to fit the stage.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setRoom({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const width = devices.find((item) => item.id === device)?.width ?? 1280;
  const scale = Math.min(1, room.width / width);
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
  useEffect(mark, [mark]);

  const unchecked = uncheckedTexts(doc);
  const changed = JSON.stringify(doc) !== JSON.stringify(state.published);

  return (
    <main id="glavni-sadrzaj" className={styles.editor}>
      <ScreenBar
        title="Uređivač naslovne"
        backHref={adminSectionPath("content")}
        backLabel={t("Sadržaj")}
      />
      <header className={styles.bar}>
        <span className={styles.status} data-tone={changed ? "draft" : "live"}>
          {busy === "save"
            ? "Spremam…"
            : changed
              ? `Nacrt${savedAt ? ` · sačuvano ${savedAt.toLocaleTimeString("bs-BA", { hour: "2-digit", minute: "2-digit" })}` : ""}`
              : "Sve je objavljeno"}
        </span>
        <fieldset className={styles.devices}>
          <legend className={styles.hidden}>Veličina pregleda</legend>
          {devices.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={device === item.id}
              onClick={() => setDevice(item.id)}
            >
              {item.label}
            </button>
          ))}
        </fieldset>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.ghost}
            onClick={back}
            disabled={!undo.length || Boolean(busy)}
          >
            Poništi
          </button>
          <button
            type="button"
            className={styles.ghost}
            aria-pressed={view === "history"}
            onClick={() => setView(view === "history" ? "edit" : "history")}
          >
            Historija
          </button>
          <button
            type="button"
            className={styles.primary}
            disabled={!changed || Boolean(busy)}
            onClick={() => setConfirming(true)}
          >
            Objavi
          </button>
        </div>
      </header>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={styles.body}>
        <aside className={styles.sections} aria-label="Sekcije">
          <h2>Sekcije</h2>
          <ol>
            {doc.sections.map((item, index) => (
              <li key={item.id} data-selected={item.id === selected || undefined}>
                <button
                  type="button"
                  className={styles.sectionName}
                  data-hidden={item.hidden || undefined}
                  aria-current={item.id === selected ? "true" : undefined}
                  onClick={() => setSelected(item.id)}
                >
                  {landingSectionNames[item.id]}
                </button>
                <button
                  type="button"
                  className={styles.icon}
                  aria-label={`Pomjeri gore: ${landingSectionNames[item.id]}`}
                  disabled={index === 0 || Boolean(busy)}
                  onClick={() => move(item.id, -1)}
                >
                  <Icon name="chevron" className={styles.up} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.icon}
                  aria-label={`Pomjeri dolje: ${landingSectionNames[item.id]}`}
                  disabled={index === doc.sections.length - 1 || Boolean(busy)}
                  onClick={() => move(item.id, 1)}
                >
                  <Icon name="chevron" className={styles.down} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.icon}
                  aria-label={`${item.hidden ? "Prikaži" : "Sakrij"}: ${landingSectionNames[item.id]}`}
                  aria-pressed={item.hidden}
                  disabled={Boolean(busy)}
                  onClick={() => change(item.id, { hidden: !item.hidden })}
                >
                  <Icon name={item.hidden ? "block" : "eye"} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        </aside>

        <div className={styles.stage} ref={stage}>
          {view === "history" ? (
            <History
              state={state}
              busy={Boolean(busy)}
              onRestore={async (at) => {
                setBusy("restore");
                // Poništi brings back the draft the restore replaced.
                if (take(await restoreLanding(actor, state.revision, at))) {
                  setUndo((list) => [doc, ...list].slice(0, 30));
                  setView("edit");
                }
                setBusy("");
              }}
            />
          ) : (
            <div className={styles.frameBox} style={{ width: width * scale, height: room.height }}>
              <iframe
                ref={frame}
                key={state.revision}
                title="Pregled nacrta naslovne"
                src={`${landingPreviewPath}?v=${state.revision}`}
                onLoad={mark}
                style={{
                  width,
                  height: room.height / scale,
                  transform: `scale(${scale})`,
                }}
              />
            </div>
          )}
        </div>

        <aside className={styles.panel} aria-label={`Uredi: ${landingSectionNames[section.id]}`}>
          <h2>{tab === "theme" ? "Tema naslovne" : `Uredi: ${landingSectionNames[section.id]}`}</h2>
          <div className={styles.tabs} role="tablist">
            {(
              [
                ["content", "Sadržaj"],
                ["look", "Izgled"],
                ["motion", "Animacija"],
                ["theme", "Tema"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "content" && (
            <div className={styles.texts}>
              {(sectionImages[section.id] ?? []).map((src) => (
                <PictureField
                  key={src}
                  alsoIn={landingSectionIds
                    .filter((id) => id !== section.id && sectionImages[id]?.includes(src))
                    .map((id) => landingSectionNames[id])}
                  current={doc.images[src] ? landingImageUrl(doc.images[src] as string) : src}
                  replaced={Boolean(doc.images[src])}
                  busy={Boolean(busy)}
                  onUpload={async (file) => {
                    setBusy("image");
                    setUndo((list) => [doc, ...list].slice(0, 30));
                    const form = new FormData();
                    form.set("slika", file);
                    take(await uploadLandingImage(actor, state.revision, src, form));
                    setBusy("");
                  }}
                  onReset={() => {
                    const images = { ...doc.images };
                    delete images[src];
                    void save({ ...doc, images });
                  }}
                />
              ))}
              {sectionTexts[section.id].length === 0 && (
                <p className={styles.note}>Ova sekcija nema tekstova koji se ovdje mijenjaju.</p>
              )}
              {sectionTexts[section.id].map(({ key, label }) => (
                <TextField
                  key={key}
                  label={label}
                  builtText={key}
                  doc={doc}
                  busy={Boolean(busy)}
                  onText={async (bs) => {
                    setBusy("text");
                    setUndo((list) => [doc, ...list].slice(0, 30));
                    take(await setLandingText(actor, state.revision, key, bs));
                    setBusy("");
                  }}
                  onTranslations={(translations) => {
                    const entry = doc.texts[key];
                    if (entry)
                      void save({
                        ...doc,
                        texts: { ...doc.texts, [key]: { ...entry, translations } },
                      });
                  }}
                />
              ))}
            </div>
          )}
          {tab === "look" && (
            <div className={styles.look}>
              <fieldset className={styles.choice}>
                <legend>Širina</legend>
                {fullBleedSections.includes(section.id) ? (
                  <p className={styles.note}>Ova sekcija ide cijelom širinom ekrana.</p>
                ) : (
                  (
                    [
                      ["narrow", "Uska"],
                      ["medium", "Kao sada"],
                      ["full", "Šira"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={section.width === id}
                      disabled={Boolean(busy)}
                      onClick={() => change(section.id, { width: id })}
                    >
                      {label}
                    </button>
                  ))
                )}
              </fieldset>
              <fieldset className={styles.choice}>
                <legend>Pozadina</legend>
                {(
                  [
                    ["theme", "Kao sada"],
                    ["soft", "Istaknuta"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={section.background === id}
                    disabled={Boolean(busy)}
                    onClick={() => change(section.id, { background: id })}
                  >
                    {label}
                  </button>
                ))}
              </fieldset>
              <p className={styles.note}>
                Boje i fontovi su iz teme, pa naslovna ostaje u izgledu AhiBizza. Zlatna je samo za
                riječ Business.
              </p>
            </div>
          )}
          {tab === "theme" && (
            <ThemeFields
              theme={doc.theme}
              busy={Boolean(busy)}
              onTheme={(theme) => save({ ...doc, theme })}
            />
          )}
          {tab === "motion" && (
            <div className={styles.look}>
              <fieldset className={styles.choice} data-stack="">
                <legend>Animacija</legend>
                {(
                  [
                    ["built", "Kao sada", "Pokreti kakvi su napravljeni za ovu sekciju."],
                    ["none", "Bez pokreta", "Sekcija stoji mirno."],
                  ] as const
                ).map(([id, label, text]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={section.motion === id}
                    disabled={Boolean(busy)}
                    onClick={() => change(section.id, { motion: id })}
                  >
                    <strong>{label}</strong>
                    <span>{text}</span>
                  </button>
                ))}
              </fieldset>
              <p className={styles.note}>
                Ko je na telefonu isključio animacije, ionako vidi sekciju bez pokreta.
              </p>
            </div>
          )}
        </aside>
      </div>

      <Sheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Objaviti promjene?"
        closeLabel="Zatvori"
      >
        <div className={styles.dialog}>
          <p>Ovo vide svi posjetioci naslovne čim objaviš.</p>
          <ul>
            {summary(doc, state.published).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {unchecked > 0 && (
            <p className={styles.warn}>
              {unchecked === 1
                ? "Jedan tekst ima prijevod koji još nisi provjerio."
                : `${unchecked} teksta imaju prijevode koje još nisi provjerio.`}{" "}
              Možeš objaviti i provjeriti ih kasnije.
            </p>
          )}
          <div className={styles.dialogActions}>
            <button type="button" className={styles.ghost} onClick={() => setConfirming(false)}>
              Nastavi uređivati
            </button>
            <button
              type="button"
              className={styles.primary}
              disabled={Boolean(busy)}
              onClick={async () => {
                setBusy("publish");
                if (take(await publishLanding(actor, state.revision))) setConfirming(false);
                setBusy("");
              }}
            >
              {busy === "publish" ? "Objavljujem…" : "Objavi sada"}
            </button>
          </div>
        </div>
      </Sheet>
    </main>
  );
}

/** What publishing would change, in a few lines. */
function summary(draft: LandingDoc, live: LandingDoc): string[] {
  const lines: string[] = [];
  const order = (doc: LandingDoc) => doc.sections.map((item) => item.id).join();
  if (order(draft) !== order(live)) lines.push("Novi redoslijed sekcija");
  for (const item of draft.sections) {
    const before = live.sections.find((other) => other.id === item.id);
    const name = landingSectionNames[item.id];
    if (before?.hidden !== item.hidden)
      lines.push(item.hidden ? `${name}: sakrivena` : `${name}: ponovo vidljiva`);
    else if (
      before.width !== item.width ||
      before.background !== item.background ||
      before.motion !== item.motion
    )
      lines.push(`${name}: novi izgled`);
  }
  const texts = new Set([...Object.keys(draft.texts), ...Object.keys(live.texts)]);
  const changedTexts = [...texts].filter(
    (key) => JSON.stringify(draft.texts[key]) !== JSON.stringify(live.texts[key]),
  ).length;
  if (changedTexts) lines.push(changedTexts === 1 ? "1 tekst" : `${changedTexts} teksta`);
  return lines.length ? lines : ["Nema promjena"];
}

function TextField({
  label,
  builtText,
  doc,
  busy,
  onText,
  onTranslations,
}: {
  label: string;
  builtText: string;
  doc: LandingDoc;
  busy: boolean;
  onText: (bs: string) => Promise<void>;
  onTranslations: (next: LandingDoc["texts"][string]["translations"]) => void;
}) {
  const entry = doc.texts[builtText];
  const current = entry?.bs ?? builtText;
  const [value, setValue] = useState(current);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(current), [current]);
  const dirty = value.trim() !== current;
  return (
    <div className={styles.text} data-changed={entry ? "" : undefined}>
      <label>
        <span className={styles.fieldLabel}>{label}</span>
        <textarea
          value={value}
          rows={Math.min(6, Math.max(2, Math.ceil(value.length / 38)))}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      <div className={styles.textActions}>
        {entry && !dirty && (
          <button
            type="button"
            className={styles.link}
            disabled={busy}
            onClick={() => onText(builtText)}
          >
            Vrati izvorni tekst
          </button>
        )}
        {dirty && (
          <button
            type="button"
            className={styles.primary}
            disabled={busy || !value.trim()}
            onClick={async () => {
              setSaving(true);
              await onText(value);
              setSaving(false);
            }}
          >
            {saving ? "Spremam i prevodim…" : "Sačuvaj i prevedi"}
          </button>
        )}
      </div>
      {entry && (
        <ul className={styles.translations}>
          {translatedLocales.map((locale) => {
            const item = entry.translations[locale];
            return (
              <li key={locale}>
                <span className={styles.lang}>{localeNames[locale]}</span>
                {editing === locale ? (
                  <span className={styles.translationEdit}>
                    <textarea
                      dir={locale === "ar" ? "rtl" : "auto"}
                      value={draft}
                      rows={2}
                      onChange={(event) => setDraft(event.target.value)}
                    />
                    <button
                      type="button"
                      className={styles.primary}
                      disabled={busy || !draft.trim()}
                      onClick={() => {
                        onTranslations({
                          ...entry.translations,
                          [locale]: { text: draft.trim(), checked: true, manual: true },
                        });
                        setEditing(null);
                      }}
                    >
                      Sačuvaj
                    </button>
                  </span>
                ) : (
                  <span dir={locale === "ar" ? "rtl" : "auto"} className={styles.translated}>
                    {item?.text ?? "Prijevod nije stigao; ostaje stari prijevod."}
                  </span>
                )}
                {editing !== locale && (
                  <span className={styles.translationActions}>
                    {item && !item.checked && (
                      <button
                        type="button"
                        className={styles.primary}
                        disabled={busy}
                        onClick={() =>
                          onTranslations({
                            ...entry.translations,
                            [locale]: { ...item, checked: true },
                          })
                        }
                      >
                        Potvrdi
                      </button>
                    )}
                    {item?.checked && <span className={styles.ok}>Potvrđeno</span>}
                    <button
                      type="button"
                      className={styles.link}
                      disabled={busy}
                      onClick={() => {
                        setDraft(item?.text ?? "");
                        setEditing(locale);
                      }}
                    >
                      Uredi
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function History({
  state,
  busy,
  onRestore,
}: {
  state: LandingEditorState;
  busy: boolean;
  onRestore: (at: string) => void;
}) {
  return (
    <section className={styles.history} aria-labelledby="historija-naslova">
      <h2 id="historija-naslova">Objavljene verzije</h2>
      {state.history.length === 0 ? (
        <p className={styles.note}>Još ništa nije objavljeno iz uređivača.</p>
      ) : (
        <ol>
          {state.history.map((version, index) => (
            <li key={version.at}>
              <span>
                <strong>{bosnianDateTime(version.at)}</strong>
                {index === 0 && <span className={styles.ok}>Uživo</span>}
              </span>
              <button
                type="button"
                className={styles.ghost}
                disabled={busy}
                onClick={() => onRestore(version.at)}
              >
                Vrati ovu
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className={styles.note}>
        <button
          type="button"
          className={styles.ghost}
          disabled={busy}
          onClick={() => onRestore("built")}
        >
          Vrati izvornu naslovnu
        </button>{" "}
        Stranica kakva je napravljena, bez ijedne izmjene iz uređivača.
      </p>
      <p className={styles.note}>
        Vraćena verzija postaje nacrt. Uživo ide tek kad je objaviš, pa ništa nije izgubljeno.
      </p>
    </section>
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
  busy,
  onUpload,
  onReset,
}: {
  alsoIn: string[];
  current: string;
  replaced: boolean;
  busy: boolean;
  onUpload: (file: Blob) => Promise<void>;
  onReset: () => void;
}) {
  const [error, setError] = useState("");
  return (
    <div className={styles.text} data-changed={replaced ? "" : undefined}>
      <span className={styles.fieldLabel}>Slika u nacrtanom telefonu</span>
      <div className={styles.picture}>
        {/* biome-ignore lint/performance/noImgElement: A small preview of the chosen picture. */}
        <img src={current} alt="" width={72} height={72} />
        <label className={styles.ghost}>
          Zamijeni sliku
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className={styles.hidden}
            disabled={busy}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setError("");
              try {
                await onUpload(await shrink(file));
              } catch {
                setError("Ovu sliku nije moguće otvoriti. Izaberi JPG, PNG ili WEBP.");
              }
            }}
          />
        </label>
        {replaced && (
          <button type="button" className={styles.link} disabled={busy} onClick={onReset}>
            Vrati izvornu
          </button>
        )}
      </div>
      {alsoIn.length > 0 && (
        <p className={styles.note}>
          Ista slika je i u: {alsoIn.join(", ")}. Mijenja se na oba mjesta.
        </p>
      )}
      {error && <p className={styles.note}>{error}</p>}
    </div>
  );
}

const builtAccent = { light: "#0a6e4b", dark: "#3ccb8f" } as const;

function ThemeFields({
  theme,
  busy,
  onTheme,
}: {
  theme: LandingTheme;
  busy: boolean;
  onTheme: (theme: LandingTheme) => void;
}) {
  return (
    <div className={styles.look}>
      <p className={styles.note}>
        Boja isticanja za cijelu naslovnu: dugmad, linkovi i oznake. Aplikacija ostaje u svojim
        bojama. Boja se sačuva samo ako se tekst na njoj i oko nje može čitati.
      </p>
      {(
        [
          ["light", "Svijetla tema", "#e8ebef"],
          ["dark", "Tamna tema", "#0b0d10"],
        ] as const
      ).map(([mode, label, page]) => (
        <AccentField
          key={mode}
          label={label}
          value={theme[mode] ?? builtAccent[mode]}
          changed={theme[mode] !== null}
          problem={(hex) => accentProblem(hex, mode)}
          ratio={(hex) => contrast(hex, page)}
          busy={busy}
          onSave={(hex) => onTheme({ ...theme, [mode]: hex === builtAccent[mode] ? null : hex })}
          onReset={() => onTheme({ ...theme, [mode]: null })}
        />
      ))}
      <p className={styles.note}>Zlatna ostaje samo za riječ Business, a font ostaje Figtree.</p>
    </div>
  );
}

function AccentField({
  label,
  value,
  changed,
  problem,
  ratio,
  busy,
  onSave,
  onReset,
}: {
  label: string;
  value: string;
  changed: boolean;
  problem: (hex: string) => string | null;
  ratio: (hex: string) => number;
  busy: boolean;
  onSave: (hex: string) => void;
  onReset: () => void;
}) {
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value), [value]);
  const clean = hex.trim().toLowerCase();
  const issue = problem(clean);
  return (
    <fieldset className={styles.accent}>
      <legend>{label}</legend>
      <div className={styles.accentRow}>
        <input
          type="color"
          aria-label={`${label}: boja`}
          value={/^#[0-9a-f]{6}$/.test(clean) ? clean : value}
          onChange={(event) => setHex(event.target.value)}
        />
        <input
          type="text"
          aria-label={`${label}: kod boje`}
          value={hex}
          maxLength={7}
          onChange={(event) => setHex(event.target.value)}
        />
        <button
          type="button"
          className={styles.primary}
          disabled={busy || Boolean(issue) || clean === value}
          onClick={() => onSave(clean)}
        >
          Sačuvaj
        </button>
      </div>
      <p className={styles.note} data-bad={issue ? "" : undefined}>
        {issue ?? `Čitljivo: ${ratio(clean).toFixed(1).replace(".", ",")} : 1 prema stranici.`}
      </p>
      {changed && (
        <button type="button" className={styles.link} disabled={busy} onClick={onReset}>
          Vrati izvornu boju
        </button>
      )}
    </fieldset>
  );
}
