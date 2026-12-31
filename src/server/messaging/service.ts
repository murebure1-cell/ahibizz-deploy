import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type {
  ChatConversation,
  ChatMessage,
  ChatMessageKind,
  ChatReceipt,
  ChatThread,
  ChatThreadPage,
  MessageRequestStatus,
} from "../../lib/messaging";
import { voiceMessageBody } from "../../lib/messaging";
import { contactBlocked, writePeopleBlock } from "../account-blocks";
import {
  AccountAccessError,
  createAccountAccess,
  lockAccounts,
  type SignedSession,
} from "../auth/accounts";
import { countAttempt } from "../auth/attempt-limit";
import {
  type AuthService,
  type CurrentAuthUser,
  getAuthDatabasePool,
  getAuthService,
} from "../auth/service";
import { normalizeRasterImage, RasterImageError } from "../media/normalize-image";
import { messageNoticeDelayMinutes, queueNotice, retireReadMessageNotice } from "../notice-mail";
import { inTransaction } from "../transaction";
import { requestCoolingDown } from "./request-cooldown";
import {
  blockInput,
  fail,
  listInput,
  MessagingAccessError,
  object,
  openInput,
  personId,
  readInput,
  readMarkInput,
  sendInput,
  uuid,
  voiceInput,
  voiceMime,
} from "./validation";

type ThreadRow = {
  id: string;
  kind: "person" | "business";
  left_user_id: string;
  right_user_id: string;
  business_id: string | null;
  latest_sequence: number;
};
type BusinessRow = { id: string; owner_user_id: string; status: string; title: string };
type Context = {
  actor: CurrentAuthUser;
  peer: CurrentAuthUser | undefined;
  thread: ThreadRow;
  business: BusinessRow | null;
};
function available(user: CurrentAuthUser | undefined): boolean {
  return Boolean(
    user &&
      user.approval === "approved" &&
      user.emailVerified &&
      (user.role === "member" || user.role === "owner"),
  );
}
async function safe<T>(body: () => Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    if (error instanceof MessagingAccessError) throw error;
    if (error instanceof AccountAccessError)
      throw new MessagingAccessError(error.status, error.code);
    throw new MessagingAccessError(503, "MESSAGING_UNAVAILABLE");
  }
}
const transaction = <T>(pool: Pool, body: (client: PoolClient) => Promise<T>): Promise<T> =>
  safe(() => inTransaction(pool, body));
/** The conversation and its two sides. Reading it shares every lock, so nobody waits for a reader. */
async function context(
  client: PoolClient,
  signed: SignedSession,
  id: string,
  lock: "read" | "write" = "write",
): Promise<Context> {
  const clause = lock === "read" ? "FOR SHARE" : "FOR UPDATE";
  const hint = (
    await client.query<ThreadRow>(
      "SELECT id,kind,left_user_id,right_user_id,business_id,latest_sequence FROM message_thread WHERE id=$1 AND $2 IN (left_user_id,right_user_id)",
      [id, signed.userId],
    )
  ).rows[0];
  const { actor, users } = await lockAccounts(
    client,
    signed,
    hint ? [hint.left_user_id, hint.right_user_id] : [],
    lock,
  );
  if (!hint) fail(404, "THREAD_NOT_FOUND");
  const business = hint.business_id
    ? ((
        await client.query<BusinessRow>(
          `SELECT id,owner_user_id, status,title FROM directory_business b WHERE id=$1 ${clause}`,
          [hint.business_id],
        )
      ).rows[0] ?? null)
    : null;
  if (hint.kind === "business" && (!business || business.owner_user_id !== hint.right_user_id))
    fail(404, "THREAD_NOT_FOUND");
  const thread = (
    await client.query<ThreadRow>(
      `SELECT id,kind,left_user_id,right_user_id,business_id,latest_sequence FROM message_thread WHERE id=$1 ${clause}`,
      [id],
    )
  ).rows[0];
  if (!thread || ![thread.left_user_id, thread.right_user_id].includes(actor.id))
    fail(404, "THREAD_NOT_FOUND");
  return { actor, peer: users.find((u) => u.id !== actor.id), thread, business };
}

// Only participants reach this projection. Names do not imply public profile visibility.
// Use the same thread title in search so a business owner hidden behind the brand
// cannot be identified by testing private names against a customer conversation.
const threadTitle =
  "CASE WHEN t.kind='business' THEN CASE WHEN t.left_user_id=$1 THEN b.title ELSE b.title||' · '||left(peer.name,128) END ELSE peer.name END";
const unreadMessages =
  "FROM message_message unread WHERE unread.thread_id=t.id AND unread.sequence>own.read_sequence AND unread.sender_user_id<>$1";
function searchText(expression: string) {
  return `lower(translate(normalize(${expression}, NFC),'ČĆŠŽĐ','čćšžđ'))`;
}
// Everything that decides sending except the peer's own choice of who may write to her.
const reachable = `(peer.approval='approved' AND peer."emailVerified"=true AND peer.role IN ('member','owner')
   AND (t.kind='person' OR b.status='published')
   AND NOT (t.kind='business' AND (own.blocked OR theirs.blocked))
   AND NOT COALESCE(own_block.blocked,false) AND NOT COALESCE(peer_block.blocked,false))`;
