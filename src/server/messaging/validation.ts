import { normalizeMessageBody, normalizeMessageSearch, voiceMaxMs } from "../../lib/messaging";

/** What a refusal by the person's own choice also tells: who she is, and that a request waits. */
export type MessagingRefusalDetail = { name?: string; requested?: true };
export class MessagingAccessError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail?: MessagingRefusalDetail,
  ) {
    super("Messaging action could not be completed.");
  }
}
export function fail(status: number, code: string): never {
  throw new MessagingAccessError(status, code);
}
export function object(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !keys.includes(key))
  )
    fail(400, "INVALID_MESSAGING_INPUT");
  return input as Record<string, unknown>;
}
export function uuid(input: unknown): string {
  if (
    typeof input !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input)
  )
    fail(400, "INVALID_MESSAGING_INPUT");
  return input.toLowerCase();
}
export function personId(input: unknown): string {
  if (typeof input !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input))
    fail(400, "INVALID_MESSAGING_INPUT");
  return input;
}
export function integer(input: unknown, min = 0, max = 2147483646): number {
  if (!Number.isInteger(input) || (input as number) < min || (input as number) > max)
    fail(400, "INVALID_MESSAGING_INPUT");
  return input as number;
}
export function openInput(input: unknown) {
  const row = object(input, ["kind", "targetId"]);
  if (row.kind !== "person" && row.kind !== "business") fail(400, "INVALID_MESSAGING_INPUT");
  return {
    kind: row.kind,
    targetId: row.kind === "business" ? uuid(row.targetId) : personId(row.targetId),
  };
}
export function listInput(input: unknown) {
  const row = object(input, ["inbox", "page", "q", "unread"]);
  if (row.inbox !== "personal" && row.inbox !== "business") fail(400, "INVALID_MESSAGING_INPUT");
  if (row.unread !== undefined && typeof row.unread !== "boolean")
    fail(400, "INVALID_MESSAGING_INPUT");
  try {
    return {
      inbox: row.inbox,
      page: row.page === undefined ? 1 : integer(row.page, 1, 1000),
      q: row.q === undefined ? "" : normalizeMessageSearch(row.q),
      unread: row.unread === true,
    };
  } catch {
    fail(400, "INVALID_MESSAGING_INPUT");
  }
}
export function readInput(input: unknown) {
  const row = object(input, ["before"]);
  return { before: row.before === undefined ? undefined : integer(row.before, 1) };
}
export function sendInput(input: unknown) {
  const row = object(input, ["body"]);
  try {
    return { body: normalizeMessageBody(row.body) };
  } catch {
    fail(400, "INVALID_MESSAGING_INPUT");
  }
}
/** What a recorder's file is, by its first bytes; the name the sender gave it is not believed. */
export function voiceMime(bytes: Uint8Array): "audio/mp4" | "audio/webm" | null {
  const head = Buffer.from(bytes.subarray(0, 8));
  if (head.toString("latin1", 4, 8) === "ftyp") return "audio/mp4";
  return head.toString("hex", 0, 4) === "1a45dfa3" ? "audio/webm" : null;
}
export function voiceInput(input: unknown) {
  const row = object(input, ["durationMs", "levels"]);
  if (typeof row.levels !== "string" || !/^[0-9a-f]{0,48}$/.test(row.levels))
    fail(400, "INVALID_MESSAGING_INPUT");
  return { durationMs: integer(row.durationMs, 1, voiceMaxMs), levels: row.levels };
}
export function readMarkInput(input: unknown) {
  const row = object(input, ["throughSequence"]);
  return { throughSequence: integer(row.throughSequence) };
}
export function blockInput(input: unknown) {
  const row = object(input, ["blocked"]);
  if (typeof row.blocked !== "boolean") fail(400, "INVALID_MESSAGING_INPUT");
  return { blocked: row.blocked };
}
