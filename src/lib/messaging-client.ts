import { msg } from "./i18n/translate";
import {
  type ChatImage,
  type MessageContact,
  messageImageMaxBytes,
  messageImageTypes,
  normalizeMessageSearch,
  readChatImage,
} from "./messaging";

export class MessagingRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** With a refusal by the person's own choice: her name, and whether a request already waits. */
    readonly detail: { name?: string; requested?: true } = {},
  ) {
    super("Messaging request could not be completed.");
  }
}
const id = "[A-Za-z0-9_-]{1,128}";
const route = new RegExp(`^(?:requests|threads(?:/(${id})(?:/(messages|read|block|typing))?)?)$`);
function validPath(path: string): boolean {
  if (typeof path !== "string" || path.length > 1500 || path.includes("#")) return false;
  const [pathname, query, ...extra] = path.split("?");
  if (extra.length || !pathname) return false;
  const match = route.exec(pathname);
  if (!match) return false;
  if (pathname === "requests") return query === undefined;
  const seen = new Set<string>();
  for (const [key, value] of new URLSearchParams(query ?? "")) {
    if (seen.has(key)) return false;
    seen.add(key);
    if (!match[1]) {
      if (key === "inbox" && !["personal", "business"].includes(value)) return false;
      else if (key === "page" && !/^[1-9]\d{0,2}$|^1000$/.test(value)) return false;
      else if (key === "unread" && value !== "1") return false;
      else if (key === "q") {
        try {
          decodeURIComponent(query ?? "");
          normalizeMessageSearch(value);
        } catch {
          return false;
        }
      } else if (!["inbox", "page", "unread"].includes(key)) return false;
    } else if (!match[2]) {
      if (key !== "before" || !/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2147483647)
        return false;
    } else return false;
  }
  return true;
}
async function responseJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 1048576) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
export async function messagingRequest(
  path: string,
  options: RequestInit = {},
): Promise<Record<string, unknown>> {
  if (!validPath(path)) throw new MessagingRequestError(400, "INVALID_MESSAGING_INPUT");
  const response = await fetch(`/api/messaging/${path}`, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    mode: "same-origin",
    redirect: "error",
  });
  const data = await responseJson(response);
  if (!response.ok || !data || typeof data !== "object" || Array.isArray(data)) {
    const told = (data ?? {}) as { code?: unknown; name?: unknown; requested?: unknown };
    const name = typeof told.name === "string" ? told.name.trim().slice(0, 256) : "";
    throw new MessagingRequestError(
      response.status,
      typeof told.code === "string" ? told.code : "MESSAGING_UNAVAILABLE",
      { ...(name ? { name } : {}), ...(told.requested === true ? { requested: true } : {}) },
    );
  }
  return data as Record<string, unknown>;
}
export type MessagingRequest = typeof messagingRequest;
/**
 * Uploads the picture of a message that is about to be sent. The answer names the picture for
 * the message; until that message is sent nobody but its uploader can do anything with it.
 */
