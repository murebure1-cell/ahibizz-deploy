"use client";

import { useRouter } from "next/navigation";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { contentBack } from "../../lib/admin-navigation";
import { AdminScreen } from "../admin/AdminScreen";
import { PanelSegment, panel } from "../ui/Panel";
import { type DraftState, draftWords } from "./draft";
import styles from "./editor-frame.module.css";

/** The small classes both editors use inside the frame. */
export const editor = styles;

const devices = [
  ["Telefon", 390],
  ["Tablet", 768],
  ["Računar", 1280],
] as const;
export const isPhone = (width: number) => width < 768;

export type EditorPane = "parts" | "preview" | "fields";
const panes = [
  ["parts", "Dijelovi"],
  ["preview", "Pregled"],
  ["fields", "Polja"],
] as const;

/**
 * The frame of both editors of "Sadržaj" (drawing "Urednik", 2026-12-23): the state of the draft
 * in words and the tools beside the title, then the parts of the page, its live preview and the
 * fields of the chosen part. A phone shows one of the three at a time.
 */
export function EditorFrame({
  title,
  draft,
  problem,
  onUndo,
  actions,
  width,
  onWidth,
  pane,
  onPane,
  parts,
  preview,
  part,
  heading,
  fields,
  children,
}: {
  title: string;
  draft: DraftState;
  problem: string;
  /** Takes the last change back; left out while there is nothing to take back. */
  onUndo?: () => void;
  actions: ReactNode;
  width: number;
  onWidth: (width: number) => void;
  pane: EditorPane;
  onPane: (pane: EditorPane) => void;
  parts: ReactNode;
  preview: ReactNode;
  /** Whose fields these are; those of another part start anew, from their top. */
  part: string;
  heading: string;
  fields: ReactNode;
  /** The sheets over the frame. */
  children: ReactNode;
}) {
  const headingId = useId();
  const latest = useRef(draft);
  latest.current = draft;
  const router = useRouter();
  const [next, setNext] = useState<string | null>(null);
  useEffect(() => {
    if (!next || draft.busy) return;
    setNext(null);
    if (!draft.unsaved && !problem) router.push(next);
  }, [next, draft.busy, draft.unsaved, problem, router]);
  useEffect(() => {
    function closing(event: BeforeUnloadEvent) {
      if (latest.current.busy || latest.current.unsaved) event.preventDefault();
    }
    // The menu and the way back are the router's links, about which the browser does not ask.
    // While something is unsaved they open as plain ones, so it does; what is just being saved
    // is waited for, as the server may refuse it.
    function leaving(event: MouseEvent) {
      const { busy, unsaved } = latest.current;
      if ((!busy && !unsaved) || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const link = event.target instanceof Element && event.target.closest("a[href]:not([target])");
      if (!link) return;
      event.stopPropagation();
      if (!busy) return;
      event.preventDefault();
      setNext(link.getAttribute("href"));
    }
    window.addEventListener("beforeunload", closing);
    window.addEventListener("click", leaving, true);
    return () => {
      window.removeEventListener("beforeunload", closing);
      window.removeEventListener("click", leaving, true);
    };
  }, []);
  const chosen = useRef<HTMLElement>(null);
  // On a phone the fields take the place of the list they were chosen in: they start from the
  // top, with the focus that would be lost with the list.
  useEffect(() => {
    if (pane !== "fields" || !window.matchMedia("(max-width: 900px)").matches) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    if (!document.activeElement?.getClientRects().length)
      chosen.current?.focus({ preventScroll: true });
  }, [pane]);

  const widths = (
    <PanelSegment
      label="Veličina pregleda"
      parts={devices.map(([label, size]) => ({
        label,
        current: isPhone(size) ? isPhone(width) : size === width,
        onSelect: () => onWidth(size),
      }))}
    />
  );
  return (
    <AdminScreen
      title={title}
      back={contentBack}
      tools={
        <>
          <span className={styles.words} role="status">
            {draftWords(draft)}
          </span>
          {onUndo && (
            <button
              type="button"
              className={panel.link}
              disabled={draft.busy !== null}
              onClick={onUndo}
            >
              Poništi
            </button>
          )}
          <div className={panel.wide}>{widths}</div>
          {actions}
        </>
      }
    >
      {problem && (
        <p className={panel.error} role="alert">
          {problem}
          {draft.conflict && (
            <button type="button" onClick={() => window.location.reload()}>
              Učitaj noviju verziju
            </button>
          )}
        </p>
      )}
      <div className={`${panel.narrow} ${styles.even}`}>
        <PanelSegment
          label="Prikaz uređivača"
          parts={panes.map(([id, label]) => ({
            label,
            current: pane === id,
            onSelect: () => onPane(id),
          }))}
        />
      </div>
      <div className={styles.columns} data-pane={pane}>
        <section className={styles.parts} aria-label="Dijelovi">
          {parts}
        </section>
        <section className={styles.preview} aria-label="Pregled">
          <div className={panel.narrow}>{widths}</div>
          {preview}
        </section>
        <section
          key={part}
          ref={chosen}
          tabIndex={-1}
          className={styles.fields}
          aria-labelledby={headingId}
        >
          <h2 id={headingId} className={panel.cardTitle}>
            {heading}
          </h2>
          {fields}
        </section>
      </div>
      {children}
    </AdminScreen>
  );
}

/** The parts of the page in one card, the chosen one lit; `end` is a control in the row itself. */
export function EditorParts<Id extends string>({
  title,
  parts,
  current,
  onChoose,
}: {
  title?: string;
  parts: readonly { id: Id; name: string; hidden?: boolean; end?: ReactNode }[];
  current: Id;
  onChoose: (id: Id) => void;
}) {
  return (
    <div className={panel.group}>
      {title && <h2>{title}</h2>}
      <ul className={styles.list}>
        {parts.map(({ id, name, hidden, end }) => (
          <li key={id} data-current={id === current || undefined}>
            <button
              type="button"
              data-hidden={hidden || undefined}
              aria-current={id === current || undefined}
              onClick={() => onChoose(id)}
            >
              {name}
            </button>
            {end}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A page drawn at a device's width and shrunk to the room there is. */
export function ScaledPage({
  width,
  src,
  title,
  ...frame
}: { width: number; src: string; title: string } & ComponentProps<"iframe">) {
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 600, height: 560 });
  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([entry]) => {
      // Behind another pane of a phone there is no room to measure: the last one stays.
      if (entry?.contentRect.width)
        setRoom({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  const scale = Math.min(1, room.width / width);
  return (
    <div className={styles.stage} ref={stage}>
      <div className={styles.paper} style={{ width: width * scale }}>
        {/* Another address is another frame, so the browser's way back does not walk through them. */}
        <iframe
          key={src}
          {...frame}
          src={src}
          title={title}
          style={{ width, height: room.height / scale, transform: `scale(${scale})` }}
        />
      </div>
    </div>
  );
}
