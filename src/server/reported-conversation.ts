import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
/** How many messages one page of the administration's read holds. */
export const reportedConversationPage = 100;

export type ReportedMessage = {
  id: string;
  sequence: number;
  body: string;
  createdAt: string;
  /** Which of the two people sent it: the one who reported, or the other. */
  from: "reporter" | "other";
  image?: { id: string; width: number; height: number };
};
export type ReportedConversation = {
  requestId: string;
  /** What the person wrote in the report, and when. */
  details: string;
  reportedAt: string;
  /** Whether the report has been marked as handled; it is read either way. */
  resolved: boolean;
  kind: "person" | "business";
  /** The business the conversation is with, when it is one. */
  business: string | null;
  reporter: { name: string; email: string };
  /** The other person. No address: she did not write to the administration. */
  other: { name: string };
  items: ReportedMessage[];
  /** The sequence to ask older messages before; null when these are the oldest. */
  older: number | null;
};

type Found = {
  thread_id: string;
  details: string;
  reported_at: Date | string;
  resolved: boolean;
  kind: "person" | "business";
  business: string | null;
  actor_id: string;
  reporter_name: string;
  reporter_email: string;
  other_name: string;
};
/**
 * The one door: a report of a conversation, sent by one of its two people, for as long as the
 * report exists: handled or not (the owner, 2026-12-12: "neka ostane dok ja ne obrišem"), until
 * the administration deletes it. Whatever else the id names (another kind of report, a deleted
 * one, a report whose conversation is gone, a guess) is the same "not found".
 */
const reported = `FROM support_request r
  JOIN message_thread t ON t.id::text=lower(r.reference)
    AND r.actor_id IN (t.left_user_id,t.right_user_id)
  JOIN auth_user reporter ON reporter.id=r.actor_id
  JOIN auth_user peer ON peer.id=CASE WHEN t.left_user_id=r.actor_id THEN t.right_user_id ELSE t.left_user_id END
  LEFT JOIN directory_business b ON b.id=t.business_id
  WHERE r.id=$1 AND r.subject='conversation'`;

function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}
const iso = (value: Date | string) => new Date(value).toISOString();

/**
 * A reported conversation as the administration reads it (the owner's decision of 2026-12-12).
 *
 * It is reached only through the report: the address carries the report's id, never the
 * conversation's, and the server looks the conversation up from the report each time. The read
 * touches nothing of the conversation: no row of `message_thread_member` (so "Pročitano" and the
 * counts of unread stay as they were), no notice, no activity. Nothing here writes a message or
 * deletes one. Every opening is written to `reported_conversation_view` (migration 0098).
 */
