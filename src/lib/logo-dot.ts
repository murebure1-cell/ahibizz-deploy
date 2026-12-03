/**
 * Dot, the logo's full stop as a character (approved by the owner on 2026-12-03). In the header
 * it wakes on the first entry and while a page is on its way, and is the plain full stop again
 * the rest of the time. This is only its order of moments; the drawing and the motion are in
 * components/brand/LogoDot.tsx and logo-dot.module.css.
 *
 * - rest: the plain full stop, exactly as the logo is drawn; no eyes in the document.
 * - enter: the trip. It wells up out of the round hole in the symbol with its eyes open, hops
 *   over the letters a, h, i, b, i, z, z and falls into its place after the last z, with a
 *   firmer landing and a blink. If the page arrives on the way, the rest plays faster.
 * - wait: a page is still loading: small hops in place, eyes toward the right, a blink now and
 *   then.
 *   Under reduced motion it only looks and blinks.
 * - land: the page arrived: one happy hop and landing.
 * - leave: the eyes close and it shrinks back into the full stop.
 */
export type DotPhase = "rest" | "enter" | "wait" | "land" | "leave";

export type DotEvent =
  /** The first entry into the app in this page load. */
  | "welcome"
  /** A navigation started or ended (read the new value from the context). */
  | "pending"
  /** The current one-off moment (enter, land, leave) has played to its end. */
  | "end"
  /** One round of waiting has played to its end, Dot is on the ground. */
  | "loop";

export type DotContext = { pending: boolean; reduced: boolean };

/** Every moment ends on the ground, so the next one may start from rest. */
export function nextDotPhase(phase: DotPhase, event: DotEvent, context: DotContext): DotPhase {
  const { pending, reduced } = context;
  switch (event) {
    case "welcome":
      // Under reduced motion nothing hops, and nothing is loading: it stays the full stop.
      return phase === "rest" && !reduced ? "enter" : phase;
    case "pending":
      if (pending) return phase === "rest" ? (reduced ? "wait" : "enter") : phase;
      // Without motion there is no hop to finish: the eyes go as soon as the page is there.
      return reduced && phase === "wait" ? "leave" : phase;
    case "end":
      if (phase === "leave") return pending ? (reduced ? "wait" : "enter") : "rest";
      if (phase === "enter" || phase === "land") return pending ? "wait" : "leave";
      return phase;
    case "loop":
      if (phase !== "wait" || pending) return phase;
      return reduced ? "leave" : "land";
  }
}

/** The motion token whose length each moment lasts; waiting repeats its own. */
export const dotPhaseToken: Record<Exclude<DotPhase, "rest">, string> = {
  enter: "--motion-dot-enter",
  wait: "--motion-dot-wait",
  land: "--motion-dot-land",
  leave: "--motion-dot-leave",
};

/** Fallbacks equal to the tokens in src/app/motion.css (pinned by tests/logo-dot.test.ts). */
export const dotPhaseFallbackMs: Record<Exclude<DotPhase, "rest">, number> = {
  enter: 1760,
  wait: 640,
  land: 760,
  leave: 240,
};

/** Whether the eyes are drawn at all: only while Dot is awake. */
export function dotAwake(phase: DotPhase): boolean {
  return phase !== "rest";
}

/**
 * A page that draws its own header (the landing pages) mounts a new logo when it arrives, while
 * the old one was still waiting with Dot. The new one carries on from there instead of starting
 * a second entry: still waiting, it lands once the page is there; a landing or leaving is let go.
 * `at` is when the old header was taken away (infinity while it is still there); a header gone
 * for longer than `dotCarryMs` is not carried, and that Dot starts at rest.
 */
export const dotCarryMs = 1000;

export function carriedDotPhase(
  last: { phase: DotPhase; at: number } | null,
  now: number,
): DotPhase {
  if (!last || now - last.at > dotCarryMs) return "rest";
  switch (last.phase) {
    case "enter":
    case "wait":
      return "wait";
    case "land":
    case "leave":
      return "leave";
    default:
      return "rest";
  }
}

/**
 * A trip that started for a page which has arrived meanwhile finishes faster (by
 * --logo-dot-hurry) rather than jumping to its end. The first entry is no page wait, so it
 * always plays at its own pace.
 */
export function dotShouldHurry(phase: DotPhase, sawPending: boolean, pending: boolean): boolean {
  return phase === "enter" && sawPending && !pending;
}

/** Fallback equal to --logo-dot-hurry in src/app/motion.css (pinned by tests/logo-dot.test.ts). */
export const dotHurryFallback = 2.5;

/** The hurry rate from its token: a plain number over 1, otherwise the fallback. */
export function parseDotHurry(value: string | null | undefined): number {
  const rate = Number.parseFloat(value ?? "");
  return Number.isFinite(rate) && rate > 1 ? rate : dotHurryFallback;
}
