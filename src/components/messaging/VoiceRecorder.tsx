"use client";

import { useEffect, useRef, useState } from "react";
import { voiceMaxMs } from "../../lib/messaging";
import { messagingError } from "../../lib/messaging-client";
import { voiceMinMs, voiceQuery, voiceTime } from "../../lib/voice";
import { useI18n } from "../i18n/LocaleProvider";
import { phTrash } from "../ph-icons";
import { Ph } from "../ui/Panel";
import { SendGlyph } from "./SendGlyph";
import { hushVoice } from "./VoiceMessage";
import styles from "./voice.module.css";

// AAC first: every phone plays it. WebM is what a browser without it (Firefox) records.
const formats = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/webm"];
const measureEveryMs = 80;
const shownBars = 32;

/**
 * In place of the field while a voice message is recorded: throw it away, how long it is, send.
 * It starts by itself; the browser asks for the microphone the first time.
 */
export function VoiceRecorder({
  className,
  sendClassName,
  onSend,
  onClose,
}: {
  className?: string;
  sendClassName?: string;
  /** Sends the sound with its query (key, length, bars); a refusal keeps the recording here. */
  onSend: (sound: Blob, query: string) => Promise<void>;
  onClose: (problem?: string) => void;
}) {
  const { t } = useI18n();
  const [length, setLength] = useState(0);
  const [live, setLive] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const measures = useRef<number[]>([]);
  const key = useRef("");
  const recorder = useRef<MediaRecorder | null>(null);
  const sound = useRef<Promise<Blob> | null>(null);
  const spoken = useRef(0);
  const close = useRef(onClose);
  close.current = onClose;
  const send = useRef<HTMLButtonElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: one recording, from mount to unmount.
  useEffect(() => {
    let gone = false,
      timer: ReturnType<typeof setInterval> | undefined,
      stream: MediaStream | undefined,
      context: AudioContext | undefined;
    const quiet = () => {
      clearInterval(timer);
      for (const track of stream?.getTracks() ?? []) track.stop();
      void context?.close().catch(() => {});
      context = undefined;
    };
    void (async () => {
      try {
        hushVoice();
        key.current = crypto.randomUUID();
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        });
        if (gone) return quiet();
        const mimeType = formats.find((format) => MediaRecorder.isTypeSupported(format));
        const machine = new MediaRecorder(stream, {
          ...(mimeType ? { mimeType } : {}),
          audioBitsPerSecond: 48_000,
        });
        context = new AudioContext();
        const ear = context.createAnalyser();
        ear.fftSize = 1024;
        context.createMediaStreamSource(stream).connect(ear);
        const wave = new Float32Array(ear.fftSize);
        const chunks: Blob[] = [];
        let started = 0;
        machine.ondataavailable = (event) => chunks.push(event.data);
        sound.current = new Promise((done) => {
          machine.onstop = () => {
            spoken.current = performance.now() - started;
            quiet();
            if (!gone) setLive(false);
            done(new Blob(chunks, { type: (machine.mimeType || "audio/mp4").split(";")[0] }));
          };
        });
        machine.start();
        started = performance.now();
        recorder.current = machine;
        setLive(true);
        send.current?.focus({ preventScroll: true });
        timer = setInterval(() => {
          ear.getFloatTimeDomainData(wave);
          measures.current.push(Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length));
          const now = performance.now() - started;
          setLength(Math.min(now, voiceMaxMs));
          // At the limit it stops and waits to be sent.
          if (now >= voiceMaxMs && machine.state !== "inactive") machine.stop();
        }, measureEveryMs);
      } catch (reason) {
        quiet();
        if (gone) return;
        close.current(
          reason instanceof DOMException && reason.name === "NotAllowedError"
            ? t("Mikrofon nije dopušten. Dopusti ga u postavkama preglednika pa pokušaj ponovo.")
            : t("Mikrofon trenutno nije dostupan. Provjeri ga pa pokušaj ponovo."),
        );
      }
    })();
    return () => {
      gone = true;
      if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
      quiet();
    };
  }, []);

  const finish = async () => {
    if (!sound.current || sending) return;
    setSending(true);
    setProblem("");
    if (recorder.current?.state !== "inactive") recorder.current?.stop();
    try {
      const recorded = await sound.current;
      if (spoken.current < voiceMinMs || !recorded.size)
        return onClose(t("Snimak je prekratak. Snimi ponovo."));
      await onSend(recorded, voiceQuery(key.current, spoken.current, measures.current));
    } catch (failure) {
      setProblem(t(messagingError(failure)));
      setSending(false);
    }
  };
  const shown = measures.current.slice(-shownBars);
  const loudest = Math.max(0.05, ...shown);
  return (
    <div className={styles.recorder}>
      {problem && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}
      <div className={className} data-design="message-composer">
        <button
          type="button"
          className={styles.discard}
          aria-label={t("Odbaci snimak")}
          title={t("Odbaci snimak")}
          disabled={sending}
          onClick={() => onClose()}
        >
          <Ph icon={phTrash} />
        </button>
        <div className={styles.recording}>
          <span className={styles.dot} data-live={live || undefined} aria-hidden="true" />
          <span className={styles.srOnly} role="status">
            {sending ? t("Šaljem…") : live ? t("Snimam glasovnu poruku") : ""}
          </span>
          <span className={styles.time}>{voiceTime(length)}</span>
          <span className={styles.liveBars} aria-hidden="true">
            {shown.map((loud, bar) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a window that slides over the measures.
              <i key={bar} style={{ height: `${Math.round(12 + (loud / loudest) * 88)}%` }} />
            ))}
          </span>
        </div>
        <button
          ref={send}
          type="button"
          className={sendClassName}
          aria-label={t("Pošalji glasovnu poruku")}
          disabled={sending || length === 0}
          onClick={() => void finish()}
        >
          <SendGlyph />
        </button>
      </div>
    </div>
  );
}
