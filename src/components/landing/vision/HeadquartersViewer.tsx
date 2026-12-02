"use client";

import { useEffect, useRef, useState } from "react";
import { type HeadquartersModelContent, headquartersAssets } from "../../../lib/landing";
import { Icon } from "../../Icon";
import {
  type CameraMode,
  createHeadquartersScene,
  type HeadquartersScene,
  type TimeOfDay,
  timesOfDay,
  type ViewName,
  viewNames,
} from "./headquarters-scene";
import styles from "./vision.module.css";

const TIME_KEY = "ahibizz-doba";

function storedTime(): TimeOfDay {
  try {
    const value = window.localStorage.getItem(TIME_KEY);
    if (value && (timesOfDay as readonly string[]).includes(value)) return value as TimeOfDay;
  } catch {
    // Storage can be blocked; dusk is the model's own mood.
  }
  return "sumrak";
}

const megabytes = (bytes: number) => (bytes / 1048576).toFixed(1).replace(".", ",");

const timeIcons: Record<TimeOfDay, React.ReactNode> = {
  dan: <Icon name="sun" />,
  sumrak: (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path
        strokeLinecap="round"
        d="M3.5 11a4.5 4.5 0 0 1 9 0M1 11h14M1 14h14M8 2v2.5M2.8 5.2l1.4 1.4M13.2 5.2l-1.4 1.4"
      />
    </svg>
  ),
  noc: <Icon name="moon" />,
};

/**
 * The owner's 3D model of the headquarters over the whole screen: the drive of his video, four
 * views, day, dusk and night. Loaded only through next/dynamic from HeadquartersModel. Unmounting
 * disposes the renderer, the model and every listener.
 */
export default function HeadquartersViewer({
  labels,
  onClose,
}: {
  labels: HeadquartersModelContent;
  onClose: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const scene = useRef<HeadquartersScene | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "failed" | "unsupported">("loading");
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [mode, setMode] = useState<CameraMode>(null);
  const [time, setTime] = useState<TimeOfDay>("sumrak");
  const [reduced, setReduced] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt builds the scene again.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = storedTime();
    setReduced(still);
    setTime(start);
    setStatus("loading");
    setProgress(null);
    let live = true;
    let made: HeadquartersScene;
    try {
      made = createHeadquartersScene(element, {
        modelUrl: headquartersAssets.model,
        decoderPath: headquartersAssets.decoder,
        expectedBytes: headquartersAssets.modelBytes,
        timeOfDay: start,
        reducedMotion: still,
        start: still ? "ugao" : "tour",
        onProgress: (loaded, total) => live && setProgress({ loaded, total }),
        onModeChange: (next) => live && setMode(next),
      });
    } catch {
      // No WebGL (switched off, blocked GPU, too many contexts): say so instead of breaking the page.
      for (const leftover of Array.from(element.querySelectorAll("canvas"))) leftover.remove();
      setStatus("unsupported");
      return;
    }
    made.canvas.tabIndex = 0;
    made.canvas.setAttribute("aria-label", labels.canvasLabel);
    scene.current = made;
    made.ready.then(
      () => live && setStatus("ready"),
      (error: unknown) => {
        if (!live || (error instanceof DOMException && error.name === "AbortError")) return;
        setStatus("failed");
      },
    );
    return () => {
      live = false;
      scene.current = null;
      made.dispose();
    };
  }, [attempt]);

  const chooseTime = (key: TimeOfDay) => {
    setTime(key);
    scene.current?.setTime(key);
    try {
      window.localStorage.setItem(TIME_KEY, key);
    } catch {
      // A remembered choice is only a convenience.
    }
  };

  const assembling = progress !== null && progress.loaded >= progress.total;
  const share = progress ? Math.min(100, (progress.loaded / progress.total) * 100) : 0;
  const loadingText = !progress
    ? labels.loading
    : assembling
      ? labels.assembling
      : labels.progress
          .replace("{loaded}", megabytes(progress.loaded))
          .replace("{total}", megabytes(progress.total));

  return (
    <div className={styles.viewer}>
      <div ref={stage} className={styles.stage} />

      <div className={styles.top}>
        <p className={styles.chip}>{labels.dialogTitle}</p>
        <p className={styles.hint}>{labels.hint}</p>
        <div className={styles.topRight}>
          <fieldset className={styles.segment} aria-label={labels.timeLabel}>
            {timesOfDay.map((key) => (
              <button
                key={key}
                type="button"
                // On a phone only the icon shows, so the name is given here as well.
                aria-label={labels.times[key]}
                aria-pressed={time === key}
                onClick={() => chooseTime(key)}
              >
                {timeIcons[key]}
                <span>{labels.times[key]}</span>
              </button>
            ))}
          </fieldset>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label={labels.close}
            // The first thing a keyboard reaches, and what Escape also does.
            // biome-ignore lint/a11y/noAutofocus: the dialog's first control takes the focus.
            autoFocus
          >
            <Icon name="close" />
          </button>
        </div>
      </div>

      <fieldset className={styles.dock} aria-label={labels.viewsLabel}>
        {!reduced && (
          <button
            type="button"
            aria-pressed={mode === "tour"}
            onClick={() => scene.current?.startTour()}
          >
            <Icon name="play" />
            {labels.tour}
          </button>
        )}
        {viewNames.map((name: ViewName) => (
          <button
            key={name}
            type="button"
            aria-pressed={mode === name}
            onClick={() => scene.current?.goView(name)}
          >
            {labels.views[name]}
          </button>
        ))}
      </fieldset>

      {status !== "ready" && (
        <div className={styles.loading}>
          <div className={styles.loadingBox}>
            <p className={styles.loadingTitle}>{labels.dialogTitle}</p>
            {status === "unsupported" ? (
              <>
                <img
                  className={styles.unavailablePoster}
                  src={labels.poster.src}
                  width={labels.poster.width}
                  height={labels.poster.height}
                  alt={labels.poster.alt}
                />
                <p role="status">{labels.unsupported}</p>
                <button type="button" className="button button-primary" onClick={onClose}>
                  {labels.close}
                </button>
              </>
            ) : status === "failed" ? (
              <>
                <p role="status">{labels.failed}</p>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => setAttempt((n) => n + 1)}
                >
                  {labels.retry}
                </button>
              </>
            ) : (
              <>
                <div
                  className={styles.bar}
                  role="progressbar"
                  aria-label={labels.loading}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(share)}
                >
                  <i style={{ inlineSize: `${share}%` }} />
                </div>
                <p>{loadingText}</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
