/**
 * Small, pure motion helpers shared by the toast, success mark, list stagger and count-up.
 * Durations mirror the tokens in src/app/motion.css; keep the two in step.
 */

/** Toast: slides in, stays readable, then leaves the same way (AnimSheet s-toast). */
export const toastEnterMs = 400;
export const toastVisibleMs = 2400;
export const toastLeaveMs = 400;

/** List stagger: 50 ms per item, capped so a long list never crawls (AnimLista). */
export const staggerStepMs = 50;
export const staggerCap = 8;

/** Skeleton to content: the placeholder fades out while the rows rise (AnimLista l-sk). */
export const crossfadeMs = 200;

/** Count-up: long enough to read as a count, short enough not to hold the number back. */
export const countUpMs = 800;

/** The `--i` index a `[data-stagger]` child uses; the cap keeps long lists quick. */
export function staggerIndex(index: number, cap = staggerCap): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  return Math.min(Math.floor(index), Math.max(0, Math.floor(cap)));
}

/** Delay of the item at `index`, in milliseconds. */
export function staggerDelay(index: number, step = staggerStepMs, cap = staggerCap): number {
  return staggerIndex(index, cap) * Math.max(0, step);
}

/**
 * Inline style for one stagger child. `start` lets a paginated list stagger only the newly
 * appended page: pass the index of the first new item.
 */
export function staggerStyle(index: number, start = 0): { "--i": number } {
  return { "--i": staggerIndex(index - start) };
}

/**
 * A CSS cubic-bezier timing function as a plain function of progress (0..1), for animations
 * driven from JavaScript. Solves x(t) = progress with Newton steps and a bisection fallback.
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const ax = 1 + 3 * x1 - 3 * x2,
    bx = 3 * x2 - 6 * x1,
    cx = 3 * x1;
  const ay = 1 + 3 * y1 - 3 * y2,
    by = 3 * y2 - 6 * y1,
    cy = 3 * y1;
  const x = (t: number) => ((ax * t + bx) * t + cx) * t;
  const y = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (progress: number): number => {
    if (!(progress > 0)) return 0;
    if (progress >= 1) return 1;
    let t = progress;
    for (let step = 0; step < 8; step++) {
      const error = x(t) - progress;
      if (Math.abs(error) < 1e-6) return y(t);
      const slope = dx(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= error / slope;
    }
    let low = 0,
      high = 1;
    t = progress;
    for (let step = 0; step < 40; step++) {
      const value = x(t);
      if (Math.abs(value - progress) < 1e-6) break;
      if (value < progress) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return y(t);
  };
}

/** `--ease-out` from motion.css. */
export const easeOut = cubicBezier(0.23, 1, 0.32, 1);

/**
 * The value a count-up shows at `elapsed` ms. Whole targets stay whole on the way up, so the
 * digits never flicker through fractions; the last frame is always exactly the target.
 */
export function countUpValue(
  target: number,
  elapsed: number,
  duration = countUpMs,
  from = 0,
): number {
  if (!Number.isFinite(target)) return target;
  if (!(duration > 0) || elapsed >= duration) return target;
  const progress = easeOut(Math.max(0, elapsed) / duration),
    value = from + (target - from) * progress;
  if (Number.isInteger(target) && Number.isInteger(from))
    return target >= from
      ? Math.min(target, Math.floor(value))
      : Math.max(target, Math.ceil(value));
  return value;
}

/** True when the reader asked for less motion; false on the server. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** A new message bubble grows in from its corner (AnimLista l-in / l-out). */
export const bubbleMs = 200;

/** Hold to delete: the fill runs 2 s; letting go early rewinds it in 200 ms (AnimDodiri). */
export const holdMs = 2000;
export const holdReleaseMs = 200;

/** A map card leaves downwards on the drawer curve when its place is deselected (AnimSheet). */
export const sheetOutMs = 250;

/** The top banner for something new keeps the toast's timing (AnimObavijest). */
export const bannerEnterMs = toastEnterMs;
export const bannerVisibleMs = toastVisibleMs;
export const bannerLeaveMs = toastLeaveMs;

/**
 * An empty block gives way to the list that fills it (AnimPraznoPuno): the block leaves in
 * --motion-base while the rows rise in --motion-rise, --stagger-empty apart, starting
 * --motion-crossfade after it. The later stagger is kept until the last capped row has risen.
 */
export const emptyLeaveMs = 240;
export const riseMs = 300;
export const staggerEmptyMs = 60;
export const emptyArrivalMs = crossfadeMs + riseMs + staggerCap * staggerEmptyMs;

/** Reels: a keyboard step glides to the next reel in 400 ms on --ease-drawer (AnimReelsListanje). */
export const reelStepMs = 400;

/** `--ease-drawer` from motion.css. */
export const easeDrawer = cubicBezier(0.32, 0.72, 0, 1);

/** The value a JavaScript tween shows at `elapsed` ms; it lands exactly on `to`. */
export function tweenAt(
  from: number,
  to: number,
  elapsed: number,
  duration: number,
  ease: (progress: number) => number = easeOut,
): number {
  if (!(duration > 0) || elapsed >= duration) return to;
  return from + (to - from) * ease(Math.max(0, elapsed) / duration);
}
