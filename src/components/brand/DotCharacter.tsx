import type { CSSProperties } from "react";
import styles from "./dot-character.module.css";

/*
 * Dot, the advisor (approved by the owner on 2026-12-03; it replaces the earlier robot
 * everywhere). It is the mint full stop of the "ahibizz." wordmark with two graphite eyes: the
 * same colours as the logo's Dot (LogoDot.tsx, --logo-dot-eye), drawn after the approved sheet
 * (eyes 5.2 by 7.6, 13 apart, on a body of radius 40). A soft body: it squashes before a hop,
 * stretches in the air and squashes again on landing. Pure SVG and CSS (dot-character.module.css),
 * so it renders on the server and needs no script. Always decorative (aria-hidden): the text
 * beside it carries the meaning.
 */

/**
 * The moods. Bosnian names as the owner uses them:
 * - idle (miruje): breathes and blinks;
 * - greet (pozdrav): two hops with happy eyes;
 * - think (razmišlja): looks up, sways slowly, three small dots circle it (no typing dots);
 * - answer (odgovara): bounces lightly along with its words, its mouth moving;
 * - happy (raduje se): small glad bounces with happy eyes;
 * - success (uspjeh): one big jump, happy eyes and a ring where it lands;
 * - confused (ne razumije): head tilted, one eye smaller, a wavy mouth and a question mark;
 * - sad (tužan, greška): sinks a little, eyes and mouth down;
 * - listen (sluša): leans in and its eyes follow the text being typed;
 * - sleep (čeka, spava): flattened, eyes shut, a slow z.
 */
export const dotMoods = [
  "idle",
  "greet",
  "think",
  "answer",
  "happy",
  "success",
  "confused",
  "sad",
  "listen",
  "sleep",
] as const;
export type DotMood = (typeof dotMoods)[number];

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** One eye: open, the happy arc and the shut line; the mood shows one of them. */
function Eye({ x, side }: { x: number; side: "l" | "r" }) {
  return (
    <g transform={`translate(${x} -6)`}>
      <g className={cx(styles.eye, side === "l" ? styles.eyeL : styles.eyeR)}>
        <ellipse className={styles.open} rx="5.2" ry="7.6" />
        <path className={styles.happyEye} d="M-6 2.5Q0-6 6 2.5" />
        <path className={styles.shut} d="M-6 0Q0 3.5 6 0" />
      </g>
    </g>
  );
}

/** The scarf of "Za sestre": a soft coral hood that frames the face and falls on the shoulders. */
function Scarf() {
  return (
    <g className={styles.scarfWrap}>
      <path
        className={styles.scarf}
        fillRule="evenodd"
        d="M0-50C28-50 48-30 48-3C48 15 44 28 52 42Q0 56-52 42C-44 28-48 15-48-3C-48-30-28-50 0-50ZM0-35C-17.7-35-31-20.5-31-2C-31 16.5-17.7 31 0 31C17.7 31 31 16.5 31-2C31-20.5 17.7-35 0-35Z"
      />
      <ellipse className={styles.scarfEdge} cx="0" cy="-2" rx="32.4" ry="34.4" />
      <path className={styles.scarfFold} d="M-44 36Q-40 41-35 43M44 36Q40 41 35 43" />
      <path className={styles.scarfEdge} d="M-16-44Q-33-38-41-22" />
    </g>
  );
}

export function DotCharacter({
  mood = "idle",
  size,
  className,
  variant = "dot",
  still = false,
  look,
}: {
  mood?: DotMood;
  /** Width and height in CSS pixels; otherwise the parent sizes it (width, aspect 1). */
  size?: number;
  className?: string;
  /** "sister": the same Dot in a soft coral scarf, for "Za sestre". */
  variant?: "dot" | "sister";
  /** Stands still (no breath, hop or blink), as in a calm panel. */
  still?: boolean;
  /** Where the eyes look while listening, in the drawing's units (about -8 to 8). */
  look?: { x: number; y: number };
}) {
  const sister = variant === "sister";
  const style = {
    ...(size ? { width: size, height: size } : null),
    ...(look ? { "--dot-look-x": `${look.x}px`, "--dot-look-y": `${look.y}px` } : null),
  } as CSSProperties;
  return (
    <svg
      className={cx(styles.dot, sister && styles.sister, still && styles.still, className)}
      viewBox={sister ? "-54 -56 108 108" : "-44 -44 88 88"}
      data-mood={mood}
      data-dot=""
      data-look={look ? "" : undefined}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      <ellipse className={styles.shadow} cx="0" cy={sister ? 48 : 43} rx="26" ry="3.2" />
      <ellipse className={styles.ring} cx="0" cy="40" rx="34" ry="7" />
      <g className={styles.body}>
        <circle className={styles.skin} r="40" />
        {sister && <Scarf />}
        <g className={styles.face}>
          <g className={styles.look}>
            <Eye x={-13} side="l" />
            <Eye x={13} side="r" />
            <g className={styles.mouth}>
              <ellipse className={styles.talk} cx="0" cy="13" rx="4.6" ry="3.2" />
              <path className={styles.frown} d="M-5.5 16Q0 11.5 5.5 16" />
              <path className={styles.wavy} d="M-7 14q2.3-3 4.6 0t4.7 0 4.7 0" />
            </g>
          </g>
        </g>
      </g>
      <g className={styles.sats}>
        <circle cx="54" cy="0" r="4.2" />
        <circle cx="47.7" cy="-25.4" r="3.3" opacity=".7" />
        <circle cx="30.2" cy="-44.8" r="2.5" opacity=".45" />
      </g>
      <text className={styles.question} x="30" y="-36">
        ?
      </text>
      <g className={styles.zs}>
        <text x="28" y="-30">
          z
        </text>
        <text className={styles.zSmall} x="40" y="-44">
          z
        </text>
      </g>
    </svg>
  );
}

/**
 * Dot on a loop of moods, for a picture that plays a conversation: it greets once when it is
 * seen, then follows the loop's moods (idle, answer, listen, think, happy) on `--dot-loop` (the
 * conversation's own length; a parent sets it). Each mood is drawn once and CSS shows one at a
 * time, so no script is needed. At rest and under reduced motion it is the idle Dot.
 */
export function DotLoop({ className, size }: { className?: string; size?: number }) {
  const box = size ? ({ width: size, height: size } as CSSProperties) : undefined;
  return (
    <span className={cx(styles.loop, className)} style={box} aria-hidden="true">
      <DotCharacter mood="greet" className={cx(styles.layer, styles.greetLayer)} />
      <span className={styles.after}>
        <DotCharacter mood="idle" className={cx(styles.layer, styles.idleLayer)} />
        <DotCharacter mood="answer" className={cx(styles.layer, styles.answerLayer)} />
        <DotCharacter mood="listen" className={cx(styles.layer, styles.listenLayer)} />
        <DotCharacter mood="think" className={cx(styles.layer, styles.thinkLayer)} />
        <DotCharacter mood="happy" className={cx(styles.layer, styles.happyLayer)} />
      </span>
    </span>
  );
}
