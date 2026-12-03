"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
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

const fullscreenIcon = (on: boolean) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d={on ? "M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" : "M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"}
    />
  </svg>
);

/**
 * The owner's 3D model of the headquarters inside the page, over its still picture: the drive of
 * his video starts by itself, four views, day, dusk and night. Loaded only through next/dynamic
 * from HeadquartersModel, once the picture is near the screen. It stops drawing while it is off
 * the screen or the tab is hidden, and unmounting disposes the renderer, the model and every
 * listener.
 */
export default function HeadquartersViewer({
  labels,
  frame,
}: {
  labels: HeadquartersModelContent;
  /** The rounded frame the viewer stands in; it is what goes over the whole screen. */
  frame: RefObject<HTMLElement | null>;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const scene = useRef<HeadquartersScene | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "failed" | "unsupported">("loading");
  const [share, setShare] = useState(0);
  const [mode, setMode] = useState<CameraMode>(null);
  const [time, setTime] = useState<TimeOfDay>("sumrak");
  const [reduced, setReduced] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt builds the scene again.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = storedTime();
    setReduced(still);
    setTime(start);
    setStatus("loading");
    setShare(0);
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
        onProgress: (loaded, total) => live && setShare(Math.min(100, (loaded / total) * 100)),
        onModeChange: (next) => live && setMode(next),
      });
    } catch {
      // No WebGL (switched off, blocked GPU, too many contexts): the picture stays, with a note.
      for (const leftover of Array.from(element.querySelectorAll("canvas"))) leftover.remove();
      setStatus("unsupported");
      return;
    }
    // The canvas joins the tab order only once it is shown; until then it is invisible.
    made.canvas.tabIndex = -1;
    made.canvas.setAttribute("aria-label", labels.canvasLabel);
    made.setFullscreen(
      document.fullscreenElement != null && document.fullscreenElement === frame.current,
    );
    scene.current = made;
    made.ready.then(
      () => {
        if (!live) return;
        made.canvas.tabIndex = 0;
        setStatus("ready");
      },
      (error: unknown) => {
        if (!live || (error instanceof DOMException && error.name === "AbortError")) return;
        setStatus("failed");
      },
    );

    // Nothing is drawn while the picture is off the screen or the tab is hidden.
    let onScreen = true;
    const pause = () => made.setPaused(!onScreen || document.hidden);
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            for (const entry of entries) onScreen = entry.isIntersecting;
            pause();
          });
    observer?.observe(element);
    document.addEventListener("visibilitychange", pause);

    return () => {
      live = false;
      observer?.disconnect();
      document.removeEventListener("visibilitychange", pause);
      scene.current = null;
      made.dispose();
    };
  }, [attempt]);

  useEffect(() => {
    const element = frame.current;
    setCanFullscreen(document.fullscreenEnabled === true && !!element?.requestFullscreen);
    const onChange = () => {
      const on = document.fullscreenElement != null && document.fullscreenElement === element;
      setFullscreen(on);
      scene.current?.setFullscreen(on);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [frame]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      frame.current?.requestFullscreen().catch(() => {});
    }
  };

  const chooseTime = (key: TimeOfDay) => {
    setTime(key);
    scene.current?.setTime(key);
    try {
      window.localStorage.setItem(TIME_KEY, key);
    } catch {
      // A remembered choice is only a convenience.
    }
  };

  const ready = status === "ready";
  return (
    <>
      <div ref={stage} className={styles.stage} data-ready={ready || undefined} />

      {ready && (
        <div className={styles.controls}>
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
          <fieldset className={styles.segment} aria-label={labels.timeLabel}>
            {timesOfDay.map((key) => (
              <button
                key={key}
                type="button"
                aria-label={labels.times[key]}
                title={labels.times[key]}
                aria-pressed={time === key}
                onClick={() => chooseTime(key)}
              >
                {timeIcons[key]}
              </button>
            ))}
          </fieldset>
        </div>
      )}

      {ready && canFullscreen && (
        <button
          type="button"
          className={styles.fullscreen}
          aria-label={fullscreen ? labels.exitFullscreen : labels.fullscreen}
          title={fullscreen ? labels.exitFullscreen : labels.fullscreen}
          onClick={toggleFullscreen}
        >
          {fullscreenIcon(fullscreen)}
        </button>
      )}

      {status === "loading" && (
        <div
          className={styles.progress}
          role="progressbar"
          aria-label={labels.loading}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share)}
        >
          <i style={{ inlineSize: `${share}%` }} />
        </div>
      )}

      {(status === "failed" || status === "unsupported") && (
        <div className={styles.notice}>
          <p role="status">{status === "failed" ? labels.failed : labels.unsupported}</p>
          {status === "failed" && (
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              {labels.retry}
            </button>
          )}
        </div>
      )}
    </>
  );
}
