import styles from "./ahi-logo.module.css";
import { LogoDot } from "./LogoDot";
import dot from "./logo-dot.module.css";
import { logoLetters, logoSymbol, logoSymbolBody, logoViewBox } from "./logo-paths";

/**
 * The full logo in the colours of the place it stands in: the symbol and "bizz" take the text
 * colour, "ahi" and the full stop the accent. `tone="one"` draws everything in the text colour,
 * for small sizes and for a logo on the accent or over a photograph. A parent may set
 * `--logo-accent` when the surface is not the theme's own, as in the dark footer.
 */
export function AhiLogo({
  className,
  title = "AhiBizz",
  tone = "two",
  decorative = false,
  loading = false,
  live = false,
}: {
  className?: string;
  title?: string;
  tone?: "two" | "one";
  /** Hidden from assistive technology, for repeats and for links that carry their own name. */
  decorative?: boolean;
  /** A wait is under way: the loading light runs along the symbol's edge (LogoAnimStanja). */
  loading?: boolean;
  /**
   * The header's logo: its full stop is Dot, who wakes on the first entry and while a page loads
   * (LogoDot, lib/logo-dot.ts) and is the plain full stop at rest.
   */
  live?: boolean;
}) {
  const accent = tone === "two" ? "var(--logo-accent, var(--ui-accent))" : "currentColor";
  return (
    <svg
      className={live ? [className, dot.live].filter(Boolean).join(" ") : className}
      viewBox={logoViewBox}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : title}
      aria-hidden={decorative || undefined}
    >
      {logoSymbol.map((path) => (
        <path key={path.transform} transform={path.transform} d={path.d} fill="currentColor" />
      ))}
      {loading &&
        [22, 10].map((width) => (
          <path
            key={width}
            className={width > 10 ? `${styles.beam} ${styles.glow}` : styles.beam}
            pathLength={1}
            transform={logoSymbolBody.transform}
            d={logoSymbolBody.d}
            strokeWidth={width}
          />
        ))}
      {logoLetters.map((path, index) => {
        const fill = index < 3 || index === 7 ? accent : "currentColor";
        return live && index === 7 ? (
          <LogoDot key={path.transform} letter={path} fill={fill} />
        ) : (
          <path key={path.transform} transform={path.transform} d={path.d} fill={fill} />
        );
      })}
    </svg>
  );
}
