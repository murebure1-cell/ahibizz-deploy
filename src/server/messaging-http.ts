import {
  normalizeMessageBody,
  normalizeMessageSearch,
  readChatConversation,
  readChatMessage,
  readChatReceipt,
  readChatThreadPage,
  readMessageRequestStatus,
  voiceMaxMs,
} from "../lib/messaging";
import { readAuthConfiguration } from "./auth";
import { AccountAccessError } from "./auth/accounts";
import { readBytes, readJson } from "./flat-json";
import { getMessagingService, MessagingAccessError, type MessagingService } from "./messaging";
import { ModerationError } from "./moderation/validation";
import { readModerationImage } from "./moderation-http";

const noCache = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};
const uuidPattern = "[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const uuid = new RegExp(`^${uuidPattern}$`, "i"),
  route = new RegExp(
    `^/api/messaging/(?:requests|threads(?:/(${uuidPattern})(?:/(messages|messages/(${uuidPattern})|read|block|typing|image|images/(${uuidPattern})|audio|audio/(${uuidPattern})))?)?)$`,
    "i",
  );
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: noCache });
}
function invalid(): never {
  throw new MessagingAccessError(400, "INVALID_MESSAGING_INPUT");
}
function integer(value: unknown, min = 0, max = 2147483647): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    invalid();
  return value as Record<string, unknown>;
}
function query(url: URL, keys: readonly string[]) {
  const seen = new Set<string>();
  for (const [key] of url.searchParams) {
    if (!keys.includes(key) || seen.has(key)) invalid();
    seen.add(key);
  }
}
function numeric(value: string | null, max: number) {
  if (value === null) return undefined;
  if (!/^[1-9]\d{0,9}$/.test(value) || Number(value) > max) invalid();
  return Number(value);
}
const maxVoiceBytes = 3 * 1024 * 1024;
async function voiceBytes(request: Request) {
  const bytes = await readBytes(request, maxVoiceBytes, () => {
    throw new MessagingAccessError(413, "REQUEST_TOO_LARGE");
  });
  if (!bytes.length) invalid();
  return bytes;
}
/**
 * A message's picture or sound: never kept by a cache, never opened as a page. Safari plays sound
 * only from an address that answers a byte range, so one range is honoured.
 */
