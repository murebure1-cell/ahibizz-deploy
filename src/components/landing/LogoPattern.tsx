import { type CSSProperties, useId } from "react";
import { logoSymbol } from "../brand/logo-paths";
import styles from "./logo-pattern.module.css";

/** The logo's own symbol, moved to the origin of the place it is drawn in. */
function LogoSymbol({ className, transform }: { className?: string; transform: string }) {
  return (
    <g className={className} transform={`${transform} translate(-210 -240)`}>
      {logoSymbol.map((path) => (
        <path key={path.transform} transform={path.transform} d={path.d} />
      ))}
    </g>
  );
}

/**
 * The quiet pattern behind the landing pages' heading and the "Za sestre" card: the logo's
 * symbol repeated on a tilted grid, one in the text colour and one in the accent, drifting
 * slowly (75 s) by exactly one tile so the loop has no seam; it stands still under reduced
 * motion. Purely decorative. The parent must be `position: relative; overflow: hidden;
 * isolation: isolate`. `soft` is the quieter one behind the top of a section.
 */
export function LogoPattern({
  tile = 84,
  className,
  soft = false,
}: {
  tile?: number;
  className?: string;
  soft?: boolean;
}) {
  const id = useId();
  const scale = tile / 394;
  const near = tile / 14;
  const far = near + tile / 2;
  // One tile along the grid's own direction (tilted by 18 degrees).
  const drift = {
    "--landing-drift-x": `${(tile * 0.95106).toFixed(2)}px`,
    "--landing-drift-y": `${(-tile * 0.30902).toFixed(2)}px`,
  } as CSSProperties;
  return (
    <span
      className={`${styles.pattern}${soft ? ` ${styles.patternSoft}` : ""}${className ? ` ${className}` : ""}`}
      style={drift}
      aria-hidden="true"
    >
      <svg width="100%" height="100%" aria-hidden="true" focusable="false">
        <defs>
          <pattern
            id={id}
            width={tile}
            height={tile}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-18)"
          >
            <LogoSymbol
              className={styles.patternInk}
              transform={`translate(${near} ${near + 1}) scale(${scale})`}
            />
            <LogoSymbol
              className={styles.patternAccent}
              transform={`translate(${far} ${far + 1}) scale(${scale})`}
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    </span>
  );
}

/** One large symbol in the accent colour, for the closing call. Decorative. */
export function LogoWatermark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 420 300"
      width="420"
      height="300"
      aria-hidden="true"
      focusable="false"
    >
      <LogoSymbol className={styles.watermark} transform="translate(60 0) scale(2.2)" />
    </svg>
  );
}