export async function uploadMessageImage(
  threadId: string,
  picture: Blob,
  { accountId, signal }: { accountId?: string; signal?: AbortSignal } = {},
): Promise<ChatImage> {
  if (
    !new RegExp(`^${id}$`).test(threadId) ||
    !(picture instanceof Blob) ||
    !(messageImageTypes as readonly string[]).includes(picture.type) ||
    picture.size === 0
  )
    throw new MessagingRequestError(400, "MEDIA_INVALID");
  if (picture.size > messageImageMaxBytes) throw new MessagingRequestError(413, "MEDIA_TOO_LARGE");
  const response = await fetch(`/api/messaging/threads/${threadId}/images`, {
    method: "POST",
    headers: {
      "Content-Type": picture.type,
      ...(accountId ? { "X-AhiBizz-Account-ID": accountId } : {}),
    },
    body: picture,
    credentials: "same-origin",
    cache: "no-store",
    mode: "same-origin",
    redirect: "error",
    ...(signal ? { signal } : {}),
  });
  const data = await responseJson(response);
  if (!response.ok || !data || typeof data !== "object" || Array.isArray(data)) {
    const code = (data as { code?: unknown } | null)?.code;
    throw new MessagingRequestError(
      response.status,
      typeof code === "string" ? code : "MESSAGING_UNAVAILABLE",
    );
  }
  try {
    return readChatImage((data as { image?: unknown }).image);
  } catch {
    throw new MessagingRequestError(502, "MESSAGING_UNAVAILABLE");
  }
}
export function messagingWrite(body: unknown, key?: string): RequestInit {
  if (
    key !== undefined &&
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)
  )
    throw new MessagingRequestError(400, "INVALID_MESSAGING_INPUT");
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { "Idempotency-Key": key.toLowerCase() } : {}),
    },
    body: JSON.stringify(body),
  };
}
/** What the other person's own choice answers to an attempt to write to her. */
export function messageContactRefusal(error: unknown): MessageContact | null {
  if (!(error instanceof MessagingRequestError) || error.status !== 409) return null;
  if (error.code === "MESSAGE_REQUEST_REQUIRED")
    return error.detail.requested ? "requested" : "request";
  return error.code === "MESSAGE_NOT_ACCEPTED" ? "closed" : null;
}
/** The person's name as the refusal gave it, for the screen that offers the request. */
export function messageContactName(error: unknown): string | undefined {
  return messageContactRefusal(error) ? (error as MessagingRequestError).detail.name : undefined;
}
export function messagingError(error: unknown): string {
  const code = error instanceof MessagingRequestError ? error.code : "";
  if (code === "AUTHENTICATION_REQUIRED") return msg("Prijavi se ponovo.");
  if (code === "ACCOUNT_IDENTITY_CHANGED") return msg("Prijavi se ponovo svojim nalogom.");
  if (code === "THREAD_NOT_FOUND") return msg("Razgovor nije dostupan.");
  if (["PERSON_NOT_FOUND", "BUSINESS_NOT_FOUND"].includes(code))
    return msg("Profil trenutno nije dostupan.");
  if (code === "SELF_MESSAGE_NOT_ALLOWED") return msg("Izaberi drugi profil za razgovor.");
  if (code === "MESSAGING_BLOCKED") return msg("Poruke su blokirane u ovom razgovoru.");
  if (code === "CONVERSATION_UNAVAILABLE") return msg("Nove poruke trenutno nisu dostupne.");
  if (code === "MESSAGE_REQUEST_REQUIRED")
    return msg("Ova osoba prima poruke samo od osoba koje dopusti.");
  if (code === "MESSAGE_NOT_ACCEPTED") return msg("Ova osoba ne prima nove poruke.");
  if (code === "MESSAGING_RATE_LIMIT") return msg("Previše zahtjeva. Pokušaj uskoro.");
  if (code === "MESSAGE_REQUEST_COOLDOWN")
    return msg("Zahtjev ovoj osobi možeš ponovo poslati za nekoliko dana.");
  if (
    [
      "ACCOUNT_SUSPENDED",
      "ACCOUNT_PENDING_APPROVAL",
      "EMAIL_NOT_VERIFIED",
      "ACCOUNT_ACCESS_DENIED",
    ].includes(code)
  )
    return msg("Poruke nisu dostupne ovom nalogu.");
  if (["MEDIA_INVALID", "INVALID_CONTENT_TYPE"].includes(code))
    return msg("Fotografija mora biti JPEG, PNG ili WebP do 4 MB.");
  if (code === "MEDIA_TOO_LARGE") return msg("Fotografija je prevelika. Najviše 4 MB.");
  if (code === "MESSAGE_IMAGE_UNAVAILABLE") return msg("Fotografija nije poslana. Pokušaj ponovo.");
  if (["INVALID_MESSAGING_INPUT", "INVALID_MESSAGE_BODY", "REQUEST_TOO_LARGE"].includes(code))
    return msg("Provjeri unesenu poruku.");
  if (code === "IDEMPOTENCY_CONFLICT") return msg("Zahtjev je izmijenjen. Provjeri razgovor.");
  return msg("Zahtjev nije potvrđen. Pokušaj ponovo.");
}