function file(bytes: Uint8Array, type: string, range: string | null = null) {
  const asked = /^bytes=(\d{1,9})-(\d{0,9})$/.exec(range ?? ""),
    from = asked ? Number(asked[1]) : 0,
    to = Math.min(asked?.[2] ? Number(asked[2]) : Infinity, bytes.length - 1),
    part = asked !== null && from <= to;
  return new Response(new Uint8Array(part ? bytes.subarray(from, to + 1) : bytes), {
    status: part ? 206 : 200,
    headers: {
      ...(part ? { "Content-Range": `bytes ${from}-${to}/${bytes.length}` } : {}),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
function body(request: Request) {
  return readJson(request, 16_384, invalid, () => {
    throw new MessagingAccessError(413, "REQUEST_TOO_LARGE");
  });
}
export function createMessagingHttpHandler({
  service,
  baseURL,
}: {
  service: MessagingService;
  baseURL: string;
}) {
  const origin = new URL(baseURL).origin;
  return async (request: Request): Promise<Response> => {
    try {
      if (request.url.length > 8192) invalid();
      const url = new URL(request.url),
        match = route.exec(url.pathname);
      if (!match) return reply({ code: "NOT_FOUND" }, 404);
      if (url.hash) invalid();
      const id = match[1]?.toLowerCase(),
        messageOf = match[3]?.toLowerCase(),
        pictureOf = match[4]?.toLowerCase(),
        voiceOf = match[5]?.toLowerCase(),
        action = messageOf
          ? "message"
          : pictureOf
            ? "images"
            : voiceOf
              ? "voice"
              : match[2]?.toLowerCase(),
        asking = url.pathname.toLowerCase() === "/api/messaging/requests";
      if (request.method === "GET") {
        if (asking) return reply({ code: "NOT_FOUND" }, 404);
        if (action === "typing" && id) {
          query(url, []);
          return reply({
            peerTyping: (await service.typing(request.headers, id)).peerTyping === true,
          });
        }
        // A message's picture: only the two sides of the conversation, never kept by a cache.
        if (pictureOf && id) {
          query(url, []);
          return file(await service.image(request.headers, id, pictureOf), "image/webp");
        }
        if (voiceOf && id) {
          query(url, []);
          const sound = await service.voice(request.headers, id, voiceOf);
          return file(sound.bytes, sound.mime, request.headers.get("range"));
        }
        if (action) return reply({ code: "NOT_FOUND" }, 404);
        if (!id) {
          query(url, ["inbox", "page", "q", "unread"]);
          const inbox = url.searchParams.get("inbox") ?? "personal";
          if (!["personal", "business"].includes(inbox)) invalid();
          const page = numeric(url.searchParams.get("page"), 1000) ?? 1;
          const queryValue = url.searchParams.get("q");
          let search = "";
          if (queryValue !== null) {
            try {
              decodeURIComponent(url.search);
              search = normalizeMessageSearch(queryValue);
            } catch {
              invalid();
            }
          }
          const unread = url.searchParams.get("unread");
          if (unread !== null && unread !== "1") invalid();
          return reply(
            readChatThreadPage(
              await service.list(request.headers, {
                inbox,
                page,
                ...(search ? { q: search } : {}),
                ...(unread === "1" ? { unread: true } : {}),
              }),
            ),
          );
        }
        query(url, ["before"]);
        const before = numeric(url.searchParams.get("before"), 2147483647);
        return reply(
          readChatConversation(
            await service.read(request.headers, id, before === undefined ? {} : { before }),
          ),
        );
      }
      // A repeat finds nothing more to delete and answers the same, so no key is asked for.
      if (request.method === "DELETE") {
        if (!id || (action && !messageOf)) return reply({ code: "NOT_FOUND" }, 404);
        query(url, []);
        if (request.headers.get("origin") !== origin) return reply({ code: "INVALID_ORIGIN" }, 403);
        if (messageOf) await service.remove(request.headers, id, messageOf);
        else await service.clear(request.headers, id);
        return reply({ deleted: true });
      }
      // "+" in a conversation: the raw bytes of one picture; `key` makes a repeat safe. A voice
      // message comes the same way, with its length and its bars beside it.
      if (request.method === "PUT") {
        if ((action !== "image" && action !== "audio") || !id)
          return reply({ code: "NOT_FOUND" }, 404);
        query(url, action === "audio" ? ["key", "ms", "levels"] : ["key"]);
        const key = url.searchParams.get("key") ?? "";
        if (!uuid.test(key)) invalid();
        if (request.headers.get("origin") !== origin) return reply({ code: "INVALID_ORIGIN" }, 403);
        const sent =
          action === "audio"
            ? await service.sendVoice(
                request.headers,
                id,
                await voiceBytes(request),
                {
                  durationMs: numeric(url.searchParams.get("ms"), voiceMaxMs),
                  levels: url.searchParams.get("levels") ?? "",
                },
                key.toLowerCase(),
              )
            : await service.sendImage(
                request.headers,
                id,
                await readModerationImage(request),
                key.toLowerCase(),
              );
        return reply({ message: readChatMessage(sent.message) }, sent.created ? 201 : 200);
      }
      if (
        request.method !== "POST" ||
        (id && !action) ||
        action === "image" ||
        action === "images" ||
        action === "audio" ||
        action === "voice" ||
        messageOf
      )
        return reply({ code: "NOT_FOUND" }, 404);
      if (url.searchParams.size) invalid();
      if (request.headers.get("origin") !== origin) return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        !/^application\/json(?:\s*;\s*charset\s*=\s*"?utf-8"?)?\s*$/i.test(
          request.headers.get("content-type") ?? "",
        )
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const key = request.headers.get("idempotency-key") ?? "";
      // A request to write is the same row however often it is sent, so it needs no key.
      if (action !== "read" && action !== "typing" && !asking && !uuid.test(key)) invalid();
      const value = await body(request);
      if (asking) {
        const input = object(value, ["personId"]);
        if (typeof input.personId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input.personId))
          invalid();
        return reply({
          status: readMessageRequestStatus(await service.request(request.headers, input)),
        });
      }
      if (!id) {
        const input = object(value, ["kind", "targetId"]);
        if (
          (input.kind !== "person" && input.kind !== "business") ||
          typeof input.targetId !== "string" ||
          !(input.kind === "business"
            ? uuid.test(input.targetId)
            : /^[A-Za-z0-9_-]{1,128}$/.test(input.targetId))
        )
          invalid();
        return reply({
          receipt: readChatReceipt(await service.open(request.headers, input, key.toLowerCase())),
        });
      }
      if (action === "messages") {
        const input = object(value, ["body"]);
        try {
          normalizeMessageBody(input.body);
        } catch {
          invalid();
        }
        return reply({
          receipt: readChatReceipt(
            await service.send(request.headers, id, input, key.toLowerCase()),
          ),
        });
      }
      if (action === "typing") {
        const input = object(value, ["typing"]);
        if (typeof input.typing !== "boolean") invalid();
        return reply({
          peerTyping:
            (await service.typing(request.headers, id as string, input.typing)).peerTyping === true,
        });
      }
      if (action === "block") {
        const input = object(value, ["blocked"]);
        if (typeof input.blocked !== "boolean") invalid();
        return reply({
          receipt: readChatReceipt(
            await service.block(request.headers, id, input, key.toLowerCase()),
          ),
        });
      }
      const input = object(value, ["throughSequence"]);
      if (!integer(input.throughSequence)) invalid();
      const result = await service.markRead(request.headers, id, input);
      if (!integer(result.readSequence) || result.readSequence < input.throughSequence)
        throw new Error("invalid_read_pointer");
      return reply({ readSequence: result.readSequence });
    } catch (error) {
      if (error instanceof MessagingAccessError)
        return reply({ code: error.code, ...error.detail }, error.status);
      if (error instanceof AccountAccessError || error instanceof ModerationError)
        return reply({ code: error.code }, error.status);
      return reply({ code: "MESSAGING_UNAVAILABLE" }, 503);
    }
  };
}
export async function handleMessagingRequest(request: Request) {
  try {
    const configuration = readAuthConfiguration();
    if (!configuration) return reply({ code: "MESSAGING_UNAVAILABLE" }, 503);
    const service = getMessagingService();
    if (!service) return reply({ code: "MESSAGING_UNAVAILABLE" }, 503);
    return createMessagingHttpHandler({ service, baseURL: configuration.baseURL })(request);
  } catch {
    return reply({ code: "MESSAGING_UNAVAILABLE" }, 503);
  }
}
