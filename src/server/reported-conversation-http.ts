import { AccountAccessError } from "./auth/accounts";
import { pictureHeaders } from "./messaging-http";
import { getReportedConversations, type ReportedConversations } from "./reported-conversation";

const uuidPattern = "[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const route = new RegExp(
  `^/api/admin/reported-conversations/(${uuidPattern})/images/(${uuidPattern})(/thumb)?$`,
  "i",
);
const noCache = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};
const reply = (code: string, status: number) =>
  Response.json({ code }, { status, headers: noCache });

/**
 * A photograph of a reported conversation, for the administration only:
 *
 * GET /api/admin/reported-conversations/{report}/images/{photograph}[/thumb]
 *
 * The address names the report, not the conversation, so there is nothing to guess a way in
 * with: without an open report of that conversation from one of its two people the answer is
 * 404, for a signed-in account that is not the administration 403, for a guest 401. The answer
 * carries the headers of a photograph in a conversation (private, never stored, never indexed,
 * never run or framed).
 */
export function createReportedConversationImageHandler(
  service: () => Pick<ReportedConversations, "image"> | null,
) {
  return async (request: Request): Promise<Response> => {
    try {
      if (request.method !== "GET") return reply("METHOD_NOT_ALLOWED", 405);
      if (request.url.length > 2048) return reply("NOT_FOUND", 404);
      const url = new URL(request.url),
        match = route.exec(url.pathname);
      if (!match || url.searchParams.size) return reply("NOT_FOUND", 404);
      const reports = service();
      if (!reports) return reply("ACCOUNT_UNAVAILABLE", 503);
      const stored = await reports.image(
        request.headers,
        match[1] as string,
        match[2] as string,
        match[3] ? "thumb" : "full",
      );
      return new Response(new Uint8Array(stored.bytes), {
        status: 200,
        headers: { ...pictureHeaders, "Content-Type": stored.mime },
      });
    } catch (error) {
      if (error instanceof AccountAccessError) return reply(error.code, error.status);
      return reply("ACCOUNT_UNAVAILABLE", 503);
    }
  };
}

export const handleReportedConversationImage =
  createReportedConversationImageHandler(getReportedConversations);