// "Ko ti može pisati" covers personal conversations only; a business is written to as before.
const admitted = "(t.kind<>'person' OR message_contact_allowed($1,peer.id))";
const columns = `t.id,t.kind,
 CASE WHEN t.kind='business' AND t.right_user_id=$1 THEN 'business' ELSE 'personal' END AS inbox,
 ${threadTitle} AS title,
 CASE WHEN t.kind='business' THEN t.business_id::text ELSE peer.id END AS "targetId",
 (${reachable} AND ${admitted}) AS "canSend",
 (CASE WHEN ${reachable} AND NOT ${admitted} THEN
   CASE WHEN (SELECT choice.message_policy FROM auth_account_preferences choice WHERE choice.user_id=peer.id)='nobody' THEN 'closed'
        WHEN EXISTS (SELECT 1 FROM message_permission asked WHERE asked.owner_id=peer.id AND asked.sender_id=$1 AND asked.status='requested') THEN 'requested'
        ELSE 'request' END
  END) AS contact,
 (CASE WHEN t.kind='person' THEN COALESCE(own_block.blocked,false) ELSE own.blocked END) AS "blockedByMe",
 ((t.kind='business' AND (own.blocked OR theirs.blocked)) OR COALESCE(own_block.blocked,false) OR COALESCE(peer_block.blocked,false)) AS blocked,
 t.latest_sequence AS "latestSequence",own.read_sequence AS "readSequence",
 (SELECT count(*)::integer ${unreadMessages}) AS "unreadCount",
 (SELECT jsonb_build_object('body',left(last.body,200),'createdAt',to_char(last.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
   'kind',CASE WHEN last.kind='image' AND last.body='' THEN 'image' WHEN last.kind IN ('booking','audio') AND last.body<>'[Poruka obrisana]' THEN last.kind ELSE 'text' END)
  FROM message_message last WHERE last.thread_id=t.id AND last.sequence>COALESCE(own.cleared_sequence,0) ORDER BY last.sequence DESC LIMIT 1) AS "lastMessage",
 -- Whose picture heads the row: the business's logo for its customer, else the other person's
 -- photo, told only while her profile is public.
 (CASE WHEN t.kind='business' AND t.left_user_id=$1 THEN jsonb_build_object('kind','business','businessId',t.business_id,
    'logoVersion',(SELECT logo.version FROM directory_business_image logo WHERE logo.business_id=t.business_id AND logo.kind='logo' ORDER BY logo.slot LIMIT 1))
  ELSE jsonb_build_object('kind','person','personId',peer.id,
    'photoVersion',(SELECT photo.version FROM personal_profile_image photo JOIN personal_profile shown ON shown.user_id=photo.user_id AND shown.is_public
      WHERE photo.user_id=peer.id AND photo.kind='photo')) END) AS image`;
/** The last message a participant removed from her side of the conversation $1 (migration 0127); 0 when she never did. */
const clearedBy = (user: string) =>
  `COALESCE((SELECT gone.cleared_sequence FROM message_thread_member gone WHERE gone.thread_id=$1 AND gone.user_id=${user}),0)`;
// One message as a participant ($2) reads it. A picture or a sound that erasure took and a card whose
// appointment is gone read as a plain line.
const messageRows = `SELECT m.id,m.sequence,m.body,m.created_at AS "createdAt",CASE WHEN m.sender_user_id=$2 THEN 'me' ELSE 'peer' END AS "from",
 CASE WHEN m.kind='image' AND p.message_id IS NOT NULL THEN 'image'
      WHEN v.message_id IS NOT NULL THEN 'audio'
      WHEN m.kind='booking' AND e.id IS NOT NULL AND m.body<>'[Poruka obrisana]' THEN 'booking' ELSE 'text' END AS kind,
 v.duration_ms AS "durationMs",v.levels,p.width,p.height,e.id AS "entryId",e.starts_at AS "startsAt",e.ends_at AS "endsAt",e.timezone,e.service_name AS "serviceName",e.status
 FROM message_message m LEFT JOIN message_picture p ON p.message_id=m.id LEFT JOIN message_voice v ON v.message_id=m.id LEFT JOIN booking_entry e ON e.id=m.booking_entry_id
 WHERE m.thread_id=$1 AND m.sequence>${clearedBy("$2")}`;
type MessageRow = {
  id: string;
  sequence: number;
  body: string;
  createdAt: Date | string;
  from: "me" | "peer";
  kind: ChatMessageKind;
  durationMs: number | null;
  levels: string | null;
  width: number | null;
  height: number | null;
  entryId: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  timezone: string | null;
  serviceName: string | null;
  status: NonNullable<ChatMessage["booking"]>["status"] | null;
};
function message(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    sequence: row.sequence,
    body: row.body,
    createdAt: iso(row.createdAt),
    from: row.from,
    kind: row.kind,
    ...(row.kind === "image"
      ? { image: { width: row.width as number, height: row.height as number } }
      : {}),
    ...(row.kind === "audio"
      ? { voice: { durationMs: row.durationMs as number, levels: row.levels as string } }
      : {}),
    ...(row.kind === "booking"
      ? {
          booking: {
            entryId: row.entryId as string,
            startsAt: iso(row.startsAt as Date),
            endsAt: iso(row.endsAt as Date),
            timezone: row.timezone as string,
            serviceName: row.serviceName as string,
            status: row.status as NonNullable<ChatMessage["booking"]>["status"],
          },
        }
      : {}),
  };
}
/** What "+" in a conversation sends: stored like a review's photo, WebP up to 1600 × 1200. */
const pictureSize = { width: 1600, height: 1200, fit: "inside", withoutEnlargement: true } as const;
export const dailyPictureLimit = 20;
export const dailyVoiceLimit = 100;
/** The fixed line of the card the server writes when an appointment is confirmed. */
export const bookingMessageBody = "Termin potvrđen";
/** What stands in place of a deleted message; the database allows no other change of one. */
export const deletedMessageBody = "[Poruka obrisana]";
type Picture = { bytes: Buffer; width: number; height: number };
type Voice = {
  bytes: Buffer;
  mime: "audio/mp4" | "audio/webm";
  durationMs: number;
  levels: string;
};
const joins = `JOIN auth_user peer ON peer.id=CASE WHEN t.left_user_id=$1 THEN t.right_user_id ELSE t.left_user_id END
 JOIN message_thread_member own ON own.thread_id=t.id AND own.user_id=$1
 JOIN message_thread_member theirs ON theirs.thread_id=t.id AND theirs.user_id=peer.id
 LEFT JOIN people_block own_block ON own_block.actor_id=$1 AND own_block.target_id=peer.id
 LEFT JOIN people_block peer_block ON peer_block.actor_id=peer.id AND peer_block.target_id=$1
 LEFT JOIN directory_business b ON b.id=t.business_id`;
