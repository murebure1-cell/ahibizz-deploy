"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type DesignVariant,
  defaultVisualDesign,
  designProperties,
  designTargets,
  parseVisualDesign,
  type VisualDesign,
} from "../../lib/visual-design";
import type { VisualDesignState } from "../../server/visual-design-store";
import type { DraftState } from "../landing-editor/draft";
import {
  EditorFrame,
  type EditorPane,
  EditorParts,
  editor,
  isPhone,
  ScaledPage,
} from "../landing-editor/EditorFrame";
import { PanelSegment, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { designerFramePath } from "./AppProviders";
import { HomeEditor, StyleInspector } from "./DesignInspector";
import { saveVisualDesign } from "./design-actions";
import { frameChannel, isScreen, type SimulatorScreen, screens } from "./simulator";
import styles from "./visual-designer.module.css";

const variants: readonly [DesignVariant, string][] = [
  ["base", "Svi ekrani"],
  ["mobile", "Telefon"],
  ["dark", "Tamna tema"],
  ["mobileDark", "Telefon u tamnoj temi"],
];
function firstTarget(screen: SimulatorScreen) {
  return {
    home: "home-hero",
    search: "search-form",
    business: "business-profile",
    auth: "auth-form",
    account: "account-panel",
    profile: "personal-profile",
    messages: "messages-panel",
    booking: "booking-panel",
  }[screen];
}
/** What can be chosen on a screen: its own parts, and on the home the cards of the directory. */
function onScreen(screen: SimulatorScreen) {
  return designTargets.filter(
    (target) =>
      target.screen === screen || (screen === "home" && target.id.startsWith("directory-")),
  );
}
const everywhere = designTargets.filter((target) => target.screen === "global");
/** The home's own part of the list: its texts, picture and order instead of one element's look. */
const homeContent = { id: "home-content", name: "Sadržaj početne" };
function same(a: VisualDesign, b: VisualDesign) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function validate(design: VisualDesign) {
  try {
    return parseVisualDesign(design);
  } catch {
    return null;
  }
}

/**
 * "Početna u aplikaciji": the app's home and the look of every screen, in the manner of the
 * drawing "Urednik" (2026-12-23). The draft is saved with its button, not by itself.
 */
export function VisualDesigner({ initial, actor }: { initial: VisualDesignState; actor: string }) {
  const [saved, setSaved] = useState(initial),
    [design, setDesign] = useState(initial.draft),
    [history, setHistory] = useState<VisualDesign[]>([]),
    [savedAt, setSavedAt] = useState<Date | null>(null);
  const [width, setWidth] = useState(390),
    [dark, setDark] = useState(false),
    [screen, setScreen] = useState<SimulatorScreen>("home"),
    [selected, setSelected] = useState("home-hero"),
    [inspect, setInspect] = useState(true);
  const [variant, setVariant] = useState<DesignVariant>("base"),
    [computed, setComputed] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<DraftState["busy"]>(null),
    [notice, setNotice] = useState(""),
    [conflict, setConflict] = useState(false),
    [confirm, setConfirm] = useState<"publish" | "reset" | null>(null);
  const [pane, setPane] = useState<EditorPane>("preview"),
    [content, setContent] = useState(true),
    [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null),
    busyGuard = useRef(false);
  const validDesign = useMemo(() => validate(design), [design]);
  const dirty = validDesign ? !same(validDesign, saved.draft) : true;
  const unpublished = validDesign ? !same(validDesign, saved.published) : true;
  const sendState = useCallback(() => {
    if (!validDesign || !frame.current?.contentWindow) return;
    frame.current.contentWindow.postMessage(
      {
        channel: frameChannel,
        type: "update",
        dark,
        screen,
        inspect,
        selected,
        design: validDesign,
      },
      window.location.origin,
    );
  }, [validDesign, dark, screen, inspect, selected]);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (
        !frame.current ||
        event.source !== frame.current.contentWindow ||
        event.origin !== window.location.origin ||
        event.data?.channel !== frameChannel
      )
        return;
      const msg = event.data;
      if (msg.type === "ready") {
        setReady(true);
        sendState();
      }
      if (msg.type === "select" && designTargets.some((t) => t.id === msg.id)) {
        setSelected(msg.id);
        setComputed({});
        setContent(false);
        setPane("fields");
      }
      if (msg.type === "navigate" && isScreen(msg.screen)) {
        setScreen(msg.screen);
        setSelected(firstTarget(msg.screen));
        setContent(true);
      }
      if (
        msg.type === "computed" &&
        msg.id === selected &&
        msg.values &&
        typeof msg.values === "object"
      ) {
        const properties: Record<string, string> = {};
        for (const { name } of designProperties)
          if (typeof msg.values[name] === "string" && msg.values[name].length < 400)
            properties[name] = msg.values[name];
        setComputed(properties);
      }
    }
    window.addEventListener("message", receive);
    sendState();
    return () => window.removeEventListener("message", receive);
  }, [sendState, selected]);
  function edit(next: VisualDesign) {
    if (busyGuard.current || same(next, design)) return;
    setHistory((h) => [...h.slice(-39), design]);
    setDesign(next);
    if (!conflict) setNotice("");
  }
  function undo() {
    const last = history.at(-1);
    if (last && !busyGuard.current) {
      setDesign(last);
      setHistory(history.slice(0, -1));
      if (!conflict) setNotice("");
    }
  }
  function chooseScreen(next: SimulatorScreen) {
    setScreen(next);
    setSelected(firstTarget(next));
    setComputed({});
    setContent(true);
  }
  function choosePart(id: string) {
    setContent(id === homeContent.id);
    setPane("fields");
    if (id === homeContent.id) return;
    // The preview tells the look of a part as it is chosen, not again for the one that stands.
    if (id !== selected) setComputed({});
    setSelected(id);
    setInspect(true);
  }
  function chooseVariant(next: DesignVariant) {
    setVariant(next);
    if (next === "mobile" || next === "mobileDark") {
      if (width > 760) setWidth(390);
    }
    if (next === "dark" || next === "mobileDark") setDark(true);
    if (next === "mobile") setDark(false);
  }
  async function save(mode: "draft" | "publish") {
    if (!validDesign || busyGuard.current || conflict) return;
    busyGuard.current = true;
    setBusy(mode === "draft" ? "save" : "publish");
    setNotice("");
    try {
      const result = await saveVisualDesign(actor, saved.revision, validDesign, mode);
      if (result.ok) {
        setSaved(result.state);
        setDesign(result.state.draft);
        setSavedAt(new Date());
      } else {
        setConflict(Boolean(result.conflict));
        setNotice(result.message);
      }
    } catch {
      setNotice("Veza je prekinuta. Provjeri nacrt prije ponovnog spremanja.");
    } finally {
      setBusy(null);
      setConfirm(null);
      busyGuard.current = false;
    }
  }
  const parts = [
    ...(screen === "home" ? [homeContent] : []),
    ...onScreen(screen).map(({ id, label }) => ({ id, name: label })),
  ];
  const chosen = screen === "home" && content ? homeContent.id : selected;
  return (
    <EditorFrame
      title="Početna u aplikaciji"
      draft={{ busy, conflict, unsaved: dirty, changed: unpublished, savedAt }}
      problem={
        notice || (validDesign ? "" : "Provjeri dužinu teksta, prelome reda i glavni naslov.")
      }
      onUndo={history.length ? undo : undefined}
      actions={
        <>
          <button
            type="button"
            className={panel.quiet}
            disabled={busy !== null || !dirty || !validDesign || conflict}
            onClick={() => void save("draft")}
          >
            Sačuvaj nacrt
          </button>
          <button
            type="button"
            className={panel.main}
            disabled={busy !== null || !unpublished || !validDesign || conflict}
            onClick={() => setConfirm("publish")}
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
          <label className={panel.field}>
            <span>Ekran</span>
            <select
              className={panel.input}
              value={screen}
              onChange={(e) => {
                if (isScreen(e.target.value)) chooseScreen(e.target.value);
              }}
            >
              {screens.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <EditorParts parts={parts} current={chosen} onChoose={choosePart} />
          <EditorParts
            title="Na svim ekranima"
            parts={everywhere.map(({ id, label }) => ({ id, name: label }))}
            current={chosen}
            onChoose={choosePart}
          />
        </>
      }
      preview={
        <>
          <ScaledPage
            ref={frame}
            src={designerFramePath}
            title="Pregled aplikacije"
            sandbox="allow-scripts allow-same-origin"
            width={width}
            onLoad={sendState}
          />
          <div className={styles.tools}>
            {isPhone(width) && (
              <PanelSegment
                label="Širina telefona"
                parts={[360, 390, 412].map((size) => ({
                  label: String(size),
                  current: size === width,
                  onSelect: () => setWidth(size),
                }))}
              />
            )}
            <PanelSegment
              label="Tema pregleda"
              parts={[
                { label: "Svijetla", current: !dark, onSelect: () => setDark(false) },
                { label: "Tamna", current: dark, onSelect: () => setDark(true) },
              ]}
            />
            <PanelSegment
              label="Klik u pregledu"
              parts={[
                { label: "Odaberi element", current: inspect, onSelect: () => setInspect(true) },
                { label: "Isprobaj ekran", current: !inspect, onSelect: () => setInspect(false) },
              ]}
            />
          </div>
          {!ready && (
            <p className={editor.note} role="status">
              Povezivanje pregleda…
            </p>
          )}
        </>
      }
      // One element after another keeps the groups that are open.
      part={chosen === homeContent.id ? chosen : "look"}
      heading={
        chosen === homeContent.id
          ? homeContent.name
          : (designTargets.find((t) => t.id === chosen)?.label ?? "")
      }
      fields={
        <>
          <fieldset disabled={busy !== null} className={styles.fields}>
            {chosen === homeContent.id ? (
              <HomeEditor design={design} change={edit} />
            ) : (
              <>
                <label className={panel.field}>
                  <span>Primijeni na</span>
                  <select
                    className={panel.input}
                    value={variant}
                    onChange={(e) => chooseVariant(e.target.value as DesignVariant)}
                  >
                    {variants.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <StyleInspector
                  target={selected}
                  variant={variant}
                  design={design}
                  computed={computed}
                  change={edit}
                />
              </>
            )}
            <button type="button" className={panel.quiet} onClick={() => setConfirm("reset")}>
              Vrati osnovni izgled
            </button>
          </fieldset>
          <p className={editor.note}>
            Nacrt se čuva kad klikneš Sačuvaj nacrt. Gosti ga vide tek kad klikneš Objavi.
          </p>
        </>
      }
    >
      <Sheet
        open={confirm === "publish"}
        onClose={() => setConfirm(null)}
        title="Objaviti ovaj izgled?"
        closeLabel="Zatvori"
      >
        <div className={editor.sheet}>
          <p>Svi ga vide čim klikneš Objavi sada.</p>
          <div className={editor.sheetActions}>
            <button type="button" className={panel.quiet} onClick={() => setConfirm(null)}>
              Nastavi uređivati
            </button>
            <button
              type="button"
              className={panel.main}
              disabled={busy !== null}
              onClick={() => void save("publish")}
            >
              {busy === "publish" ? "Objavljujem…" : "Objavi sada"}
            </button>
          </div>
        </div>
      </Sheet>
      <Sheet
        open={confirm === "reset"}
        onClose={() => setConfirm(null)}
        title="Vratiti osnovni izgled?"
        closeLabel="Zatvori"
      >
        <div className={editor.sheet}>
          <p>
            Svi ekrani u nacrtu vraćaju se na osnovni izgled. Objavljeno ostaje kakvo jeste dok ne
            klikneš Objavi.
          </p>
          <div className={editor.sheetActions}>
            <button type="button" className={panel.quiet} onClick={() => setConfirm(null)}>
              Odustani
            </button>
            <button
              type="button"
              className={panel.main}
              onClick={() => {
                edit(defaultVisualDesign());
                setConfirm(null);
              }}
            >
              Vrati osnovni izgled
            </button>
          </div>
        </div>
      </Sheet>
    </EditorFrame>
  );
}
