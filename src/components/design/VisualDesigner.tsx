"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import {
  type DesignVariant,
  defaultVisualDesign,
  designProperties,
  designTargets,
  parseVisualDesign,
  type VisualDesign,
} from "../../lib/visual-design";
import type { VisualDesignState } from "../../server/visual-design-store";
import { AdminScreen, Note, Pills, State } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { designerFramePath } from "./AppProviders";
import { HomeEditor, StyleInspector } from "./DesignInspector";
import { saveVisualDesign } from "./design-actions";
import { frameChannel, isScreen, type SimulatorScreen, screens } from "./simulator";
import styles from "./visual-designer.module.css";

const devices = [
  ["360", msg("Telefon 360")],
  ["390", msg("Telefon 390")],
  ["412", msg("Telefon 412")],
  ["768", msg("Tablet 768")],
  ["1280", msg("Računar 1280")],
] as const;
type DeviceId = (typeof devices)[number][0];
const variants: readonly [DesignVariant, string][] = [
  ["base", msg("Svi ekrani")],
  ["mobile", msg("Telefon")],
  ["dark", msg("Tamna tema")],
  ["mobileDark", msg("Telefon u tamnoj temi")],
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
    admin: "admin-panel",
  }[screen];
}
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

/** The prototype's "izbor": a row of small pressed buttons (device, theme, mode). */
function Choice<T extends string>({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  items: readonly { id: T; label: string }[];
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: pressed buttons in a row, as Pills in the kit.
    <div className={styles.choice} role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === value}
          onClick={() => item.id !== value && onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** The undo arrow of the prototype's "Poništi posljednju izmjenu" (Icon has no undo mark). */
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

/**
 * Izgled (prototype v5 "sadrzaj/izgled"): the properties on the start side, the device pills, the
 * state and the simulator on the other. Saving, publishing and their confirmations work as before.
 */
export function VisualDesigner({ initial, actor }: { initial: VisualDesignState; actor: string }) {
  const t = useT();
  const [saved, setSaved] = useState(initial),
    [design, setDesign] = useState(initial.draft),
    [history, setHistory] = useState<VisualDesign[]>([]);
  const [width, setWidth] = useState(390),
    [dark, setDark] = useState(false),
    [screen, setScreen] = useState<SimulatorScreen>("home"),
    [selected, setSelected] = useState("home-hero"),
    [inspect, setInspect] = useState(true);
  const [variant, setVariant] = useState<DesignVariant>("base"),
    [computed, setComputed] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null),
    [conflict, setConflict] = useState(false),
    [confirm, setConfirm] = useState<"publish" | "reset" | null>(null);
  const [mobilePane, setMobilePane] = useState<"preview" | "edit">("preview");
  const [availableWidth, setAvailableWidth] = useState(390),
    [availableHeight, setAvailableHeight] = useState(650),
    [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null),
    device = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLDivElement>(null),
    busyGuard = useRef(false);
  const validDesign = useMemo(() => validate(design), [design]);
  const dirty = validDesign ? !same(validDesign, saved.draft) : true;
  const unpublished = validDesign ? !same(validDesign, saved.published) : true;
  const scale = Math.min(1, Math.max(1, availableWidth) / width);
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
      const data = event.data;
      if (data.type === "ready") {
        setReady(true);
        sendState();
      }
      if (data.type === "select" && designTargets.some((target) => target.id === data.id)) {
        setSelected(data.id);
        setComputed({});
        setMobilePane("edit");
      }
      if (data.type === "navigate" && isScreen(data.screen)) {
        setScreen(data.screen);
        setSelected(firstTarget(data.screen));
      }
      if (
        data.type === "computed" &&
        data.id === selected &&
        data.values &&
        typeof data.values === "object"
      ) {
        const properties: Record<string, string> = {};
        for (const { name } of designProperties)
          if (typeof data.values[name] === "string" && data.values[name].length < 400)
            properties[name] = data.values[name];
        setComputed(properties);
      }
    }
    window.addEventListener("message", receive);
    sendState();
    return () => window.removeEventListener("message", receive);
  }, [sendState, selected]);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === el && entry.contentRect.width)
          setAvailableWidth(entry.contentRect.width);
        if (entry.target === device.current && entry.contentRect.height)
          setAvailableHeight(entry.contentRect.height);
      }
    });
    observer.observe(el);
    if (device.current) observer.observe(device.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!dirty) return;
    function leaving(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", leaving);
    return () => window.removeEventListener("beforeunload", leaving);
  }, [dirty]);
  function edit(next: VisualDesign) {
    if (busyGuard.current || same(next, design)) return;
    setHistory((h) => [...h.slice(-39), design]);
    setDesign(next);
    setConfirm(null);
    setNotice(null);
  }
  function undo() {
    const last = history.at(-1);
    if (last && !busyGuard.current) {
      setDesign(last);
      setHistory(history.slice(0, -1));
      setConfirm(null);
      setNotice({ text: msg("Posljednja izmjena je poništena."), failed: false });
    }
  }
  function chooseScreen(next: SimulatorScreen) {
    setScreen(next);
    setSelected(firstTarget(next));
    setComputed({});
  }
  function chooseTarget(id: string) {
    const target = designTargets.find((x) => x.id === id);
    if (!target) return;
    setSelected(id);
    setComputed({});
    setInspect(true);
    if (
      target.screen !== "global" &&
      !(screen === "home" && target.screen === "search" && id.startsWith("directory-"))
    )
      setScreen(target.screen);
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
    setBusy(true);
    setConfirm(null);
    setNotice(null);
    try {
      const result = await saveVisualDesign(actor, saved.revision, validDesign, mode);
      if (result.ok) {
        setSaved(result.state);
        setDesign(result.state.draft);
        setNotice({
          text:
            mode === "draft"
              ? msg("Nacrt je sačuvan. Korisnici ga ne vide dok ga ne objaviš.")
              : msg("Izgled je objavljen."),
          failed: false,
        });
      } else {
        setConflict(Boolean(result.conflict));
        setNotice({ text: result.message, failed: true });
      }
    } catch {
      setNotice({
        text: msg("Veza je prekinuta. Provjeri nacrt prije ponovnog spremanja."),
        failed: true,
      });
    } finally {
      setBusy(false);
      busyGuard.current = false;
    }
  }
  const state: [tone: "ok" | "wait" | "error" | undefined, text: string] = busy
    ? ["wait", t("Spremanje…")]
    : !validDesign
      ? ["error", t("Provjeri dužinu teksta, prelome reda i glavni naslov.")]
      : dirty
        ? ["wait", t("Nespremljene izmjene")]
        : unpublished
          ? [undefined, t("Sačuvani nacrt")]
          : ["ok", t("Trenutno objavljeni izgled")];
  const deviceId = String(width) as DeviceId;
  return (
    <AdminScreen title={t("Izgled")}>
      {notice && (
        <div className={styles.notice}>
          <Note
            tone={notice.failed ? "error" : "ok"}
            icon={notice.failed ? "warning" : "check"}
            role={notice.failed ? "alert" : "status"}
          >
            <p>{t(notice.text)}</p>
            {conflict && (
              <button
                type="button"
                className={`button button-small ${styles.reload}`}
                onClick={() => location.reload()}
              >
                {t("Učitaj noviji nacrt")}
              </button>
            )}
          </Note>
        </div>
      )}
      <div className={styles.switch}>
        <Pills
          label={t("Prikaz uređivača")}
          value={mobilePane}
          onChange={setMobilePane}
          items={[
            { id: "preview", label: t("Simulator") },
            { id: "edit", label: t("Uređivanje") },
          ]}
        />
      </div>
      <div className={styles.editor} data-pane={mobilePane}>
        <aside className={styles.panel} aria-label={t("Svojstva izgleda")}>
          <label className={kit.field}>
            <span className={kit.fieldLabel}>{t("Element")}</span>
            <select
              className={kit.input}
              value={selected}
              onChange={(e) => chooseTarget(e.target.value)}
            >
              {designTargets.map((target) => (
                <option key={target.id} value={target.id}>
                  {t(target.label)}
                </option>
              ))}
            </select>
          </label>
          <label className={kit.field}>
            <span className={kit.fieldLabel}>{t("Primijeni na")}</span>
            <select
              className={kit.input}
              value={variant}
              onChange={(e) => chooseVariant(e.target.value as DesignVariant)}
            >
              {variants.map(([id, label]) => (
                <option key={id} value={id}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className={styles.properties} disabled={busy}>
            <StyleInspector
              target={selected}
              variant={variant}
              design={design}
              computed={computed}
              change={edit}
            />
            {screen === "home" && <HomeEditor design={design} change={edit} />}
          </fieldset>
          <div className={styles.actions}>
            <button
              type="button"
              className="button"
              disabled={!history.length || busy}
              onClick={undo}
            >
              <UndoMark />
              {t("Poništi posljednju izmjenu")}
            </button>
            <button
              type="button"
              className="button"
              disabled={busy || !dirty || !validDesign || conflict}
              onClick={() => void save("draft")}
            >
              {t("Sačuvaj nacrt")}
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={busy || !unpublished || !validDesign || conflict}
              onClick={() => setConfirm("publish")}
            >
              {t("Objavi izgled")}
            </button>
            <button
              type="button"
              className={kit.textLink}
              disabled={busy}
              onClick={() => setConfirm("reset")}
            >
              {t("Vrati osnovni izgled")}
            </button>
          </div>
        </aside>
        <section className={styles.stage} aria-label={t("Simulator aplikacije")}>
          <div className={styles.bar}>
            <Choice
              label={t("Uređaj")}
              value={deviceId}
              onChange={(id) => setWidth(Number(id))}
              items={devices.map(([id, label]) => ({ id, label: t(label) }))}
            />
            <span role="status" className={styles.state}>
              <State tone={state[0]}>{state[1]}</State>
            </span>
          </div>
          <div className={styles.bar}>
            <label className={styles.inline}>
              <span>{t("Ekran")}</span>
              <select
                className={kit.input}
                value={screen}
                onChange={(e) => {
                  if (isScreen(e.target.value)) chooseScreen(e.target.value);
                }}
              >
                {screens.map(([id, label]) => (
                  <option key={id} value={id}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.toggles}>
              <Choice
                label={t("Tema")}
                value={dark ? "dark" : "light"}
                onChange={(id) => setDark(id === "dark")}
                items={[
                  { id: "light", label: t("Svijetla") },
                  { id: "dark", label: t("Tamna") },
                ]}
              />
              <Choice
                label={t("Način rada simulatora")}
                value={inspect ? "inspect" : "try"}
                onChange={(id) => setInspect(id === "inspect")}
                items={[
                  { id: "inspect", label: t("Odaberi element") },
                  { id: "try", label: t("Isprobaj ekran") },
                ]}
              />
            </div>
          </div>
          <div ref={canvas} className={styles.canvas}>
            <div ref={device} className={styles.device} style={{ width: width * scale }}>
              <iframe
                ref={frame}
                src={designerFramePath}
                title={t("Simulator AhiBizz aplikacije")}
                sandbox="allow-scripts allow-same-origin"
                onLoad={sendState}
                style={{
                  width,
                  height: availableHeight / scale,
                  transform: `scale(${scale})`,
                }}
              />
            </div>
          </div>
          {!ready && (
            <p className={kit.quiet} role="status">
              {t("Povezivanje simulatora…")}
            </p>
          )}
        </section>
      </div>
      <Sheet
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === "reset" ? t("Vrati osnovni izgled") : t("Objavi izgled")}
        closeLabel={t("Zatvori")}
      >
        <p className={styles.sheetLead}>
          {confirm === "reset"
            ? t("Vratiti osnovni izgled u radni nacrt?")
            : t("Objaviti ovaj izgled svim korisnicima?")}
        </p>
        <p className={styles.sheetText}>
          {confirm === "reset"
            ? t("Tvoje izmjene u nacrtu se gube. Objavljeni izgled se ne mijenja dok ne objaviš.")
            : t("Izgled se mijenja svima čim objaviš.")}
        </p>
        <div className={styles.sheetActions}>
          <button
            type="button"
            className={confirm === "reset" ? "button button-ink" : "button button-primary"}
            onClick={() => {
              if (confirm === "publish") void save("publish");
              else {
                edit(defaultVisualDesign());
                setConfirm(null);
                setNotice({ text: msg("Osnovni izgled je u nacrtu."), failed: false });
              }
            }}
          >
            {confirm === "reset" ? t("Vrati osnovni izgled") : t("Objavi izgled")}
          </button>
          <button type="button" className="button" onClick={() => setConfirm(null)}>
            {t("Odustani")}
          </button>
        </div>
      </Sheet>
    </AdminScreen>
  );
}
