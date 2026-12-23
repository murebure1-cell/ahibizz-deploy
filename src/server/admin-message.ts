import { createHash } from "node:crypto";
import { adminMessageLimit } from "../lib/admin-messages";
import { normalizeMessageBody } from "../lib/messaging";
import { readAccountJson } from "./account-http";
import { readAuthConfiguration } from "./auth";
import { AccountAccessError, getAccountService } from "./auth/accounts";
import { getMessagingService, MessagingAccessError, type MessagingService } from "./messaging";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A second, stable key for the send step, so a retried request is one message, not two. */
export function sendKey(requestId: string): string {
  const hex = createHash("sha256")
    .update(`admin-message:send:${requestId.toLowerCase()}`)
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((Number.parseInt(hex[16] ?? "0", 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** To a business, into the conversation with it, or to a member who has none published. */
export type AdminMessageInput = {
  target: { kind: "business" | "person"; targetId: string };
  body: string;
  requestId: string;
};
export function readAdminMessageInput(value: unknown): AdminMessageInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const { businessId, memberId, requestId } = row;
  if (Object.keys(row).length !== 3 || typeof requestId !== "string" || !uuid.test(requestId))
    return null;
  const target =
    typeof businessId === "string" && uuid.test(businessId)
      ? { kind: "business" as const, targetId: businessId.toLowerCase() }
      : typeof memberId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(memberId)
        ? { kind: "person" as const, targetId: memberId }
        : null;
  if (!target) return null;
  try {
    const body = normalizeMessageBody(row.body);
    if (!body || body.length > adminMessageLimit) return null;
    return { target, body, requestId: requestId.toLowerCase() };
  } catch {
    return null;
  }
}

type Accounts = {
  /** Owner-only; refuses a business that is not published and a member who is not there. */
  adminMessageTarget(headers: Headers, target: AdminMessageInput["target"]): Promise<void>;
};
type Messaging = Pick<MessagingService, "open" | "send">;

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}

/**
 * POST /api/admin/messages: one prepared message the administrator reviewed and chose to send.
 * It goes through the ordinary messaging service as the administration account, into the
 * conversation with the business or the person, so blocks and contact rules apply and the owner
 * gets the usual entry in Obavijesti. Nothing is sent by e-mail and nothing is sent without this request.
 */
export function createAdminMessageHandler({
  accounts,
  messaging,
  baseURL,
}: {
  accounts: Accounts;
  messaging: Messaging;
  baseURL: string;
}) {
  const origin = new URL(baseURL).origin;
  return async (request: Request): Promise<Response> => {
    try {
      const url = new URL(request.url);
      if (url.pathname !== "/api/admin/messages" || url.search)
        return reply({ code: "NOT_FOUND" }, 404);
      if (request.method !== "POST") return reply({ code: "NOT_FOUND" }, 404);
      if (request.headers.get("origin") !== origin) return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const input = readAdminMessageInput(await readAccountJson(request));
      if (!input) return reply({ code: "INVALID_MESSAGE" }, 400);
      // The owner check and the check of the target come first; only then is anything written.
      await accounts.adminMessageTarget(request.headers, input.target);
      const opened = await messaging.open(request.headers, input.target, input.requestId);
      const sent = await messaging.send(
        request.headers,
        opened.threadId,
        { body: input.body },
        sendKey(input.requestId),
      );
      return reply({ threadId: sent.threadId, messageId: sent.messageId });
    } catch (error) {
      if (error instanceof AccountAccessError || error instanceof MessagingAccessError)
        return reply({ code: error.code }, error.status);
      return reply({ code: "MESSAGE_UNAVAILABLE" }, 503);
    }
  };
}

export async function handleAdminMessageRequest(request: Request) {
  try {
    const configuration = readAuthConfiguration(),
      accounts = getAccountService(),
      messaging = getMessagingService();
    if (!configuration || !accounts || !messaging)
      return reply({ code: "MESSAGE_UNAVAILABLE" }, 503);
    return createAdminMessageHandler({ accounts, messaging, baseURL: configuration.baseURL })(
      request,
    );
  } catch {
    return reply({ code: "MESSAGE_UNAVAILABLE" }, 503);
  }
}
