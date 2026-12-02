import robot from "./ahi-robot.module.css";
import styles from "./landing-sisters.module.css";

/**
 * Ahi for sisters (WebPocetna "Za sestre", approved 2026-12-02): the same graphite head, dark
 * visor and mint eyes as Ahi bot, with a soft coral-rose scarf that frames the visor in an oval,
 * folds once under the chin and falls over the shoulders. No antenna. It stands still and is
 * decorative only; the colours are Ahi's own and the scarf's tokens (--ui-scarf*).
 */
export function SisterRobot({ className }: { className?: string }) {
  return (
    <svg
      className={`${robot.robot} ${styles.robot}${className ? ` ${className}` : ""}`}
      viewBox="0 0 120 150"
      aria-hidden="true"
    >
      <ellipse className={robot.shadow} cx="60" cy="145" rx="34" ry="4" />
      <rect className={robot.shell} x="38" y="112" width="44" height="30" rx="14" />
      <rect className={robot.shell} x="22" y="34" width="76" height="64" rx="26" />
      <rect className={robot.visor} x="34" y="45" width="52" height="42" rx="18" />
      <rect className={robot.eye} x="43" y="56" width="11" height="15" rx="5.5" />
      <rect className={robot.eye} x="66" y="56" width="11" height="15" rx="5.5" />
      <path className={robot.eyeLine} d="M52 76 Q60 82 68 76" strokeWidth="3.2" />
      <path
        className={styles.scarf}
        fillRule="evenodd"
        d="M60 10C31 10 13 32 13 60C13 78 16 89 22 98C15 106 10 116 11 127C27 135 43 138 60 138C77 138 93 135 109 127C110 116 105 106 98 98C104 89 107 78 107 60C107 32 89 10 60 10ZM60 36C40.7 36 25 49.4 25 66C25 82.6 40.7 96 60 96C79.3 96 95 82.6 95 66C95 49.4 79.3 36 60 36Z"
      />
      <ellipse className={styles.scarfEdge} cx="60" cy="66" rx="36.2" ry="31.2" strokeWidth="2.6" />
      <path
        className={styles.scarfFold}
        d="M27 92C38 106 50 110 62 110C76 110 88 104 97 93"
        strokeWidth="2.4"
      />
      <path
        className={styles.scarfFold}
        d="M38 114C48 120 58 122 70 120C80 118 88 114 95 108"
        strokeOpacity="0.7"
        strokeWidth="2"
      />
      <path
        className={styles.scarfFold}
        d="M20 104C17 112 16 119 17 126"
        strokeOpacity="0.6"
        strokeWidth="2"
      />
      <path
        className={styles.scarfFold}
        d="M100 104C103 112 104 119 103 126"
        strokeOpacity="0.6"
        strokeWidth="2"
      />
      <path className={styles.scarfEdge} d="M42 17Q26 23 19 40" strokeWidth="3" />
    </svg>
  );
}