export function createReportedConversations(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  async function find(client: PoolClient, requestId: string) {
    const row = (
      await client.query<Found>(
        `SELECT t.id AS thread_id,r.details,r.created_at AS reported_at,
           r.resolved_at IS NOT NULL AS resolved,t.kind,b.title AS business,
           r.actor_id,reporter.name AS reporter_name,reporter.email AS reporter_email,
           peer.name AS other_name ${reported}`,
        [requestId],
      )
    ).rows[0];
    if (!row) fail(404, "REPORTED_CONVERSATION_NOT_FOUND");
    return row;
  }
  return {
    /**
     * Deletes a report of a conversation, handled or not; with it the administration's way into
     * that conversation is gone. The record of openings stays as it is. Deleting a report that is
     * already gone changes nothing, so a repeated press is no error.
     */
    async remove(headers: Headers, inputId: unknown): Promise<void> {
      if (typeof inputId !== "string" || !uuid.test(inputId)) fail(400, "INVALID_REQUEST");
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, current, true);
        const other = await client.query(
          "SELECT 1 FROM support_request WHERE id=$1 AND subject<>'conversation'",
          [inputId.toLowerCase()],
        );
        if (other.rowCount) fail(409, "REQUEST_CHANGED");
        await client.query("DELETE FROM support_request WHERE id=$1 AND subject='conversation'", [
          inputId.toLowerCase(),
        ]);
      });
    },
    async read(
      headers: Headers,
      inputId: unknown,
      before?: unknown,
    ): Promise<ReportedConversation> {
      if (typeof inputId !== "string" || !uuid.test(inputId))
        fail(404, "REPORTED_CONVERSATION_NOT_FOUND");
      if (
        before !== undefined &&
        !(Number.isInteger(before) && (before as number) >= 1 && (before as number) <= 2147483647)
      )
        fail(400, "INVALID_REQUEST");
      const requestId = inputId.toLowerCase();
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        // The same authority as the queue of requests: the administration, and nobody else.
        const operator = await access.authority(client, current, true);
        const found = await find(client, requestId);
        const rows = (
          await client.query<{
            id: string;
            sequence: number;
            body: string;
            createdAt: Date | string;
            mine: boolean;
            imageId: string | null;
            imageWidth: number | null;
            imageHeight: number | null;
          }>(
            `SELECT m.id,m.sequence,m.body,m.created_at AS "createdAt",m.sender_user_id=$2 AS mine,
               picture.id AS "imageId",picture.width AS "imageWidth",picture.height AS "imageHeight"
             FROM message_message m LEFT JOIN message_image picture ON picture.message_id=m.id
             WHERE m.thread_id=$1 AND ($3::integer IS NULL OR m.sequence<$3)
             ORDER BY m.sequence DESC LIMIT ${reportedConversationPage + 1}`,
            [found.thread_id, found.actor_id, before ?? null],
          )
        ).rows;
        const page = rows.slice(0, reportedConversationPage).reverse();
        await client.query(
          "INSERT INTO reported_conversation_view(id,request_id,thread_id,operator_user_id) VALUES($1,$2,$3,$4)",
          [randomUUID(), requestId, found.thread_id, operator.id],
        );
        return {
          requestId,
          details: found.details,
          reportedAt: iso(found.reported_at),
          resolved: found.resolved,
          kind: found.kind,
          business: found.business,
          reporter: { name: found.reporter_name, email: found.reporter_email },
          other: { name: found.other_name },
          items: page.map((row) => ({
            id: row.id,
            sequence: row.sequence,
            body: row.body,
            createdAt: iso(row.createdAt),
            from: row.mine ? ("reporter" as const) : ("other" as const),
            ...(row.imageId && row.imageWidth && row.imageHeight
              ? { image: { id: row.imageId, width: row.imageWidth, height: row.imageHeight } }
              : {}),
          })),
          older: rows.length > reportedConversationPage && page[0] ? page[0].sequence : null,
        };
      });
    },
    /**
     * A photograph of the reported conversation, by the report and the photograph's own id. It is
     * answered only while the report exists and only when the photograph went with a message of
     * that conversation; the opening of the conversation itself is what the record keeps.
     */
    async image(
      headers: Headers,
      inputId: unknown,
      inputImageId: unknown,
      size: "full" | "thumb",
    ): Promise<{ bytes: Buffer; mime: "image/webp" }> {
      if (
        typeof inputId !== "string" ||
        !uuid.test(inputId) ||
        typeof inputImageId !== "string" ||
        !uuid.test(inputImageId)
      )
        fail(404, "REPORTED_CONVERSATION_NOT_FOUND");
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, current, true, "read");
        const row = (
          await client.query<{ bytes: Buffer }>(
            `SELECT ${size === "thumb" ? "picture.thumb" : "picture.bytes"} AS bytes
             FROM message_image picture
             JOIN message_message m ON m.id=picture.message_id AND m.thread_id=picture.thread_id
             WHERE picture.id=$2 AND picture.mime='image/webp'
               AND picture.thread_id=(SELECT t.id ${reported})`,
            [inputId.toLowerCase(), inputImageId.toLowerCase()],
          )
        ).rows[0];
        if (!row) fail(404, "REPORTED_CONVERSATION_NOT_FOUND");
        return { bytes: row.bytes, mime: "image/webp" };
      });
    },
  };
}
export type ReportedConversations = ReturnType<typeof createReportedConversations>;

export function getReportedConversations(): ReportedConversations | null {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createReportedConversations(auth, pool) : null;
}
