"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatVoice } from "../../lib/messaging";
import { voiceShape, voiceTime } from "../../lib/voice";
import { useI18n } from "../i18n/LocaleProvider";
import { phPauseFill, phPlayFill } from "../ph-icons";
import { Ph } from "../ui/Panel";
import styles from "./voice.module.css";

// One voice at a time: a new one, or a recording, stops the one that plays.
let playing: HTMLAudioElement | null = null;
export function hushVoice() {
  playing?.pause();
}

/** A voice message in its bubble: play, its bars filling as it goes, and its time. */
export function VoiceMessage({
  src,
  voice,
  mine,
}: {
  src: string;
  voice: ChatVoice;
  mine: boolean;
}) {
  const { t } = useI18n();
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!on) return;
    let frame = requestAnimationFrame(function step() {
      setAt((audio.current?.currentTime ?? 0) * 1000);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [on]);
  const shape = voiceShape(voice.levels);
  const done = at / voice.durationMs;
  const toggle = () => {
    const sound = audio.current;
    if (!sound) return;
    if (on) return sound.pause();
    if (playing !== sound) hushVoice();
    playing = sound;
    setFailed(false);
    // A sound that failed to load does not try again by itself.
    if (sound.error) sound.load();
    sound.play().catch((reason: unknown) => {
      // Stopped by another voice before it began: nothing went wrong.
      if (!(reason instanceof DOMException && reason.name === "AbortError")) setFailed(true);
    });
  };
  return (
    <>
      {/* biome-ignore lint/a11y/useMediaCaption: a voice message between two people has no captions. */}
      <audio
        ref={audio}
        src={src}
        preload="none"
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onEnded={() => {
          setOn(false);
          setAt(0);
        }}
      />
      <fieldset className={`${styles.voice} ${mine ? styles.mine : ""}`} data-bubble>
        <legend>{t("Glasovna poruka")}</legend>
        <button
          type="button"
          className={styles.play}
          aria-label={on ? t("Pauziraj") : t("Pusti glasovnu poruku")}
          onClick={toggle}
        >
          <Ph icon={on ? phPauseFill : phPlayFill} size={18} />
        </button>
        <span className={styles.bars} aria-hidden="true">
          {shape.map((height, bar) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: the bars of one recording never move.
              key={bar}
              data-done={at === 0 || bar / shape.length < done || undefined}
              style={{ height: `${Math.round(12 + height * 88)}%` }}
            />
          ))}
        </span>
        <span className={styles.time}>{voiceTime(at > 0 ? at : voice.durationMs)}</span>
      </fieldset>
      {failed && (
        <span className={styles.failed} role="alert">
          {t("Glasovna poruka se ne može pustiti. Pokušaj ponovo.")}
        </span>
      )}
    </>
  );
}
