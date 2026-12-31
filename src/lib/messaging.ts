export type MessageKind = "person" | "business";
export type MessageInbox = "personal" | "business";
export type MessageTarget = { kind: MessageKind; targetId: string };
/**
 * Why a personal conversation is closed to me by the other person's own choice: I may ask
 * ("request"), I have asked ("requested"), or she accepts no new messages ("closed").
 */
export type MessageContact = "request" | "requested" | "closed";
export const messageContacts = ["request", "requested", "closed"] as const;
export type MessageRequestStatus = "requested" | "allowed";
/** Text, one picture, the card "Termin potvrđen" the server writes (migration 0119), or a voice message (0144). */
export type ChatMessageKind = "text" | "image" | "booking" | "audio";
export const chatMessageKinds = ["text", "image", "booking", "audio"] as const;
/** The text every voice message carries, for whoever cannot play it (the bell, an older app). */
export const voiceMessageBody = "Glasovna poruka";
export const voiceMaxMs = 180_000;
/** A voice message: how long it is and how loud along the way, one hexadecimal digit a bar. */
export type ChatVoice = { durationMs: number; levels: string };
/** The appointment a booking card shows; `status` is the appointment's state now. */
export type ChatBooking = {
  entryId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  serviceName: string;
  status: "requested" | "confirmed" | "cancelled" | "completed" | "declined";
};
export type ChatMessage = {
  id: string;
  sequence: number;
  body: string;
  createdAt: string;
  from: "me" | "peer";
  /** The server always sends it; a message without it is text. */
  kind?: ChatMessageKind;
  /** On a picture: its size. The bytes are GET …/threads/{id}/images/{messageId}. */
  image?: { width: number; height: number };
  booking?: ChatBooking;
  /** On a voice message. The bytes are GET …/threads/{id}/audio/{messageId}. */
  voice?: ChatVoice;
};
/** Whose picture heads a conversation: the business's logo, or the other person's photo. */
export type ChatThreadImage =
  | { kind: "business"; businessId: string; logoVersion: number | null }
  | { kind: "person"; personId: string; photoVersion: number | null };
export function messageImagePath(threadId: string, messageId: string): string {
  return `/api/messaging/threads/${threadId}/images/${messageId}`;
}
export function messageVoicePath(threadId: string, messageId: string): string {
  return `/api/messaging/threads/${threadId}/audio/${messageId}`;
}
export type ChatThread = {
  id: string;
  kind: MessageKind;
  inbox: MessageInbox;
  title: string;
  targetId: string;
  canSend: boolean;
  blockedByMe: boolean;
  blocked: boolean;
  latestSequence: number;
  readSequence: number;
  unreadCount: number;
  /** `kind` says what the last message is; a picture's `body` is empty. Null also after "Obriši razgovor", until a new message. */
  lastMessage: { body: string; createdAt: string; kind?: ChatMessageKind } | null;
  image?: ChatThreadImage;
  /** Present only on a personal conversation that the other person's choice keeps closed. */
  contact?: MessageContact;
};
export type ChatThreadPage = { items: ChatThread[]; page: number; hasMore: boolean };
export type ChatConversation = { thread: ChatThread; items: ChatMessage[]; hasMore: boolean };
export type ChatReceipt = { threadId: string; messageId: string | null; sequence: number | null };

/**
 * The inbox the messages screen starts on when no link or open conversation names one: an
 * owner whose only unread conversations are with customers starts on "Moje djelatnosti".
 */
export function startingInbox(waiting: {
  personal: readonly Pick<ChatThread, "unreadCount">[];
  business: readonly Pick<ChatThread, "unreadCount">[];
}): MessageInbox {
  const unread = (items: readonly Pick<ChatThread, "unreadCount">[]) =>
    items.some((item) => item.unreadCount > 0);
  return !unread(waiting.personal) && unread(waiting.business) ? "business" : "personal";
}

