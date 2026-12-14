import { useId } from "react";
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
 * The owner's pattern (board LogoPattern, approved again for the membership cards on
 * 2026-12-14): the logo symbol on a grid turned by 18 degrees, two symbols per tile. The first
 * takes --pattern-first at --pattern-first-opacity, the second --pattern-second at
 * --pattern-second-opacity, so each card gives its own material. Decorative; the parent must be
 * `position: relative; overflow: hidden; isolation: isolate`.
 */
export function LogoPattern({ tile = 84, className }: { tile?: number; className?: string }) {
  const id = useId();
  // The supplied symbol is 394 units wide at 84 px a tile on the boards (scale 0.2133).
  const scale = tile / 394;
  const near = tile / 14;
  const far = near + tile / 2;
  return (
    <svg
      className={`${styles.pattern}${className ? ` ${className}` : ""}`}
      width="100%"
      height="100%"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern
          id={id}
          width={tile}
          height={tile}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-18)"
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
  );
}