const visible = `$1 IN (t.left_user_id,t.right_user_id) AND (t.kind='person' OR b.owner_user_id=t.right_user_id)`;
function bounded(value: string, maximum: number): string {
  let output = "";
  for (const character of value) {
    if (output.length + character.length > maximum) break;
    output += character;
  }
  return output;
}
function title(value: string): string {
  const plain = Array.from(value, (char) => {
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
  return bounded(plain, 256) || "Korisnik";
}
function project(row: ChatThread): ChatThread {
  return {
    id: row.id,
    kind: row.kind,
    inbox: row.inbox,
    title: title(row.title),
    targetId: row.targetId,
    canSend: row.canSend,
    blockedByMe: row.blockedByMe,
    blocked: row.blocked,
    latestSequence: row.latestSequence,
    readSequence: row.readSequence,
    unreadCount: row.unreadCount,
    lastMessage: row.lastMessage
      ? {
          body: bounded(row.lastMessage.body, 200),
          createdAt: row.lastMessage.createdAt,
          kind: row.lastMessage.kind,
        }
      : null,
    image: row.image,
    // Absent unless the peer's choice closes the conversation, so older clients read the row as before.
    ...(row.contact ? { contact: row.contact } : {}),
  };
}
/** The peer's choice refuses with its own code, so the sender is shown the way in, not a dead end. */
function refuseContact(contact: ChatThread["contact"]) {
  if (contact)
    fail(409, contact === "closed" ? "MESSAGE_NOT_ACCEPTED" : "MESSAGE_REQUEST_REQUIRED");
}
/** Null when `sender` may write to `recipient`; otherwise the recipient's own choice. */
async function contactPolicy(
  client: PoolClient,
  sender: string,
  recipient: string,
): Promise<"allowed" | "nobody" | null> {
  const row = (
    await client.query<{ allowed: boolean; policy: "everyone" | "allowed" | "nobody" | null }>(
      "SELECT message_contact_allowed($1,$2) AS allowed,(SELECT message_policy FROM auth_account_preferences WHERE user_id=$2) AS policy",
      [sender, recipient],
    )
  ).rows[0];
  if (!row) fail(503, "MESSAGING_UNAVAILABLE");
  if (row.allowed) return null;
  return row.policy === "nobody" ? "nobody" : "allowed";
}
async function threadView(client: PoolClient, actorId: string, id: string): Promise<ChatThread> {
  const row = (
    await client.query<ChatThread>(
      `SELECT ${columns} FROM message_thread t ${joins} WHERE ${visible} AND t.id=$2`,
      [actorId, id],
    )
  ).rows[0];
  if (!row) fail(404, "THREAD_NOT_FOUND");
  return project(row);
}
function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
async function receipt(
  client: PoolClient,
  actor: string,
  key: string,
  intent: string,
): Promise<ChatReceipt | null> {
  const prior = (
    await client.query<ChatReceipt & { fingerprint: string }>(
      'SELECT fingerprint,result_thread_id AS "threadId",result_message_id AS "messageId",result_sequence AS sequence FROM message_command WHERE actor_user_id=$1 AND request_id=$2',
      [actor, key],
    )
  ).rows[0];
  if (!prior) return null;
  if (prior.fingerprint !== intent) fail(409, "IDEMPOTENCY_CONFLICT");
  return { threadId: prior.threadId, messageId: prior.messageId, sequence: prior.sequence };
}
async function record(
  client: PoolClient,
  actor: string,
  key: string,
  operation: "open" | "send" | "block",
  intent: string,
  result: ChatReceipt,
): Promise<ChatReceipt> {
  await rate(client, actor, "command");
  await client.query(
    "INSERT INTO message_command(actor_user_id,request_id,operation,fingerprint,result_thread_id,result_message_id,result_sequence) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [actor, key, operation, intent, result.threadId, result.messageId, result.sequence],
  );
  return result;
}
async function rate(
  client: PoolClient,
  actor: string,
  operation: "open" | "send" | "block" | "command",
) {
  const query =
    operation === "open"
      ? "SELECT count(*)::integer AS n FROM message_thread WHERE created_by_user_id=$1 AND created_at>clock_timestamp()-interval '1 hour'"
      : operation === "send"
        ? "SELECT count(*)::integer AS n FROM message_message WHERE sender_user_id=$1 AND created_at>clock_timestamp()-interval '1 minute'"
        : operation === "block"
          ? "SELECT count(*)::integer AS n FROM message_command WHERE actor_user_id=$1 AND operation='block' AND created_at>clock_timestamp()-interval '1 minute'"
          : "SELECT count(*)::integer AS n FROM message_command WHERE actor_user_id=$1 AND created_at>clock_timestamp()-interval '1 minute'";
  const n = (await client.query<{ n: number }>(query, [actor])).rows[0]?.n;
  if (
    n === undefined ||
    n >= (operation === "open" ? 20 : operation === "send" ? 60 : operation === "block" ? 30 : 240)
  )
    fail(429, "MESSAGING_RATE_LIMIT");
}
function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

export function createMessagingService({ auth, pool }: { auth: AuthService; pool: Pool }) {
  const access = createAccountAccess(auth);
  const session = (headers: Headers) => safe(() => access.session(headers));
  /**
   * Bounds how often one account is told another person's choice of who may write, so the
   * choices of many people cannot be read off in a row. Counted on the pool, outside the
   * transaction: a refusal rolls its transaction back and would take the count with it.
   */
  async function contactAnswer(actor: string) {
    const attempt = await safe(() =>
      countAttempt(pool, `message-contact:${actor}`, { windowSeconds: 60, max: 60 }),
    );
    if (!attempt.allowed) fail(429, "MESSAGING_RATE_LIMIT");
  }
  function opened(
    signed: SignedSession,
    value: ReturnType<typeof openInput>,
    requestId: string,
    intent: string,
  ): Promise<ChatReceipt> {
    return transaction(pool, async (client) => {
      const hint =
        value.kind === "business"
          ? (
              await client.query<BusinessRow>(
                "SELECT id,owner_user_id, status,title FROM directory_business b WHERE id=$1",
                [value.targetId],
              )
            ).rows[0]
          : null;
      if (value.kind === "business" && !hint) fail(404, "BUSINESS_NOT_FOUND");
      const targetId = hint?.owner_user_id ?? value.targetId;
      const { actor, users } = await lockAccounts(client, signed, [targetId]);
      if (actor.id === targetId) fail(400, "SELF_MESSAGE_NOT_ALLOWED");
      const target = users.find((user) => user.id === targetId);
      if (!target) fail(404, value.kind === "person" ? "PERSON_NOT_FOUND" : "BUSINESS_NOT_FOUND");
      const business = hint
        ? ((
            await client.query<BusinessRow>(
              "SELECT id,owner_user_id, status,title FROM directory_business b WHERE id=$1 FOR UPDATE",
              [hint.id],
            )
          ).rows[0] ?? null)
        : null;
      if (hint && (!business || business.owner_user_id !== targetId))
        fail(404, "BUSINESS_NOT_FOUND");
      const prior = await receipt(client, actor.id, requestId, intent);
      if (prior) {
        await threadView(client, actor.id, prior.threadId);
        return prior;
      }
      const ids = [actor.id, targetId].sort(),
        left = value.kind === "person" ? ids[0] : actor.id,
        right = value.kind === "person" ? ids[1] : targetId;
      const existing = (
        await client.query<{ id: string }>(
          `SELECT id FROM message_thread WHERE kind=$1 AND left_user_id=$2 AND right_user_id=$3 AND business_id IS NOT DISTINCT FROM $4::uuid FOR UPDATE`,
          [value.kind, left, right, business?.id ?? null],
        )
      ).rows[0];
      let id = existing?.id;
      if (!id) {
        if (await contactBlocked(client, actor.id, targetId)) fail(409, "MESSAGING_BLOCKED");
        if (!available(target))
          fail(404, value.kind === "person" ? "PERSON_NOT_FOUND" : "BUSINESS_NOT_FOUND");
        if (value.kind === "person") {
          const visibleTarget = await client.query(
            "SELECT user_id FROM personal_profile WHERE user_id=$1 AND is_public=true FOR SHARE",
            [targetId],
          );
          if (!visibleTarget.rowCount) fail(404, "PERSON_NOT_FOUND");
          // Her choice of who may write comes last, so it is told only to someone who could
          // otherwise have written. No conversation is created.
          const policy = await contactPolicy(client, actor.id, targetId);
          if (policy) {
            // Her profile is public, so her name may head the screen that offers the request;
            // a request already waiting is told, so it is not offered a second time.
            const waiting =
              policy === "allowed" &&
              (
                await client.query(
                  "SELECT 1 FROM message_permission WHERE owner_id=$1 AND sender_id=$2 AND status='requested'",
                  [targetId, actor.id],
                )
              ).rowCount;
            throw new MessagingAccessError(
              409,
              policy === "nobody" ? "MESSAGE_NOT_ACCEPTED" : "MESSAGE_REQUEST_REQUIRED",
              { name: title(target.name), ...(waiting ? { requested: true as const } : {}) },
            );
          }
        } else if (business?.status !== "published") fail(404, "BUSINESS_NOT_FOUND");
        await rate(client, actor.id, "open");
        id = randomUUID();
        await client.query(
          "INSERT INTO message_thread(id,kind,left_user_id,right_user_id,business_id,created_by_user_id) VALUES($1,$2,$3,$4,$5,$6)",
          [id, value.kind, left, right, business?.id ?? null, actor.id],
        );
        await client.query(
          "INSERT INTO message_thread_member(thread_id,user_id) VALUES($1,$2),($1,$3)",
          [id, left, right],
        );
      }
      return record(client, actor.id, requestId, "open", intent, {
        threadId: id,
        messageId: null,
        sequence: null,
      });
    });
  }
  /** One message, text, a picture or a voice message, past every guard a send has; a known key returns its receipt. */
  async function posted(
    client: PoolClient,
    signed: SignedSession,
    id: string,
    requestId: string,
    intent: string,
    content: string | Picture | Voice,
  ): Promise<{ receipt: ChatReceipt; created: boolean }> {
    const { actor, thread } = await context(client, signed, id),
      prior = await receipt(client, actor.id, requestId, intent);
    if (prior) return { receipt: prior, created: false };
    const view = await threadView(client, actor.id, id);
    if (view.blocked) fail(409, "MESSAGING_BLOCKED");
    refuseContact(view.contact);
    if (!view.canSend) fail(409, "CONVERSATION_UNAVAILABLE");
    if (thread.latest_sequence >= 2147483646) fail(409, "MESSAGE_SEQUENCE_EXHAUSTED");
    typingUntil.delete(`${id}:${actor.id}`);
    await rate(client, actor.id, "send");
    const kind = typeof content === "string" ? "text" : "durationMs" in content ? "audio" : "image";
    if (kind !== "text") {
      const today = (
        await client.query<{ n: number }>(
          "SELECT count(*)::integer AS n FROM message_message WHERE sender_user_id=$1 AND kind=$2 AND created_at>clock_timestamp()-interval '1 day'",
          [actor.id, kind],
        )
      ).rows[0]?.n;
      if (today === undefined || today >= (kind === "audio" ? dailyVoiceLimit : dailyPictureLimit))
        fail(429, "MESSAGING_RATE_LIMIT");
    }
    const next = (
      await client.query<{ latest_sequence: number }>(
        "UPDATE message_thread SET latest_sequence=latest_sequence+1,updated_at=clock_timestamp() WHERE id=$1 RETURNING latest_sequence",
        [id],
      )
    ).rows[0];
    if (!next) fail(409, "CONVERSATION_UNAVAILABLE");
    const messageId = randomUUID();
    await client.query(
      "INSERT INTO message_message(id,thread_id,sender_user_id,sequence,body,kind) VALUES($1,$2,$3,$4,$5,$6)",
      [
        messageId,
        id,
        actor.id,
        next.latest_sequence,
        typeof content === "string" ? content : kind === "audio" ? voiceMessageBody : "",
        kind,
      ],
    );
    if (typeof content !== "string" && "durationMs" in content)
      await client.query(
        "INSERT INTO message_voice(message_id,bytes,mime,duration_ms,levels) VALUES($1,$2,$3,$4,$5)",
        [messageId, content.bytes, content.mime, content.durationMs, content.levels],
      );
    else if (typeof content !== "string")
      await client.query(
        "INSERT INTO message_picture(message_id,bytes,width,height) VALUES($1,$2,$3,$4)",
        [messageId, content.bytes, content.width, content.height],
      );
    // "Nova poruka" by e-mail if it is still unread after a while; a conversation already
    // waiting for its mail keeps the one row (migration 0077), and the text never goes.
    await queueNotice(
      client,
      "new-message",
      thread.left_user_id === actor.id ? thread.right_user_id : thread.left_user_id,
      { threadId: id, messageSequence: next.latest_sequence },
      messageNoticeDelayMinutes,
    );
    // Whoever she writes to while she limits who may write is put among the allowed, so the
    // answer can reach her and "Ukloni" on that list stays the whole truth.
    if (thread.kind === "person")
      await client.query(
        `INSERT INTO message_permission(owner_id,sender_id,status)
             SELECT $1::text,$2::text,'allowed' WHERE EXISTS (SELECT 1 FROM auth_account_preferences
               WHERE user_id=$1 AND message_policy IN ('allowed','nobody'))
             ON CONFLICT (owner_id,sender_id) DO UPDATE SET status='allowed',updated_at=clock_timestamp()
             WHERE message_permission.status<>'allowed'`,
        [actor.id, thread.left_user_id === actor.id ? thread.right_user_id : thread.left_user_id],
      );
    return {
      created: true,
      receipt: await record(client, actor.id, requestId, "send", intent, {
        threadId: id,
        messageId,
        sequence: next.latest_sequence,
      }),
    };
  }
  /** Posts a picture or a voice message and reads it back as its sender sees it. */
  function postedMessage(
    signed: SignedSession,
    id: string,
    requestId: string,
    intent: string,
    content: Picture | Voice,
  ): Promise<{ message: ChatMessage; created: boolean }> {
    return transaction(pool, async (client) => {
      const { receipt: sent, created } = await posted(
        client,
        signed,
        id,
        requestId,
        intent,
        content,
      );
      const row = (
        await client.query<MessageRow>(`${messageRows} AND m.id=$3`, [
          id,
          signed.userId,
          sent.messageId,
        ])
      ).rows[0];
      if (!row) fail(404, "MESSAGE_NOT_FOUND");
      return { message: message(row), created };
    });
  }
  return {
    async list(headers: Headers, input: unknown): Promise<ChatThreadPage> {
      const value = listInput(input),
        signed = await session(headers);
      return transaction(pool, async (client) => {
        const { actor } = await lockAccounts(client, signed, [], "read");
        const filter =
          value.inbox === "business"
            ? "t.kind='business' AND t.right_user_id=$1"
            : "(t.kind='person' OR t.left_user_id=$1)";
        const rows = (
          await client.query<ChatThread>(
            `SELECT ${columns} FROM message_thread t ${joins}
             WHERE ${visible} AND (${filter})
               AND (own.cleared_sequence IS NULL OR t.latest_sequence>own.cleared_sequence)
               AND ($3::text='' OR strpos(${searchText(threadTitle)}, ${searchText("$3::text")})>0)
               AND (NOT $4::boolean OR EXISTS (SELECT 1 ${unreadMessages}))
             ORDER BY t.updated_at DESC,t.id LIMIT 31 OFFSET $2`,
            [actor.id, (value.page - 1) * 30, value.q, value.unread],
          )
        ).rows;
        return {
          items: rows.slice(0, 30).map(project),
          page: value.page,
          hasMore: rows.length > 30,
        };
      });
    },
    async open(headers: Headers, input: unknown, key: string): Promise<ChatReceipt> {
      const value = openInput(input),
        requestId = uuid(key),
        intent = fingerprint({ operation: "open", ...value }),
        signed = await session(headers);
      try {
        return await opened(signed, value, requestId, intent);
      } catch (error) {
        // The refusal tells her choice; counted after the rollback, so the count is kept.
        if (
          error instanceof MessagingAccessError &&
          (error.code === "MESSAGE_NOT_ACCEPTED" || error.code === "MESSAGE_REQUEST_REQUIRED")
        )
          await contactAnswer(signed.userId);
        throw error;
      }
    },
    async read(headers: Headers, inputId: string, input: unknown): Promise<ChatConversation> {
      const id = uuid(inputId),
        value = readInput(input),
        signed = await session(headers);
      return transaction(pool, async (client) => {
        const { actor } = await context(client, signed, id, "read"),
          thread = await threadView(client, actor.id, id);
        const rows = (
          await client.query<MessageRow>(
            `${messageRows} AND ($3::integer IS NULL OR m.sequence<$3) ORDER BY m.sequence DESC LIMIT 51`,
            [id, actor.id, value.before ?? null],
          )
        ).rows;
        return {
          thread,
          items: rows.slice(0, 50).reverse().map(message),
          hasMore: rows.length > 50,
        };
      });
    },
    async send(
      headers: Headers,
      inputId: string,
      input: unknown,
      key: string,
    ): Promise<ChatReceipt> {
      const id = uuid(inputId),
        value = sendInput(input),
        requestId = uuid(key),
        intent = fingerprint({ operation: "send", id, ...value }),
        signed = await session(headers);
      return transaction(
        pool,
        async (client) => (await posted(client, signed, id, requestId, intent, value.body)).receipt,
      );
    },
    /**
     * "+" in a conversation: one picture as a message of its own. Everything that stops a text
     * message stops it, with the same codes; the same key returns the same message.
     */
    async sendImage(
      headers: Headers,
      inputId: string,
      bytes: Uint8Array,
      key: string,
    ): Promise<{ message: ChatMessage; created: boolean }> {
      const id = uuid(inputId),
        requestId = uuid(key),
        intent = fingerprint({ operation: "image", id }),
        signed = await session(headers);
      // Decoded only for a side of this conversation; posted() asks again when it writes.
      await transaction(pool, (client) => context(client, signed, id));
      let picture: Picture;
      try {
        picture = await normalizeRasterImage(bytes, pictureSize);
      } catch (error) {
        if (error instanceof RasterImageError) fail(error.status, error.code);
        throw error;
      }
      return postedMessage(signed, id, requestId, intent, picture);
    },
    /**
     * A voice message, stored as the phone recorded it: MP4 (AAC) or WebM (Opus), told by its
     * bytes. Its length and bars are the sender's word; they only draw the message.
     */
    async sendVoice(
      headers: Headers,
      inputId: string,
      bytes: Uint8Array,
      input: unknown,
      key: string,
    ): Promise<{ message: ChatMessage; created: boolean }> {
      const id = uuid(inputId),
        requestId = uuid(key),
        told = voiceInput(input),
        signed = await session(headers),
        mime = voiceMime(bytes);
      if (!mime) fail(400, "MEDIA_INVALID");
      return postedMessage(signed, id, requestId, fingerprint({ operation: "audio", id }), {
        bytes: Buffer.from(bytes),
        mime,
        ...told,
      });
    },
    /** The sound of a message, for the two sides of its conversation only. */
    async voice(
      headers: Headers,
      inputId: string,
      inputMessageId: string,
    ): Promise<{ bytes: Buffer; mime: string }> {
      const id = uuid(inputId),
        messageId = uuid(inputMessageId),
        signed = await session(headers);
      return transaction(pool, async (client) => {
        await context(client, signed, id, "read");
        const row = (
          await client.query<{ bytes: Buffer; mime: string }>(
            `SELECT v.bytes,v.mime FROM message_voice v JOIN message_message m ON m.id=v.message_id WHERE m.thread_id=$1 AND m.id=$2 AND m.sequence>${clearedBy("$3")}`,
            [id, messageId, signed.userId],
          )
        ).rows[0];
        if (!row) fail(404, "MESSAGE_NOT_FOUND");
        return row;
      });
    },
    /** A message's picture, for the two sides of its conversation only. */
    async image(headers: Headers, inputId: string, inputMessageId: string): Promise<Buffer> {
      const id = uuid(inputId),
        messageId = uuid(inputMessageId),
        signed = await session(headers);
      return transaction(pool, async (client) => {
        await context(client, signed, id, "read");
        const row = (
          await client.query<{ bytes: Buffer }>(
            `SELECT p.bytes FROM message_picture p JOIN message_message m ON m.id=p.message_id WHERE m.thread_id=$1 AND m.id=$2 AND m.sequence>${clearedBy("$3")}`,
            [id, messageId, signed.userId],
          )
        ).rows[0];
        if (!row) fail(404, "MESSAGE_NOT_FOUND");
        return row.bytes;
      });
    },
    /**
     * Asks a person who limits her messages for leave to write. It is a row and nothing else:
     * no text, no message, no push and no activity entry.
     */
    async request(headers: Headers, input: unknown): Promise<{ status: MessageRequestStatus }> {
      const targetId = personId(object(input, ["personId"]).personId),
        signed = await session(headers);
      // Every answer here tells her choice, and the route keeps no command row: count them all.
      await contactAnswer(signed.userId);
      return transaction(pool, async (client) => {
        const { actor, users } = await lockAccounts(client, signed, [targetId]);
        if (actor.id === targetId) fail(400, "SELF_MESSAGE_NOT_ALLOWED");
        const target = users.find((user) => user.id === targetId);
        if (!target) fail(404, "PERSON_NOT_FOUND");
        if (await contactBlocked(client, actor.id, targetId)) fail(409, "MESSAGING_BLOCKED");
        if (!available(target)) fail(404, "PERSON_NOT_FOUND");
        // The same people as for a conversation: a public profile, or one we already share.
        const known = await client.query(
          `SELECT 1 FROM personal_profile WHERE user_id=$2 AND is_public=true
           UNION ALL SELECT 1 FROM message_thread WHERE kind='person'
             AND ((left_user_id=$1 AND right_user_id=$2) OR (left_user_id=$2 AND right_user_id=$1)) LIMIT 1`,
          [actor.id, targetId],
        );
        if (!known.rowCount) fail(404, "PERSON_NOT_FOUND");
        const policy = await contactPolicy(client, actor.id, targetId);
        if (!policy) return { status: "allowed" };
        if (policy === "nobody") fail(409, "MESSAGE_NOT_ACCEPTED");
        const asked = await client.query(
          "SELECT 1 FROM message_permission WHERE owner_id=$1 AND sender_id=$2",
          [targetId, actor.id],
        );
        if (asked.rowCount) return { status: "requested" };
        // She declined this sender's last request less than a week ago.
        if (await requestCoolingDown(client, targetId, actor.id))
          fail(429, "MESSAGE_REQUEST_COOLDOWN");
        // Counted apart from the rows: a declined request is deleted and must not free a place.
        const attempt = await countAttempt(client, `message-request:${actor.id}`, {
          windowSeconds: 3600,
          max: 20,
        });
        if (!attempt.allowed) fail(429, "MESSAGING_RATE_LIMIT");
        await client.query(
          "INSERT INTO message_permission(owner_id,sender_id,status) VALUES($1,$2,'requested') ON CONFLICT (owner_id,sender_id) DO NOTHING",
          [targetId, actor.id],
        );
        return { status: "requested" };
      });
    },
    async markRead(
      headers: Headers,
      inputId: string,
      input: unknown,
    ): Promise<{ readSequence: number }> {
      const id = uuid(inputId),
        value = readMarkInput(input),
        signed = await session(headers);
      return transaction(pool, async (client) => {
        const { actor, thread } = await context(client, signed, id);
        if (value.throughSequence > thread.latest_sequence) fail(400, "INVALID_MESSAGING_INPUT");
        const state = (
          await client.query<{ readSequence: number }>(
            'UPDATE message_thread_member SET read_sequence=greatest(read_sequence,$3),updated_at=clock_timestamp() WHERE thread_id=$1 AND user_id=$2 RETURNING read_sequence AS "readSequence"',
            [id, actor.id, value.throughSequence],
          )
        ).rows[0];
        if (!state) fail(404, "THREAD_NOT_FOUND");
        await retireReadMessageNotice(client, actor.id, id, state.readSequence);
        return { readSequence: state.readSequence };
      });
    },
    /** "Obriši razgovor": gone from the actor's own side only; everything in it counts as read. */
    async clear(headers: Headers, inputId: string): Promise<void> {
      const id = uuid(inputId),
        signed = await session(headers);
      await transaction(pool, async (client) => {
        const { actor, thread } = await context(client, signed, id);
        await client.query(
          "UPDATE message_thread_member SET read_sequence=$3,cleared_sequence=$3,updated_at=clock_timestamp() WHERE thread_id=$1 AND user_id=$2",
          [id, actor.id, thread.latest_sequence],
        );
        await retireReadMessageNotice(client, actor.id, id, thread.latest_sequence);
      });
    },
    /**
     * "Obriši za sve": the actor's own message loses its text, picture and sound for both. A copy stays
     * with an existing report of the conversation, so deleting does not remove what was reported.
     */
    async remove(headers: Headers, inputId: string, inputMessageId: string): Promise<void> {
      const id = uuid(inputId),
        messageId = uuid(inputMessageId),
        signed = await session(headers);
      await transaction(pool, async (client) => {
        const { actor } = await context(client, signed, id);
        const own = (
          await client.query<{ body: string }>(
            "SELECT body FROM message_message WHERE id=$1 AND thread_id=$2 AND sender_user_id=$3 AND kind<>'booking' FOR UPDATE",
            [messageId, id, actor.id],
          )
        ).rows[0];
        if (!own) fail(404, "MESSAGE_NOT_FOUND");
        if (own.body === deletedMessageBody) return;
        await client.query(
          `INSERT INTO message_deleted_copy(message_id,report_id,body,picture,voice)
           SELECT m.id,r.id,m.body,p.bytes,v.bytes FROM message_message m
           JOIN support_request r ON r.subject='conversation' AND lower(r.reference)=m.thread_id::text
           LEFT JOIN message_picture p ON p.message_id=m.id
           LEFT JOIN message_voice v ON v.message_id=m.id
           WHERE m.id=$1 ORDER BY r.created_at,r.id LIMIT 1`,
          [messageId],
        );
        await client.query("UPDATE message_message SET body=$2 WHERE id=$1", [
          messageId,
          deletedMessageBody,
        ]);
        await client.query("DELETE FROM push_delivery WHERE message_id=$1", [messageId]);
      });
    },
    /**
     * The "writing…" dots: records the actor's own signal (true or false; left out it only asks)
     * and says whether the other side is writing now. Nothing of it is stored in the database.
     */
    async typing(
      headers: Headers,
      inputId: string,
      writing?: boolean,
    ): Promise<{ peerTyping: boolean }> {
      const id = uuid(inputId),
        signed = await session(headers);
      const { view, peer } = await transaction(pool, async (client) => {
        const row = (
          await client.query<{ left_user_id: string; right_user_id: string }>(
            "SELECT left_user_id,right_user_id FROM message_thread WHERE id=$1",
            [id],
          )
        ).rows[0];
        return {
          view: await threadView(client, signed.userId, id),
          peer: row?.left_user_id === signed.userId ? row.right_user_id : row?.left_user_id,
        };
      });
      const open = !view.blocked && view.canSend;
      if (writing && open) markTyping(id, signed.userId);
      else if (writing === false) typingUntil.delete(`${id}:${signed.userId}`);
      return {
        peerTyping:
          open && peer !== undefined && (typingUntil.get(`${id}:${peer}`) ?? 0) > Date.now(),
      };
    },
    async block(
      headers: Headers,
      inputId: string,
      input: unknown,
      key: string,
    ): Promise<ChatReceipt> {
      const id = uuid(inputId),
        value = blockInput(input),
        requestId = uuid(key),
        intent = fingerprint({ operation: "block", id, ...value }),
        signed = await session(headers);
      return transaction(pool, async (client) => {
        const { actor, thread, peer } = await context(client, signed, id),
          prior = await receipt(client, actor.id, requestId, intent);
        if (prior) return prior;
        await rate(client, actor.id, "block");
        if (thread.kind === "person" && peer)
          await writePeopleBlock(client, actor.id, peer.id, value.blocked);
        else
          await client.query(
            "UPDATE message_thread_member SET blocked=$3,updated_at=clock_timestamp() WHERE thread_id=$1 AND user_id=$2",
            [id, actor.id, value.blocked],
          );
        return record(client, actor.id, requestId, "block", intent, {
          threadId: id,
          messageId: null,
          sequence: null,
        });
      });
    },
  };
}
export type MessagingService = ReturnType<typeof createMessagingService>;
// shortcut: held in this one server process; several processes would need a shared store.
const typingUntil = new Map<string, number>();
/** A signal lasts a few seconds; the writer's screen renews it while the person types. */
export const typingSeconds = 6;
/**
 * The personal conversation between an employer and a person who applied to his job ad
 * (src/server/jobs/service.ts, "Piši" on a candidate): found, or opened past her choice of who
 * may write, because applying is her consent for this one employer. He is put among the people
 * she allows, so his messages go through. A block in either direction still stops it: null.
 * Call it only inside the caller's transaction, with both accounts already checked.
 */
export async function openConsentedPersonThread(
  client: Pick<PoolClient, "query">,
  actorId: string,
  targetId: string,
): Promise<string | null> {
  if (actorId === targetId || (await contactBlocked(client, actorId, targetId))) return null;
  const [left, right] = [actorId, targetId].sort();
  let id = (
    await client.query<{ id: string }>(
      "SELECT id FROM message_thread WHERE kind='person' AND left_user_id=$1 AND right_user_id=$2 FOR UPDATE",
      [left, right],
    )
  ).rows[0]?.id;
  if (!id) {
    id = randomUUID();
    await client.query(
      "INSERT INTO message_thread(id,kind,left_user_id,right_user_id,business_id,created_by_user_id) VALUES($1,'person',$2,$3,NULL,$4)",
      [id, left, right, actorId],
    );
    await client.query(
      "INSERT INTO message_thread_member(thread_id,user_id) VALUES($1,$2),($1,$3)",
      [id, left, right],
    );
  }
  await client.query(
    `INSERT INTO message_permission(owner_id,sender_id,status)
     SELECT $1::text,$2::text,'allowed' WHERE EXISTS (SELECT 1 FROM auth_account_preferences
       WHERE user_id=$1 AND message_policy IN ('allowed','nobody'))
     ON CONFLICT (owner_id,sender_id) DO UPDATE SET status='allowed',updated_at=clock_timestamp()
     WHERE message_permission.status<>'allowed'`,
    [targetId, actorId],
  );
  return id;
}

/**
 * The card "Termin potvrđen" in the member's conversation with the business, written in the
 * owner's name once an appointment is confirmed (approved, accepted, or confirmed at once). The
 * conversation is made if there was none. Nothing is written when either side blocks the other,
 * the business is not public, or the card is already there. The message id, or null.
 */
export async function writeBookingMessage(pool: Pool, entryId: string): Promise<string | null> {
  return transaction(pool, async (client) => {
    // Both people before the business, as `context` locks them: the other way round this and a
    // message sent at the same moment wait for each other, and the card is lost.
    const people = await client.query<{ id: string }>(
      `SELECT id FROM auth_user WHERE id IN (
         SELECT unnest(ARRAY[e.customer_user_id,b.owner_user_id])
         FROM booking_entry e JOIN directory_business b ON b.id=e.business_id WHERE e.id=$1)
       ORDER BY id FOR UPDATE`,
      [uuid(entryId)],
    );
    const entry = (
      await client.query<{ customer: string; owner: string; business: string }>(
        `SELECT e.customer_user_id AS customer,b.owner_user_id AS owner,b.id AS business
         FROM booking_entry e JOIN directory_business b ON b.id=e.business_id
         JOIN auth_user c ON c.id=e.customer_user_id JOIN auth_user o ON o.id=b.owner_user_id
         WHERE e.id=$1 AND e.kind='customer' AND e.status='confirmed'
           AND b.status='published' AND b.deleted_at IS NULL AND e.customer_user_id<>b.owner_user_id
           AND c.approval='approved' AND o.approval='approved'
           AND NOT EXISTS (SELECT 1 FROM message_message m WHERE m.booking_entry_id=e.id)
         FOR UPDATE OF b`,
        [uuid(entryId)],
      )
    ).rows[0];
    if (!entry || !people.rows.some((person) => person.id === entry.owner)) return null;
    if (await contactBlocked(client, entry.customer, entry.owner)) return null;
    let id = (
      await client.query<{ id: string }>(
        "SELECT id FROM message_thread WHERE kind='business' AND business_id=$1 AND left_user_id=$2 AND right_user_id=$3 FOR UPDATE",
        [entry.business, entry.customer, entry.owner],
      )
    ).rows[0]?.id;
    if (id) {
      const blocked = await client.query(
        "SELECT 1 FROM message_thread_member WHERE thread_id=$1 AND blocked",
        [id],
      );
      if (blocked.rowCount) return null;
    } else {
      id = randomUUID();
      await client.query(
        "INSERT INTO message_thread(id,kind,left_user_id,right_user_id,business_id,created_by_user_id) VALUES($1,'business',$2,$3,$4,$2)",
        [id, entry.customer, entry.owner, entry.business],
      );
      await client.query(
        "INSERT INTO message_thread_member(thread_id,user_id) VALUES($1,$2),($1,$3)",
        [id, entry.customer, entry.owner],
      );
    }
    const next = (
      await client.query<{ latest_sequence: number }>(
        "UPDATE message_thread SET latest_sequence=latest_sequence+1,updated_at=clock_timestamp() WHERE id=$1 AND latest_sequence<2147483646 RETURNING latest_sequence",
        [id],
      )
    ).rows[0];
    if (!next) return null;
    const messageId = randomUUID();
    await client.query(
      "INSERT INTO message_message(id,thread_id,sender_user_id,sequence,body,kind,booking_entry_id) VALUES($1,$2,$3,$4,$5,'booking',$6)",
      [messageId, id, entry.owner, next.latest_sequence, bookingMessageBody, entryId],
    );
    return messageId;
  });
}

function markTyping(threadId: string, userId: string) {
  const now = Date.now();
  if (typingUntil.size > 5000)
    for (const [key, until] of typingUntil) if (until <= now) typingUntil.delete(key);
  typingUntil.set(`${threadId}:${userId}`, now + typingSeconds * 1000);
}

let service: MessagingService | undefined;
export function getMessagingService(): MessagingService | null {
  if (service) return service;
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!auth || !pool) return null;
  service = createMessagingService({ auth, pool });
  return service;
}
