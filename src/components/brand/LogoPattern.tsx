import { type CSSProperties, useId } from "react";
import { logoSymbol } from "./logo-paths";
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
 * The quiet pattern made of the logo's symbol (boards LogoPattern and LogoAnimStanja), drifting
 * slowly by exactly one tile in --pattern-drift-time so the loop has no seam; it stands still
 * under reduced motion. Purely decorative, and only for calm surfaces: never behind a list or
 * text that is read.
 *
 * - `tilted` (default): a grid turned by 18 degrees, one symbol in the text colour and one in the
 *   accent, as on the landing pages. `soft` is the quieter one behind the top of a section.
 * - `grid`: two symbols per tile, both in the text colour, for backgrounds and empty states.
 *
 * `fade` lets the pattern give way to the content: towards the centre, or towards the foot.
 * `tone="ink"` draws it for the dark ink panels. The parent must be `position: relative;
 * overflow: hidden; isolation: isolate` (`logoPatternSurface` gives exactly that).
 */
export function LogoPattern({
  tile,
  className,
  soft = false,
  variant = "tilted",
  fade,
  tone = "page",
}: {
  tile?: number;
  className?: string;
  soft?: boolean;
  variant?: "tilted" | "grid";
  fade?: "centre" | "bottom";
  tone?: "page" | "ink";
}) {
  const id = useId();
  const grid = variant === "grid";
  const size = tile ?? (grid ? 64 : 84);
  // The supplied symbol is 394 units wide at 84 px a tile on the boards (scale 0.2133 and 0.16).
  const scale = size / (grid ? 400 : 394);
  const near = grid ? size / 16 : size / 14;
  const far = near + size / 2;
  // One tile along the grid's own direction (tilted by 18 degrees), or straight across.
  const drift = {
    "--pattern-drift-x": `${(grid ? size : size * 0.95106).toFixed(2)}px`,
    "--pattern-drift-y": `${(grid ? 0 : -size * 0.30902).toFixed(2)}px`,
  } as CSSProperties;
  return (
    <span
      className={[
        styles.pattern,
        soft && styles.soft,
        grid && styles.grid,
        fade === "centre" && styles.fadeCentre,
        fade === "bottom" && styles.fadeBottom,
        tone === "ink" && styles.ink,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      aria-hidden="true"
    >
      <span className={styles.drift} style={drift}>
        <svg width="100%" height="100%" aria-hidden="true" focusable="false">
          <defs>
            <pattern
              id={id}
              width={size}
              height={size}
              patternUnits="userSpaceOnUse"
              patternTransform={grid ? undefined : "rotate(-18)"}
            >
              <LogoSymbol
                className={styles.first}
                transform={`translate(${near} ${near + 1}) scale(${scale})`}
              />
              <LogoSymbol
                className={styles.second}
                transform={`translate(${far} ${far + 1}) scale(${scale})`}
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${id})`} />
        </svg>
      </span>
    </span>
  );
}

/** A parent the pattern can sit behind: its own layer, clipped to its corners. */
export const logoPatternSurface = styles.surface;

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
