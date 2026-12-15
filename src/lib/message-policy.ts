import { msg } from "./i18n/translate";

/**
 * "Ko ti može pisati": who may send a person personal messages. Messages to her business are
 * not covered. The rule is kept by the server whether or not the options for sisters are shown.
 */
export const messagePolicies = ["everyone", "allowed", "nobody"] as const;
export type MessagePolicy = (typeof messagePolicies)[number];
/** allow and decline answer a request; remove takes a person off the list; add puts a friend on it. */
export const messagePolicyActions = ["allow", "decline", "remove", "add"] as const;
export type MessagePolicyAction = (typeof messagePolicyActions)[number];
export type MessagePolicyPerson = { id: string; name: string; since: string };
export type MessagePolicyFriend = { id: string; name: string };
export type MessagePolicyView = {
  policy: MessagePolicy;
  /** Newest first; the counts are whole even when a list is cut. */
  allowed: MessagePolicyPerson[];
  allowedCount: number;
  requests: MessagePolicyPerson[];
  requestCount: number;
  /** Accepted friends who are neither allowed nor waiting. */
  friends: MessagePolicyFriend[];
  blockedCount: number;
};
export const messagePolicyPath = "/nalog/ko-moze-pisati";
export const messagePolicyListLimit = 100;
export const messagePolicyNameLimit = 60;

/**
 * A request carries no text, so the name must not become one: one line, no control or direction
 * characters, and short.
 */
export function shortPersonName(value: unknown): string {
  const plain = Array.from(typeof value === "string" ? value : "", (char) => {
    const code = char.codePointAt(0) as number;
    return code < 32 ||
      (code >= 127 && code <= 159) ||
      code === 0x200e ||
      code === 0x200f ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      (code >= 0xd800 && code <= 0xdfff)
      ? " "
      : char;
  })
    .join("")
    .replace(/\s+/gu, " ")
    .trim();
  let output = "";
  for (const character of plain) {
    if (output.length + character.length > messagePolicyNameLimit) break;
    output += character;
  }
  return output.trim() || "Korisnik";
}

/**
 * The row in Postavke is shown with the options on, and always while a limit is in force. When
 * her choice could not be read (`unknown`) a limit may be in force, so the row is shown as well.
 */
export function messagePolicyRowShown(
  sistersBenefits: boolean,
  policy: MessagePolicy | null,
  unknown = false,
) {
  return sistersBenefits || unknown || (policy !== null && policy !== "everyone");
}

const identifier = /^[A-Za-z0-9_-]{1,128}$/;
function count(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 2147483647;
}
function person(value: unknown): MessagePolicyFriend {
  const row = value as Record<string, unknown> | null;
  if (
    !row ||
    typeof row !== "object" ||
    typeof row.id !== "string" ||
    !identifier.test(row.id) ||
    typeof row.name !== "string" ||
    !row.name ||
    row.name !== shortPersonName(row.name)
  )
    throw new Error("invalid_message_policy");
  return { id: row.id, name: row.name };
}
function dated(value: unknown): MessagePolicyPerson {
  const since = (value as { since?: unknown } | null)?.since;
  if (typeof since !== "string" || new Date(since).toISOString() !== since)
    throw new Error("invalid_message_policy");
  return { ...person(value), since };
}
function list<T extends { id: string }>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length > messagePolicyListLimit)
    throw new Error("invalid_message_policy");
  const items = value.map(read);
  if (new Set(items.map((item) => item.id)).size !== items.length)
    throw new Error("invalid_message_policy");
  return items;
}
export function readMessagePolicy(value: unknown): MessagePolicyView {
  try {
    const row = value as Record<string, unknown> | null;
    if (!row || typeof row !== "object" || Array.isArray(row))
      throw new Error("invalid_message_policy");
    const allowed = list(row.allowed, dated),
      requests = list(row.requests, dated),
      friends = list(row.friends, person);
    if (
      !(messagePolicies as readonly unknown[]).includes(row.policy) ||
      !count(row.allowedCount) ||
      !count(row.requestCount) ||
      !count(row.blockedCount) ||
      row.allowedCount < allowed.length ||
      row.requestCount < requests.length
    )
      throw new Error("invalid_message_policy");
    return {
      policy: row.policy as MessagePolicy,
      allowed,
      allowedCount: row.allowedCount,
      requests,
      requestCount: row.requestCount,
      friends,
      blockedCount: row.blockedCount,
    };
  } catch {
    throw new Error("invalid_message_policy");
  }
}

export type MessagePolicyChange =
  | { policy: MessagePolicy }
  | { personId: string; action: MessagePolicyAction };
export class MessagePolicyRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super("Message policy request could not be completed.");
  }
}

/** Reads or changes the signed-in account's choice; every answer is the whole current state. */
export async function messagePolicyRequest(
  accountId: string,
  change?: MessagePolicyChange,
  signal?: AbortSignal,
): Promise<MessagePolicyView> {
  if (
    !identifier.test(accountId) ||
    (change && "personId" in change && !identifier.test(change.personId))
  )
    throw new MessagePolicyRequestError(400, "INVALID_REQUEST");
  const person = change && "personId" in change ? change : null;
  const response = await fetch(
    `/api/account/message-policy${person ? `/people/${person.personId}` : ""}`,
    {
      method: !change ? "GET" : person ? "POST" : "PATCH",
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      signal,
      headers: {
        "X-AhiBizz-Account-ID": accountId,
        ...(change ? { "Content-Type": "application/json" } : {}),
      },
      ...(change ? { body: JSON.stringify(person ? { action: person.action } : change) } : {}),
    },
  );
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (data as { code?: unknown } | null)?.code;
    throw new MessagePolicyRequestError(response.status, typeof code === "string" ? code : "");
  }
  return readMessagePolicy(data);
}
export type MessagePolicyRequest = typeof messagePolicyRequest;

export function messagePolicyError(error: unknown): string {
  if (error instanceof MessagePolicyRequestError) {
    if (error.status === 401 || error.status === 403) return msg("Prijavi se ponovo.");
    if (error.status === 429) return msg("Previše zahtjeva. Pokušaj uskoro.");
  }
  return msg("Postavka nije sačuvana. Pokušaj ponovo.");
}
/** What to say after a person was allowed, declined, removed or added. */
export function messagePolicyNotice(action: MessagePolicyAction): string {
  if (action === "decline") return msg("Zahtjev je odbijen.");
  if (action === "remove") return msg("Osoba je uklonjena iz dopuštenih.");
  return msg("Osoba je dodana među dopuštene.");
}
