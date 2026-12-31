import { voiceMaxMs } from "./messaging";

/** The bars a voice message is drawn with. */
export const voiceBars = 28;
/** Under this it was a slip of the finger, not a message. */
export const voiceMinMs = 500;

/**
 * How loud a recording was along the way (measures of 0 to 1, in order) as the server keeps it:
 * one hexadecimal digit a bar, the loudest bar full, so a quiet voice still shows its shape.
 */
export function voiceLevels(measures: readonly number[]): string {
  if (!measures.length) return "";
  const bars = Array.from({ length: voiceBars }, (_, bar) => {
    const from = Math.floor((bar * measures.length) / voiceBars),
      to = Math.max(from + 1, Math.floor(((bar + 1) * measures.length) / voiceBars));
    return Math.max(0, ...measures.slice(from, to).filter(Number.isFinite));
  });
  // Silence stays silence: noise of a hundredth is not raised to a voice.
  const loudest = Math.max(0.05, ...bars);
  return bars.map((bar) => Math.round((bar / loudest) * 15).toString(16)).join("");
}
/** The bars to draw, 0 to 1; a message without them (the phone could not measure) is even and low. */
export function voiceShape(levels: string): number[] {
  return levels
    ? Array.from(levels, (digit) => Number.parseInt(digit, 16) / 15)
    : Array.from({ length: voiceBars }, () => 0.2);
}
/** "0:07", "2:41". */
export function voiceTime(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
/** The query a recording is sent with; the same key sent again is the same message. */
export function voiceQuery(key: string, durationMs: number, measures: readonly number[]): string {
  const ms = Math.min(voiceMaxMs, Math.max(1, Math.round(durationMs)));
  return new URLSearchParams({ key, ms: String(ms), levels: voiceLevels(measures) }).toString();
}
