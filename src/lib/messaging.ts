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
/** The picture a message carries; its bytes are read through the conversation, never by a public address. */
export type ChatImage = { id: string; width: number; height: number };
export type ChatMessage = {
  id: string;
  sequence: number;
  /** Empty only when the message is a picture alone. */
  body: string;
  createdAt: string;
  from: "me" | "peer";
  image?: ChatImage;
};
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
  /** `image` marks a message with a picture; its `body` is then empty when it has no text. */
  lastMessage: { body: string; createdAt: string; image?: true } | null;
  /** Present only on a personal conversation that the other person's choice keeps closed. */
  contact?: MessageContact;
  /**
   * How far the other side has read, for "Pročitano". Told only while I may write here: a
   * blocked or closed conversation tells nothing about the other person's reading.
   */
  peerReadSequence?: number;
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
/** The text of a message: it may be empty only when the message carries a picture. */
export function normalizeMessageText(value: unknown, withImage: boolean): string {
  if (withImage && typeof value === "string" && !value.replaceAll("\r\n", "\n").trim()) return "";
  return normalizeMessageBody(value);
}
/** What a picture in a message may be before the server makes it its own: three formats, 4 MB. */
export const messageImageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const messageImageMaxBytes = 4 * 1024 * 1024;
/** The most pixels the server decodes (src/server/media/normalize-image.ts). */
export const messageImageMaxPixels = 16_000_000;
/** The largest sides of the stored picture and of its small copy in the bubble. */
export const messageImageBox = { width: 1600, height: 1200, thumb: 480 } as const;
export function readChatImage(value: unknown): ChatImage {
  const row = object(value);
  if (
    typeof row.id !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.id) ||
    !integer(row.width, 1, messageImageBox.width) ||
    !integer(row.height, 1, messageImageBox.height)
  )
    throw new Error("invalid_chat_image");
  return { id: row.id, width: row.width, height: row.height };
}
/** The address of a picture for a participant who is signed in; nobody else gets an answer there. */
export function messageImagePath(threadId: string, imageId: string, size: "full" | "thumb") {
  if (!messageIdentifier(threadId) || !messageIdentifier(imageId))
    throw new Error("invalid_chat_image");
  return `/api/messaging/threads/${threadId}/images/${imageId}${size === "thumb" ? "/thumb" : ""}`;
}
/**
 * The marks under my own messages: "Pročitano" under the last one the other side has seen and
 * "Poslano" under my last one while it is still unseen. Without `peerReadSequence` (a blocked
 * or closed conversation) there is no mark at all.
 */
export function messageReceipts(
  items: readonly Pick<ChatMessage, "id" | "sequence" | "from">[],
  peerReadSequence: number | undefined,
): { read: string | null; sent: string | null } {
  if (peerReadSequence === undefined) return { read: null, sent: null };
  let read: string | null = null,
    last: string | null = null;
  for (const item of items) {
    if (item.from !== "me") continue;
    last = item.id;
    if (item.sequence <= peerReadSequence) read = item.id;
  }
  return { read, sent: last !== read ? last : null };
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
        row.blocked)) ||
    (row.peerReadSequence !== undefined &&
      (!integer(row.peerReadSequence) || row.peerReadSequence > row.latestSequence || !row.canSend))
  )
    throw new Error("invalid_chat_thread");
  let lastMessage: ChatThread["lastMessage"] = null;
  if (row.lastMessage !== null) {
    const last = object(row.lastMessage);
    if (
      (last.image !== undefined && last.image !== true) ||
      !plain(last.body, 200, true, last.image === true) ||
      !timestamp(last.createdAt) ||
      row.latestSequence === 0
    )
      throw new Error("invalid_chat_thread");
    lastMessage = {
      body: last.body,
      createdAt: last.createdAt,
      ...(last.image ? { image: true as const } : {}),
    };
  } else if (row.latestSequence !== 0) throw new Error("invalid_chat_thread");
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
    ...(row.contact === undefined ? {} : { contact: row.contact as MessageContact }),
    ...(row.peerReadSequence === undefined
      ? {}
      : { peerReadSequence: row.peerReadSequence as number }),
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
    const item = object(value);
    if (
      !messageIdentifier(item.id) ||
      !integer(item.sequence, 1) ||
      item.sequence <= prior ||
      (prior > 0 && item.sequence !== prior + 1) ||
      item.sequence > thread.latestSequence ||
      !timestamp(item.createdAt) ||
      (item.from !== "me" && item.from !== "peer") ||
      typeof item.body !== "string" ||
      normalizeMessageText(item.body, item.image !== undefined) !== item.body
    )
      throw new Error("invalid_chat_message");
    prior = item.sequence;
    return {
      id: item.id,
      sequence: item.sequence,
      body: item.body,
      createdAt: item.createdAt,
      from: item.from,
      ...(item.image === undefined ? {} : { image: readChatImage(item.image) }),
    };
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
  const through = conversation.items.at(-1)?.sequence ?? 0;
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
