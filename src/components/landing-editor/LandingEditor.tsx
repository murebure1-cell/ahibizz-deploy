"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { bosnianDateTime, localDate } from "../../lib/display-date";
import type { Locale } from "../../lib/i18n/locales";
import { localeNames } from "../../lib/i18n/locales";
import { bosnianForm, msg } from "../../lib/i18n/translate";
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
  translatedLocales,
  uncheckedTexts,
} from "../../lib/landing-editor";
import type { LandingTextField } from "../../server/landing-content";
import type { LandingEditorState } from "../../server/landing-editor-store";
import { AdminScreen, Chip, Note, Pills } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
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
  { id: "phone", label: msg("Telefon"), width: 390 },
  { id: "tablet", label: msg("Tablet"), width: 768 },
  { id: "desktop", label: msg("Računar"), width: 1280 },
] as const;
type Device = (typeof devices)[number]["id"];
type Tab = "content" | "look" | "motion" | "theme";
/** The height of the drawn preview window, before it is shrunk to the column. */
const previewHeight = 560;

/** The section names of lib/landing-editor.ts (landingSectionNames), here so they are translated. */
const sectionNames: Record<LandingSectionId, string> = {
  hero: msg("Naslovni dio"),
  about: msg("Šta je AhiBizz?"),
  features: msg("Šta dobijaš"),
  categories: msg("Kategorije"),
  why: msg("Zašto AhiBizz"),
  steps: msg("Kako radi"),
  sisters: msg("Za sestre"),
  dot: msg("AhiDot"),
  memberships: msg("Članarine"),
  community: msg("AHI zajednica"),
  faq: msg("Često pitate"),
  closing: msg("Završni poziv"),
};

/**
 * Words the server and the library give in Bosnian (the kind of a text in
 * server/landing-content.ts, the colour checks in lib/landing-editor.ts), here so they are
 * translated. A word not listed is shown as it comes.
 */
const givenWords: Record<string, string> = {
  "Natpis iznad naslova": msg("Natpis iznad naslova"),
  Naslov: msg("Naslov"),
  "Naslov u pretraživaču i kartici preglednika": msg("Naslov u pretraživaču i kartici preglednika"),
  Uvod: msg("Uvod"),
  Tekst: msg("Tekst"),
  Pitanje: msg("Pitanje"),
  Odgovor: msg("Odgovor"),
  Oznaka: msg("Oznaka"),
  Dugme: msg("Dugme"),
  "Boja mora biti u obliku #1a2b3c.": msg("Boja mora biti u obliku #1a2b3c."),
  "Premalo se razlikuje od pozadine stranice.": msg("Premalo se razlikuje od pozadine stranice."),
  "Tekst na dugmetu te boje se ne bi mogao čitati.": msg(
    "Tekst na dugmetu te boje se ne bi mogao čitati.",
  ),
};
const given = (word: string) => givenWords[word] ?? word;

function versionTime(at: string, locale: Locale) {
  if (locale === "bs") return bosnianDateTime(at);
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return "—";
  const time = new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Europe/Sarajevo",
  }).format(date);
  return `${localDate(date, locale)} ${time}`;
}