const maxSequence = 2147483647;
export function messageIdentifier(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_chat");
  return value as Record<string, unknown>;
}
function integer(value: unknown, min = 0, max = maxSequence): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}
function plain(
  value: unknown,
  max: number,
  multiline: boolean,
  allowEmpty = false,
): value is string {
  if (typeof value !== "string" || (!allowEmpty && !value.trim()) || value.length > max)
    return false;
  for (const character of value) {
    const code = character.codePointAt(0) as number;
    if (
      (code < 32 && !(multiline && [9, 10].includes(code))) ||
      (code >= 127 && code <= 159) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      (code >= 0xd800 && code <= 0xdfff)
    )
      return false;
  }
  return true;
}
export const messageSearchLimit = 120;
/** A conversation name search is a literal fragment, with no control characters. */
export function normalizeMessageSearch(value: unknown): string {
  if (!plain(value, messageSearchLimit, false, true)) throw new Error("invalid_message_search");
  const normalized = value.trim().normalize("NFC");
  if (normalized.length > messageSearchLimit) throw new Error("invalid_message_search");
  return normalized;
}
function timestamp(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
  )
    return false;
  const date = new Date(value);
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString() === (value.includes(".") ? value : value.replace("Z", ".000Z"))
  );
}
/** Canonical text is shared by browser fixtures and the server validation boundary. */
export function normalizeMessageBody(value: unknown): string {
  if (typeof value !== "string") throw new Error("invalid_message_body");
  const body = value.replaceAll("\r\n", "\n").trim();
  if (!plain(body, 2000, true) || new TextEncoder().encode(body).byteLength > 8000)
    throw new Error("invalid_message_body");
  return body;
}
function target(value: unknown): MessageTarget {
  const row = object(value);
  if ((row.kind !== "person" && row.kind !== "business") || !messageIdentifier(row.targetId))
    throw new Error("invalid_message_target");
  return { kind: row.kind, targetId: row.targetId };
}
export function messageLink(value: MessageTarget): string {
  const selected = target(value),
    key = selected.kind === "person" ? "osoba" : "djelatnost";
  return `/nalog?odjeljak=poruke&${key}=${encodeURIComponent(selected.targetId)}`;
}
/** Closed deep-link target; arbitrary return URLs, duplicates and mixed targets are rejected. */
export function readMessageTarget(params: URLSearchParams): MessageTarget | null {
  if (!(params instanceof URLSearchParams)) throw new Error("invalid_message_target");
  const seen = new Set<string>();
  for (const [key, value] of params) {
    if (
      !["odjeljak", "osoba", "djelatnost"].includes(key) ||
      seen.has(key) ||
      (key === "odjeljak" && value !== "poruke")
    )
      throw new Error("invalid_message_target");
    seen.add(key);
  }
  if (seen.has("osoba") && seen.has("djelatnost")) throw new Error("invalid_message_target");
  if (!seen.has("osoba") && !seen.has("djelatnost")) return null;
  return target({
    kind: seen.has("osoba") ? "person" : "business",
    targetId: params.get(seen.has("osoba") ? "osoba" : "djelatnost"),
  });
}
function version(value: unknown): value is number | null {
  return value === null || integer(value, 1);
}
function threadImage(value: unknown): ChatThreadImage {
  const row = object(value);
  if (row.kind === "business" && messageIdentifier(row.businessId) && version(row.logoVersion))
    return { kind: "business", businessId: row.businessId, logoVersion: row.logoVersion };
  if (row.kind === "person" && messageIdentifier(row.personId) && version(row.photoVersion))
    return { kind: "person", personId: row.personId, photoVersion: row.photoVersion };
  throw new Error("invalid_chat_thread");
}
function messageKind(value: unknown): ChatMessageKind | undefined {
  if (value !== undefined && !(chatMessageKinds as readonly unknown[]).includes(value))
    throw new Error("invalid_chat_message");
  return value as ChatMessageKind | undefined;
}
function booking(value: unknown): ChatBooking {
  const row = object(value);
  if (
    !messageIdentifier(row.entryId) ||
    !timestamp(row.startsAt) ||
    !timestamp(row.endsAt) ||
    !plain(row.timezone, 64, false) ||
    !plain(row.serviceName, 120, false) ||
    !["requested", "confirmed", "cancelled", "completed", "declined"].includes(row.status as string)
  )
    throw new Error("invalid_chat_message");
  return {
    entryId: row.entryId,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    timezone: row.timezone,
    serviceName: row.serviceName,
    status: row.status as ChatBooking["status"],
  };
}
function voice(value: unknown): ChatVoice {
  const row = object(value);
  if (!integer(row.durationMs, 1, voiceMaxMs) || !/^[0-9a-f]{0,48}$/.test(String(row.levels)))
    throw new Error("invalid_chat_message");
  return { durationMs: row.durationMs, levels: String(row.levels) };
}
/** One message as the server sends it: a picture has no text and a size, a card its appointment. */
export function readChatMessage(value: unknown): ChatMessage {
  const item = object(value),
    kind = messageKind(item.kind);
  if (
    !messageIdentifier(item.id) ||
    !integer(item.sequence, 1) ||
    !timestamp(item.createdAt) ||
    (item.from !== "me" && item.from !== "peer") ||
    typeof item.body !== "string" ||
    (kind === "image" ? item.body !== "" : normalizeMessageBody(item.body) !== item.body) ||
    (kind === "image") !== (item.image !== undefined) ||
    (kind === "booking") !== (item.booking !== undefined) ||
    (kind === "audio") !== (item.voice !== undefined)
  )
    throw new Error("invalid_chat_message");
  const size = kind === "image" ? object(item.image) : null;
  if (size && (!integer(size.width, 1, 1600) || !integer(size.height, 1, 1200)))
    throw new Error("invalid_chat_message");
  return {
    id: item.id,
    sequence: item.sequence,
    body: item.body,
    createdAt: item.createdAt,
    from: item.from,
    ...(kind ? { kind } : {}),
    ...(size ? { image: { width: size.width as number, height: size.height as number } } : {}),
    ...(kind === "booking" ? { booking: booking(item.booking) } : {}),
    ...(kind === "audio" ? { voice: voice(item.voice) } : {}),
  };
}
export function readChatThread(value: unknown): ChatThread {
  const row = object(value),
    selected = target(row);
  if (
    !messageIdentifier(row.id) ||
    !plain(row.title, 256, false) ||
    (row.inbox !== "personal" && row.inbox !== "business") ||
    (selected.kind === "person" && row.inbox !== "personal") ||
    typeof row.canSend !== "boolean" ||
    typeof row.blockedByMe !== "boolean" ||
    typeof row.blocked !== "boolean" ||
    !integer(row.latestSequence) ||
    !integer(row.readSequence) ||
    !integer(row.unreadCount) ||
    row.readSequence > row.latestSequence ||
    row.unreadCount > row.latestSequence - row.readSequence ||
    (row.blockedByMe && !row.blocked) ||
    (row.blocked && row.canSend) ||
    (row.contact !== undefined &&
      (!(messageContacts as readonly unknown[]).includes(row.contact) ||
        selected.kind !== "person" ||
        row.canSend ||
        row.blocked))
  )
    throw new Error("invalid_chat_thread");
  let lastMessage: ChatThread["lastMessage"] = null;
  if (row.lastMessage !== null) {
    const last = object(row.lastMessage);
    const kind = messageKind(last.kind);
    if (
      !plain(last.body, 200, true, kind === "image") ||
      !timestamp(last.createdAt) ||
      row.latestSequence === 0
    )
      throw new Error("invalid_chat_thread");
    lastMessage = { body: last.body, createdAt: last.createdAt, ...(kind ? { kind } : {}) };
  } else if (row.readSequence !== row.latestSequence) throw new Error("invalid_chat_thread");
  return {
    id: row.id,
    ...selected,
    inbox: row.inbox,
    title: row.title,
    canSend: row.canSend,
    blockedByMe: row.blockedByMe,
    blocked: row.blocked,
    latestSequence: row.latestSequence,
    readSequence: row.readSequence,
    unreadCount: row.unreadCount,
    lastMessage,
    ...(row.image === undefined ? {} : { image: threadImage(row.image) }),
    ...(row.contact === undefined ? {} : { contact: row.contact as MessageContact }),
  };
}
export function readChatThreadPage(value: unknown): ChatThreadPage {
  const row = object(value);
  if (
    !Array.isArray(row.items) ||
    row.items.length > 30 ||
    !integer(row.page, 1, 1000) ||
    typeof row.hasMore !== "boolean"
  )
    throw new Error("invalid_chat_page");
  const items = row.items.map(readChatThread);
  if (new Set(items.map((item) => item.id)).size !== items.length)
    throw new Error("invalid_chat_page");
  return { items, page: row.page, hasMore: row.hasMore };
}
export function readChatConversation(value: unknown): ChatConversation {
  const row = object(value),
    thread = readChatThread(row.thread);
  if (!Array.isArray(row.items) || row.items.length > 50 || typeof row.hasMore !== "boolean")
    throw new Error("invalid_chat_conversation");
  let prior = 0;
  const items: ChatMessage[] = row.items.map((value) => {
    const item = readChatMessage(value);
    if (
      item.sequence <= prior ||
      (prior > 0 && item.sequence !== prior + 1) ||
      item.sequence > thread.latestSequence
    )
      throw new Error("invalid_chat_message");
    prior = item.sequence;
    return item;
  });
  if (new Set(items.map((item) => item.id)).size !== items.length)
    throw new Error("invalid_chat_message");
  return { thread, items, hasMore: row.hasMore };
}
/** Never acknowledge new messages from an older-page response's newer thread metadata. */
export function conversationReadThrough(
  conversation: ChatConversation,
  before?: number,
): number | null {
  if (before !== undefined) return null;
  // Nothing to show: an empty conversation, or one the person deleted from her side (already read).
  const through =
    conversation.items.at(-1)?.sequence ??
    (conversation.thread.lastMessage ? 0 : conversation.thread.latestSequence);
  if (!integer(through) || through !== conversation.thread.latestSequence)
    throw new Error("invalid_chat_conversation");
  return through;
}
/** The answer to a request to write: it is waiting, or writing is already allowed. */
export function readMessageRequestStatus(value: unknown): MessageRequestStatus {
  const status = object(value).status;
  if (status !== "requested" && status !== "allowed") throw new Error("invalid_message_request");
  return status;
}
export function readChatReceipt(value: unknown): ChatReceipt {
  const row = object(value);
  if (
    !messageIdentifier(row.threadId) ||
    !(
      (row.messageId === null && row.sequence === null) ||
      (messageIdentifier(row.messageId) && integer(row.sequence, 1))
    )
  )
    throw new Error("invalid_chat_receipt");
  return {
    threadId: row.threadId,
    messageId: row.messageId as string | null,
    sequence: row.sequence as number | null,
  };
}
