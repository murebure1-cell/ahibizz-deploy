import styles from "./ahi-robot.module.css";

/*
 * Ahi bot's mascot, variant 1 (WebPocetna and WebPocetnaMobilna, classes am-*, chosen by the
 * owner on 2026-12-01): a small graphite robot with a dark visor, mint eyes and an antenna that
 * ends in the round brand dot. Decorative only. Every mood is drawn on the page and CSS shows one
 * at a time on the conversation's loop (ahi-robot.module.css), so no script is needed.
 */

type Face = "greet" | "idle" | "think" | "happy";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** The face on the visor for each mood. */
function FaceParts({ face }: { face: Face }) {
  if (face === "think")
    return (
      <>
        <g className={styles.look}>
          <rect className={styles.eye} x="45" y="50" width="11" height="14" rx="5.5" />
          <rect className={styles.eye} x="72" y="50" width="11" height="14" rx="5.5" />
        </g>
        <circle className={cx(styles.eye, styles.dot)} cx="50" cy="78" r="3" />
        <circle className={cx(styles.eye, styles.dot, styles.dot2)} cx="60" cy="78" r="3" />
        <circle className={cx(styles.eye, styles.dot, styles.dot3)} cx="70" cy="78" r="3" />
      </>
    );
  if (face === "happy")
    return (
      <>
        <path className={styles.eyeLine} d="M39 66 Q45 54 51 66" strokeWidth="4.5" />
        <path className={styles.eyeLine} d="M69 66 Q75 54 81 66" strokeWidth="4.5" />
        <path className={styles.mouthFull} d="M50 74 Q60 86 70 74 Z" strokeWidth="2" />
      </>
    );
  return (
    <>
      <g className={styles.blink}>
        <rect className={styles.eye} x="39" y="54" width="12" height="17" rx="6" />
        <rect className={styles.eye} x="69" y="54" width="12" height="17" rx="6" />
      </g>
      {face === "greet" ? (
        <path className={styles.eyeLine} d="M52 77 Q60 83 68 77" strokeWidth="3.4" />
      ) : (
        <path className={styles.eyeLine} d="M53 78 Q60 82.5 67 78" strokeWidth="3.2" />
      )}
    </>
  );
}

/** The head, tilted about 6 degrees; the same coordinates in the whole robot and the head alone. */
function Head({ face }: { face: Face }) {
  return (
    <g className={face === "think" ? styles.tilt : undefined}>
      <g transform="rotate(-6 60 63)">
        <path className={styles.hiLine} d="M44 30 L37 16" strokeWidth="4" />
        <rect className={styles.shellLo} x="6" y="51" width="11" height="24" rx="5.5" />
        <rect className={styles.shellLo} x="103" y="51" width="11" height="24" rx="5.5" />
        <rect className={styles.shell} x="14" y="28" width="92" height="70" rx="26" />
        <path className={styles.hiLine} d="M34 33.5 Q22 35 20.5 47" strokeWidth="3" />
        <circle className={cx(styles.accent, styles.cheek)} cx="11.5" cy="63" r="2" />
        <circle className={cx(styles.accent, styles.cheek)} cx="108.5" cy="63" r="2" />
        <rect className={styles.visor} x="24" y="40" width="72" height="48" rx="18" />
        <FaceParts face={face} />
        <circle
          className={cx(styles.accent, face === "greet" && styles.antenna)}
          cx="36"
          cy="12"
          r="6.5"
        />
      </g>
    </g>
  );
}

/** The whole robot (120 by 150): shadow, arms, body and head. */
function Body({ face, className }: { face: Face; className?: string }) {
  const happy = face === "happy";
  return (
    <svg className={cx(styles.layer, className)} viewBox="0 0 120 150" aria-hidden="true">
      <ellipse
        className={cx(styles.shadow, happy && styles.hopShadow)}
        cx="60"
        cy="143"
        rx="26"
        ry="4"
      />
      <g className={happy ? styles.hop : undefined}>
        {happy ? (
          <>
            <rect
              className={styles.shellLo}
              x="21"
              y="86"
              width="10"
              height="24"
              rx="5"
              transform="rotate(-28 26 108)"
            />
            <rect
              className={styles.shellLo}
              x="89"
              y="86"
              width="10"
              height="24"
              rx="5"
              transform="rotate(28 94 108)"
            />
          </>
        ) : (
          <>
            <rect
              className={styles.shellLo}
              x="21"
              y="104"
              width="10"
              height="24"
              rx="5"
              transform="rotate(14 26 106)"
            />
            {face === "greet" ? (
              <g className={styles.wave}>
                <rect
                  className={styles.shellLo}
                  x="88"
                  y="80"
                  width="10"
                  height="26"
                  rx="5"
                  transform="rotate(24 93 106)"
                />
              </g>
            ) : (
              <rect
                className={styles.shellLo}
                x="89"
                y="104"
                width="10"
                height="24"
                rx="5"
                transform="rotate(-14 94 106)"
              />
            )}
          </>
        )}
        <rect className={styles.shell} x="34" y="94" width="52" height="40" rx="16" />
        <rect className={styles.visor} x="50" y="112" width="20" height="10" rx="5" />
        <circle className={styles.accent} cx="60" cy="117" r="2.6" />
        <Head face={face} />
      </g>
    </svg>
  );
}

/** The head alone (120 by 104). */
function HeadOnly({ face, className }: { face: Face; className?: string }) {
  return (
    <svg className={cx(styles.layer, className)} viewBox="0 0 120 104" aria-hidden="true">
      <g className={face === "happy" ? styles.hop : undefined}>
        <Head face={face} />
      </g>
    </svg>
  );
}

/**
 * The standing robot beside the conversation: it waves and blinks once, then thinks while the
 * next answer comes, is glad of the estimate and rests, on the conversation's loop.
 */
export function AhiRobot({ className }: { className?: string }) {
  return (
    <span className={cx(styles.robot, className)} aria-hidden="true">
      <Body face="greet" className={styles.greet} />
      <span className={styles.after}>
        <Body face="idle" className={styles.idle} />
        <Body face="think" className={styles.think} />
        <Body face="happy" className={styles.happy} />
      </span>
    </span>
  );
}

/**
 * Ahi's head: `live` in the conversation's heading follows the same moods as the standing robot;
 * otherwise it rests and blinks (beside the bot's bubbles).
 */
export function AhiHead({ size, live = false }: { size: number; live?: boolean }) {
  const box = { width: size, height: (size * 104) / 120 };
  if (!live)
    return (
      <span className={styles.head} style={box} aria-hidden="true">
        <HeadOnly face="idle" />
      </span>
    );
  return (
    <span className={styles.head} style={box} aria-hidden="true">
      <HeadOnly face="idle" className={styles.idle} />
      <HeadOnly face="think" className={styles.think} />
      <HeadOnly face="happy" className={styles.happy} />
    </span>
  );
}
