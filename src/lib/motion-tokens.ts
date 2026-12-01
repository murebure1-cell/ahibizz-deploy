/**
 * Durations that JavaScript waits on (a view kept on screen while it fades) are read from the
 * tokens in src/app/motion.css, so the timer and the CSS animation can never drift apart.
 */

/** "140ms", "1.4s" or "0.2s" in milliseconds; null for anything else. */
export function parseDurationMs(value: string | null | undefined): number | null {
  const match = /^\s*(-?\d*\.?\d+)\s*(ms|s)\s*$/i.exec(value ?? "");
  if (!match) return null;
  const amount = Number(match[1]) * (match[2]?.toLowerCase() === "s" ? 1000 : 1);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

/**
 * The value of a duration token such as `--motion-fast`, in milliseconds. On the server, before
 * the stylesheet loads or when the token is not a plain duration, it gives `fallback`.
 */
export function tokenMs(name: string, fallback: number): number {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function")
    return fallback;
  try {
    const value = window.getComputedStyle(document.documentElement).getPropertyValue(name);
    return parseDurationMs(value) ?? fallback;
  } catch {
    return fallback;
  }
}