/** A counter-clockwise arrow for Poništi; the icon set has none. */
function UndoMark() {
  return (
    <svg
      className={styles.undo}
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

/** A row of choices, one pressed (prototype v5 "izbor"). */
function Choice<T extends string>({
  label,
  items,
  value,
  busy,
  onChange,
}: {
  label: string;
  items: readonly (readonly [T, string])[];
  value: T;
  busy: boolean;
  onChange: (value: T) => void;
}) {
  const { t } = useI18n();
  return (
    <fieldset className={styles.choiceField}>
      <legend className={kit.fieldLabel}>{label}</legend>
      <div className={styles.choice}>
        {items.map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            disabled={busy}
            onClick={() => value !== id && onChange(id)}
          >
            {t(text)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Uređivač naslovne (prototype v5 "naslovna/uredivac", owner 2026-12-11; canvas "AhiBizz uređivač
 * naslovne", 2026-12-08). On the left the sections in the order a visitor sees them (move, hide);
 * on the right the chosen section's texts, look, motion and the page's theme, with the draft drawn
 * below as the real page in a window. Every change is saved to the draft at once; visitors see
 * nothing until he publishes. A changed text is translated into the four other languages, which
 * wait for his confirmation beside it. What is saved and how it is published are unchanged.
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
  const { t, locale } = useI18n();
  const [state, setState] = useState(initial);
  const [selected, setSelected] = useState<LandingSectionId>("hero");
  const [device, setDevice] = useState<Device>("desktop");
  const [tab, setTab] = useState<Tab>("content");
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<{ text: string; conflict: boolean } | null>(null);
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [undo, setUndo] = useState<LandingDoc[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(800);

  const doc = state.draft;
  // Every section is always in the document (parseLandingDoc), so the chosen one is found.
  const section = (doc.sections.find((item) => item.id === selected) ??
    doc.sections[0]) as LandingSection;
  const name = (id: LandingSectionId) => t(sectionNames[id]);

  const take = useCallback((reply: LandingEditorReply) => {
    if (reply.ok) {
      setState(reply.state);
      setError(null);
      return true;
    }
    setNotice("");
    setError({ text: reply.message, conflict: Boolean(reply.conflict) });
    return false;
  }, []);

  async function save(next: LandingDoc) {
    setUndo((list) => [doc, ...list].slice(0, 30));
    setState((current) => ({ ...current, draft: next }));
    setNotice("");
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
    setNotice(t("{ime} je sada na mjestu {n}.", { ime: name(id), n: to + 1 }));
  }
  async function back() {
    const [previous, ...rest] = undo;
    if (!previous) return;
    setUndo(rest);
    setBusy("save");
    if (take(await saveLanding(actor, state.revision, previous)))
      setNotice(t("Posljednja izmjena je poništena."));
    setBusy("");
  }

  // The preview is the real page at the chosen width, shrunk to fit the column.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setRoom(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const width = devices.find((item) => item.id === device)?.width ?? 1280;
  // A column not laid out yet (0 wide) draws the page at its own size rather than at none.
  const scale = room > 0 ? Math.min(1, room / width) : 1;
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
  const saving = busy === "save" || busy === "text" || busy === "image";

  return (
    <AdminScreen
      title={t("Uređivač naslovne")}
      actions={
        <Link href={landingPreviewPath} prefetch={false} className="button">
          <Icon name="eye" aria-hidden="true" />
          {t("Pregled naslovne")}
        </Link>
      }
    >
      <div className={styles.editor}>
        <section className={styles.sections} aria-label={t("Sekcije naslovne")}>
          <p className={`${kit.quiet} ${styles.lead}`}>
            {t("Sekcije naslovne, redom kojim ih posjetilac vidi.")}
          </p>
          <ol>
            {doc.sections.map((item, index) => (
              <li
                key={item.id}
                className={styles.card}
                data-hidden={item.hidden || undefined}
                aria-current={item.id === section.id ? "true" : undefined}
              >
                <button
                  type="button"
                  className={styles.cardName}
                  aria-current={item.id === section.id ? "true" : undefined}
                  onClick={() => setSelected(item.id)}
                >
                  <b>{name(item.id)}</b>
                  <span>{item.hidden ? t("Skrivena") : t("Vidljiva")}</span>
                </button>
                <button
                  type="button"
                  className={styles.round}
                  aria-label={t("Pomjeri {ime} gore", { ime: name(item.id) })}
                  disabled={index === 0 || Boolean(busy)}
                  onClick={() => move(item.id, -1)}
                >
                  <Icon name="chevron" className={styles.up} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.round}
                  aria-label={t("Pomjeri {ime} dolje", { ime: name(item.id) })}
                  disabled={index === doc.sections.length - 1 || Boolean(busy)}
                  onClick={() => move(item.id, 1)}
                >
                  <Icon name="chevron" className={styles.down} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.round}
                  aria-label={
                    item.hidden
                      ? t("Prikaži {ime}", { ime: name(item.id) })
                      : t("Sakrij {ime}", { ime: name(item.id) })
                  }
                  aria-pressed={item.hidden}
                  disabled={Boolean(busy)}
                  onClick={() => change(item.id, { hidden: !item.hidden })}
                >
                  <Icon name={item.hidden ? "block" : "eye"} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.detail} aria-labelledby="uredjivac-sekcija">
          <div className={styles.bar}>
            <div>
              <h2 id="uredjivac-sekcija" className={styles.title}>
                {tab === "theme" ? t("Tema naslovne") : name(section.id)}
              </h2>
              <span className={styles.status} role="status">
                {saving ? (
                  <Chip>{t("Spremanje…")}</Chip>
                ) : changed ? (
                  <Chip tone="wait">{t("Sačuvano u nacrtu")}</Chip>
                ) : (
                  <Chip tone="ok" icon="check">
                    {t("Objavljeno")}
                  </Chip>
                )}
              </span>
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className="button button-small"
                title={t("Poništi posljednju izmjenu")}
                onClick={back}
                disabled={!undo.length || Boolean(busy)}
              >
                <UndoMark />
                {t("Poništi")}
              </button>
              <button
                type="button"
                className="button button-small"
                onClick={() => setHistory(true)}
              >
                <Icon name="clock" aria-hidden="true" />
                {t("Historija")}
              </button>
              <button
                type="button"
                className="button button-small button-ink"
                disabled={!changed || Boolean(busy)}
                onClick={() => setConfirming(true)}
              >
                {t("Objavi")}
              </button>
            </div>
          </div>

          {error && (
            <Note tone="error" icon="warning" role="alert">
              {t(error.text)}
              {error.conflict && (
                <>
                  {" "}
                  <button
                    type="button"
                    className={kit.textLink}
                    onClick={() => window.location.reload()}
                  >
                    {t("Učitaj ponovo")}
                  </button>
                </>
              )}
            </Note>
          )}
          {notice && !error && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}

          <Pills
            label={t("Postavke sekcije")}
            items={[
              { id: "content", label: t("Sadržaj") },
              { id: "look", label: t("Izgled") },
              { id: "motion", label: t("Animacija") },
              { id: "theme", label: t("Tema") },
            ]}
            value={tab}
            onChange={setTab}
            row
          />

          <div className={styles.body}>
            {tab === "content" && (
              <>
                {(sectionImages[section.id] ?? []).map((src) => (
                  <PictureField
                    key={src}
                    alsoIn={landingSectionIds
                      .filter((id) => id !== section.id && sectionImages[id]?.includes(src))
                      .map(name)}
                    current={doc.images[src] ? landingImageUrl(doc.images[src] as string) : src}
                    replaced={Boolean(doc.images[src])}
                    busy={Boolean(busy)}
                    onUpload={async (file) => {
                      setBusy("image");
                      setNotice("");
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
                  <p className={kit.quiet}>
                    {t("Ova sekcija nema tekstova koji se ovdje mijenjaju.")}
                  </p>
                )}
                {sectionTexts[section.id].map(({ key, label }) => (
                  <TextField
                    key={key}
                    label={t(given(label))}
                    builtText={key}
                    doc={doc}
                    busy={Boolean(busy)}
                    onText={async (bs) => {
                      setBusy("text");
                      setNotice("");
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
              </>
            )}
            {tab === "look" && (
              <>
                {fullBleedSections.includes(section.id) ? (
                  <div className={styles.choiceField}>
                    <span className={kit.fieldLabel}>{t("Širina")}</span>
                    <p className={kit.quiet}>{t("Ova sekcija ide cijelom širinom ekrana.")}</p>
                  </div>
                ) : (
                  <Choice
                    label={t("Širina")}
                    items={[
                      ["narrow", msg("Uska")],
                      ["medium", msg("Kao sada")],
                      ["full", msg("Šira")],
                    ]}
                    value={section.width}
                    busy={Boolean(busy)}
                    onChange={(width) => change(section.id, { width })}
                  />
                )}
                <Choice
                  label={t("Pozadina")}
                  items={[
                    ["theme", msg("Bez pozadine")],
                    ["soft", msg("Blagi naglasak")],
                  ]}
                  value={section.background}
                  busy={Boolean(busy)}
                  onChange={(background) => change(section.id, { background })}
                />
                <p className={`${kit.quiet} ${styles.hint}`}>
                  {t(
                    "Boje i fontovi su iz teme, pa naslovna ostaje u izgledu AhiBizza. Zlatna je samo za riječ Business.",
                  )}
                </p>
              </>
            )}
            {tab === "motion" && (
              <label className={styles.switch}>
                <span>
                  {t("Pokreti sekcije")}
                  <small>
                    {t(
                      "Kako su napravljeni za ovu sekciju. Ko je na telefonu isključio animacije, ionako vidi sekciju bez pokreta.",
                    )}
                  </small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={section.motion === "built"}
                  checked={section.motion === "built"}
                  disabled={Boolean(busy)}
                  onChange={(event) =>
                    change(section.id, { motion: event.target.checked ? "built" : "none" })
                  }
                />
              </label>
            )}
            {tab === "theme" && (
              <ThemeFields
                theme={doc.theme}
                busy={Boolean(busy)}
                onTheme={(theme) => save({ ...doc, theme })}
              />
            )}
          </div>

          <div className={styles.preview}>
            <Pills
              label={t("Veličina pregleda")}
              items={devices.map((item) => ({ id: item.id, label: t(item.label) }))}
              value={device}
              onChange={setDevice}
              row
            />
            <div className={styles.stage} ref={stage}>
              <div className={styles.window} style={{ width: width * scale }}>
                <div className={styles.windowTop} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <span>ahibizz</span>
                </div>
                <div className={styles.frameBox} style={{ height: previewHeight }}>
                  <iframe
                    ref={frame}
                    key={state.revision}
                    title={t("Pregled nacrta naslovne")}
                    src={`${landingPreviewPath}?v=${state.revision}`}
                    onLoad={mark}
                    style={{
                      width,
                      height: previewHeight / scale,
                      transform: `scale(${scale})`,
                    }}
                  />
                </div>
              </div>
              <Link href={landingPreviewPath} prefetch={false} className={styles.float}>
                <Icon name="eye" aria-hidden="true" />
                {t("Pregled naslovne")}
              </Link>
            </div>
          </div>
        </section>
      </div>

      <Sheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t("Objaviti promjene?")}
        closeLabel={t("Zatvori")}
      >
        <div className={styles.dialog}>
          <p>{t("Ovo vide svi posjetioci naslovne čim objaviš.")}</p>
          <ul>
            {summary(doc, state.published, t).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {unchecked > 0 && (
            <p className={styles.warn}>
              {t(
                bosnianForm(
                  unchecked,
                  msg("{n} tekst ima prijevod koji još nisi provjerio."),
                  msg("{n} teksta imaju prijevode koje još nisi provjerio."),
                  msg("{n} tekstova ima prijevode koje još nisi provjerio."),
                ),
                { n: unchecked },
              )}{" "}
              {t("Možeš objaviti i provjeriti ih kasnije.")}
            </p>
          )}
          <div className={styles.dialogActions}>
            <button type="button" className="button" onClick={() => setConfirming(false)}>
              {t("Nastavi uređivati")}
            </button>
            <button
              type="button"
              className="button button-ink"
              disabled={Boolean(busy)}
              onClick={async () => {
                setBusy("publish");
                if (take(await publishLanding(actor, state.revision))) {
                  setConfirming(false);
                  setNotice(t("Objavljeno na naslovnoj."));
                }
                setBusy("");
              }}
            >
              {busy === "publish" ? t("Objavljujem…") : t("Objavi sada")}
            </button>
          </div>
        </div>
      </Sheet>

      <Sheet
        open={history}
        onClose={() => setHistory(false)}
        title={t("Objavljene verzije")}
        closeLabel={t("Zatvori")}
      >
        <History
          state={state}
          changed={changed}
          locale={locale}
          busy={Boolean(busy)}
          onRestore={async (at) => {
            setBusy("restore");
            // Poništi brings back the draft the restore replaced.
            if (take(await restoreLanding(actor, state.revision, at))) {
              setUndo((list) => [doc, ...list].slice(0, 30));
              setHistory(false);
              setNotice(t("Verzija je vraćena u nacrt. Objavi je da je vide posjetioci."));
            }
            setBusy("");
          }}
        />
      </Sheet>
    </AdminScreen>
  );
}

/** What publishing would change, in a few lines. */
function summary(
  draft: LandingDoc,
  live: LandingDoc,
  t: (text: string, values?: Record<string, string | number>) => string,
): string[] {
  const lines: string[] = [];
  const order = (doc: LandingDoc) => doc.sections.map((item) => item.id).join();
  if (order(draft) !== order(live)) lines.push(t("Novi redoslijed sekcija"));
  for (const item of draft.sections) {
    const before = live.sections.find((other) => other.id === item.id);
    const ime = t(sectionNames[item.id]);
    if (before?.hidden !== item.hidden)
      lines.push(
        item.hidden ? t("{ime}: sakrivena", { ime }) : t("{ime}: ponovo vidljiva", { ime }),
      );
    else if (
      before.width !== item.width ||
      before.background !== item.background ||
      before.motion !== item.motion
    )
      lines.push(t("{ime}: novi izgled", { ime }));
  }
  const texts = new Set([...Object.keys(draft.texts), ...Object.keys(live.texts)]);
  const changedTexts = [...texts].filter(
    (key) => JSON.stringify(draft.texts[key]) !== JSON.stringify(live.texts[key]),
  ).length;
  if (changedTexts)
    lines.push(
      t(bosnianForm(changedTexts, msg("{n} tekst"), msg("{n} teksta"), msg("{n} tekstova")), {
        n: changedTexts,
      }),
    );
  if (JSON.stringify(draft.images) !== JSON.stringify(live.images)) lines.push(t("Nove slike"));
  if (JSON.stringify(draft.theme) !== JSON.stringify(live.theme))
    lines.push(t("Nova boja isticanja"));
  return lines.length ? lines : [t("Nema promjena")];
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
  const { t } = useI18n();
  const entry = doc.texts[builtText];
  const current = entry?.bs ?? builtText;
  const [value, setValue] = useState(current);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(current), [current]);
  const dirty = value.trim() !== current;
  return (
    <div className={styles.field} data-changed={entry ? "" : undefined}>
      <label>
        <span className={kit.fieldLabel}>
          {label}
          {entry && <span className={styles.changedMark}>{t("Izmijenjeno")}</span>}
        </span>
        <textarea
          className={`${kit.input} ${styles.textarea}`}
          value={value}
          rows={Math.min(6, Math.max(1, Math.ceil(value.length / 40)))}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      {(dirty || entry) && (
        <div className={styles.fieldActions}>
          {entry && !dirty && (
            <button
              type="button"
              className={kit.textLink}
              disabled={busy}
              onClick={() => onText(builtText)}
            >
              {t("Vrati izvorni tekst")}
            </button>
          )}
          {dirty && (
            <button
              type="button"
              className="button button-small button-ink"
              disabled={busy || !value.trim()}
              onClick={async () => {
                setSaving(true);
                await onText(value);
                setSaving(false);
              }}
            >
              {saving ? t("Spremam i prevodim…") : t("Sačuvaj i prevedi")}
            </button>
          )}
        </div>
      )}
      {entry && (
        <ul className={styles.translations} aria-label={t("Prijevodi")}>
          {translatedLocales.map((locale) => {
            const item = entry.translations[locale];
            return (
              <li key={locale}>
                <span className={styles.lang} lang={locale}>
                  {localeNames[locale]}
                </span>
                {editing === locale ? (
                  <span className={styles.translationEdit}>
                    <textarea
                      className={`${kit.input} ${styles.textarea}`}
                      aria-label={localeNames[locale]}
                      lang={locale}
                      dir={locale === "ar" ? "rtl" : "auto"}
                      value={draft}
                      rows={2}
                      onChange={(event) => setDraft(event.target.value)}
                    />
                    <button
                      type="button"
                      className="button button-small button-ink"
                      disabled={busy || !draft.trim()}
                      onClick={() => {
                        onTranslations({
                          ...entry.translations,
                          [locale]: { text: draft.trim(), checked: true, manual: true },
                        });
                        setEditing(null);
                      }}
                    >
                      {t("Sačuvaj")}
                    </button>
                  </span>
                ) : (
                  <span
                    className={styles.translated}
                    lang={item ? locale : undefined}
                    dir={locale === "ar" && item ? "rtl" : "auto"}
                  >
                    {item?.text ?? t("Prijevod nije stigao; ostaje stari prijevod.")}
                  </span>
                )}
                {editing !== locale && (
                  <span className={styles.translationActions}>
                    {item && !item.checked && (
                      <button
                        type="button"
                        className="button button-small"
                        disabled={busy}
                        onClick={() =>
                          onTranslations({
                            ...entry.translations,
                            [locale]: { ...item, checked: true },
                          })
                        }
                      >
                        {t("Potvrdi")}
                      </button>
                    )}
                    {item?.checked && (
                      <Chip tone="ok" icon="check">
                        {t("Potvrđeno")}
                      </Chip>
                    )}
                    <button
                      type="button"
                      className={kit.textLink}
                      disabled={busy}
                      onClick={() => {
                        setDraft(item?.text ?? "");
                        setEditing(locale);
                      }}
                    >
                      {t("Uredi")}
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
  changed,
  locale,
  busy,
  onRestore,
}: {
  state: LandingEditorState;
  changed: boolean;
  locale: Locale;
  busy: boolean;
  onRestore: (at: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className={styles.history}>
      {state.history.length === 0 ? (
        <p className={kit.quiet}>{t("Još ništa nije objavljeno iz uređivača.")}</p>
      ) : (
        <ol>
          {state.history.map((version, index) => (
            <li key={version.at} className={styles.version}>
              <span className={styles.historyMark} aria-hidden="true">
                <Icon name="clock" />
              </span>
              <span className={styles.historyText}>
                <span className={styles.versionWhen}>{versionTime(version.at, locale)}</span>
                <span className={styles.versionWho}>{t("AhiBizz administracija")}</span>
              </span>
              {index === 0 && (
                <Chip tone="ok" icon="check">
                  {t("Uživo")}
                </Chip>
              )}
              {(index > 0 || changed) && (
                <button
                  type="button"
                  className="button button-small"
                  disabled={busy}
                  onClick={() => onRestore(version.at)}
                >
                  {t("Vrati ovu")}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      <div className={styles.historyBuilt}>
        <button
          type="button"
          className="button button-small"
          disabled={busy}
          onClick={() => onRestore("built")}
        >
          {t("Vrati izvornu naslovnu")}
        </button>
        <p className={kit.quiet}>
          {t("Stranica kakva je napravljena, bez ijedne izmjene iz uređivača.")}
        </p>
      </div>
      <p className={kit.quiet}>
        {t(
          "Vraćena verzija postaje nacrt. Uživo ide tek kad je objaviš, pa ništa nije izgubljeno.",
        )}
      </p>
    </div>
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
  const { t } = useI18n();
  const [error, setError] = useState("");
  return (
    <div className={styles.field} data-changed={replaced ? "" : undefined}>
      <span className={kit.fieldLabel}>
        {t("Slika u nacrtanom telefonu")}
        {replaced && <span className={styles.changedMark}>{t("Izmijenjeno")}</span>}
      </span>
      <div className={styles.picture}>
        {/* biome-ignore lint/performance/noImgElement: A small preview of the chosen picture. */}
        <img src={current} alt="" width={72} height={72} />
        <label className="button button-small" data-disabled={busy || undefined}>
          {t("Zamijeni sliku")}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className={kit.sr}
            disabled={busy}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setError("");
              try {
                await onUpload(await shrink(file));
              } catch {
                setError(msg("Ovu sliku nije moguće otvoriti. Izaberi JPG, PNG ili WEBP."));
              }
            }}
          />
        </label>
        {replaced && (
          <button type="button" className={kit.textLink} disabled={busy} onClick={onReset}>
            {t("Vrati izvornu")}
          </button>
        )}
      </div>
      {alsoIn.length > 0 && (
        <p className={`${kit.quiet} ${styles.hint}`}>
          {t("Ista slika je i u: {mjesta}. Mijenja se na oba mjesta.", {
            mjesta: alsoIn.join(", "),
          })}
        </p>
      )}
      {error && (
        <p className={styles.bad} role="alert">
          {t(error)}
        </p>
      )}
    </div>
  );
}

const builtAccent = { light: "#0e6b60", dark: "#7be3b7" } as const;

function ThemeFields({
  theme,
  busy,
  onTheme,
}: {
  theme: LandingTheme;
  busy: boolean;
  onTheme: (theme: LandingTheme) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <p className={`${kit.quiet} ${styles.lead}`}>
        {t(
          "Boja isticanja za cijelu naslovnu: dugmad, linkovi i oznake. Aplikacija ostaje u svojim bojama. Boja se sačuva samo ako se tekst na njoj i oko nje može čitati.",
        )}
      </p>
      {(
        [
          ["light", msg("Svijetla tema"), "#f6f5f2"],
          ["dark", msg("Tamna tema"), "#090b0e"],
        ] as const
      ).map(([mode, label, page]) => (
        <AccentField
          key={mode}
          label={t(label)}
          value={theme[mode] ?? builtAccent[mode]}
          changed={theme[mode] !== null}
          problem={(hex) => accentProblem(hex, mode)}
          ratio={(hex) => contrast(hex, page)}
          busy={busy}
          onSave={(hex) => onTheme({ ...theme, [mode]: hex === builtAccent[mode] ? null : hex })}
          onReset={() => onTheme({ ...theme, [mode]: null })}
        />
      ))}
      <p className={`${kit.quiet} ${styles.hint}`}>
        {t("Zlatna ostaje samo za riječ Business, a fontovi ostaju Manrope.")}
      </p>
    </>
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
  const { t, locale } = useI18n();
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value), [value]);
  const clean = hex.trim().toLowerCase();
  const issue = problem(clean);
  const readable: ReactNode = issue
    ? t(given(issue))
    : t("Čitljivo: {omjer} : 1 prema stranici.", {
        // Bosnian keeps its decimal comma even where the browser has no Bosnian number format.
        omjer:
          locale === "bs"
            ? ratio(clean).toFixed(1).replace(".", ",")
            : new Intl.NumberFormat(`${locale}-u-nu-latn`, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              }).format(ratio(clean)),
      });
  return (
    <fieldset className={styles.accent}>
      <legend className={kit.fieldLabel}>{label}</legend>
      <div className={styles.accentRow}>
        <input
          type="color"
          aria-label={t("{oznaka}: boja", { oznaka: label })}
          value={/^#[0-9a-f]{6}$/.test(clean) ? clean : value}
          onChange={(event) => setHex(event.target.value)}
        />
        <input
          type="text"
          className={kit.input}
          dir="ltr"
          aria-label={t("{oznaka}: kod boje", { oznaka: label })}
          value={hex}
          maxLength={7}
          onChange={(event) => setHex(event.target.value)}
        />
        <button
          type="button"
          className="button button-small button-ink"
          disabled={busy || Boolean(issue) || clean === value}
          onClick={() => onSave(clean)}
        >
          {t("Sačuvaj")}
        </button>
      </div>
      <p className={issue ? styles.bad : `${kit.quiet} ${styles.hint}`}>{readable}</p>
      {changed && (
        <button type="button" className={kit.textLink} disabled={busy} onClick={onReset}>
          {t("Vrati izvornu boju")}
        </button>
      )}
    </fieldset>
  );
}
