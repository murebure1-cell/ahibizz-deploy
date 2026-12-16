import type { Pool, PoolClient } from "pg";
import {
  type MessagePolicy,
  type MessagePolicyAction,
  type MessagePolicyView,
  messagePolicies,
  messagePolicyActions,
  messagePolicyListLimit,
  shortPersonName,
} from "../lib/message-policy";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import {
  type AuthService,
  getAuthDatabasePool,
  getAuthService,
  readAuthConfiguration,
} from "./auth/service";
import { readFlatJson } from "./flat-json";
import { markDeclinedRequest } from "./messaging/request-cooldown";

type Query = Pick<PoolClient, "query">;
type PersonRow = { id: string; name: string; since?: Date | string };

// A person who could write at all: the same test messaging applies before it looks at her choice.
const reachable = `u.approval='approved' AND u."emailVerified"=true AND u.role IN ('member','owner')
  AND NOT people_contact_blocked($1,u.id)`;

function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}
function only(input: unknown, key: string): unknown {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).length !== 1 ||
    !Object.hasOwn(input, key)
  )
    fail(400, "INVALID_REQUEST");
  return (input as Record<string, unknown>)[key];
}
export function readPolicyChange(input: unknown): MessagePolicy {
  const policy = only(input, "policy");
  if (!(messagePolicies as readonly unknown[]).includes(policy)) fail(400, "INVALID_REQUEST");
  return policy as MessagePolicy;
}
export function readPolicyAction(input: unknown): MessagePolicyAction {
  const action = only(input, "action");
  if (!(messagePolicyActions as readonly unknown[]).includes(action)) fail(400, "INVALID_REQUEST");
  return action as MessagePolicyAction;
}

/**
 * Her choice, the people she allowed, the requests waiting for her and the friends she could
 * add. Requests from people who can no longer write at all are neither listed nor counted.
 */
export async function readMessagePolicyView(client: Query, user: string) {
  const head = (
    await client.query<{
      policy: MessagePolicy;
      allowedCount: number;
      requestCount: number;
      blockedCount: number;
    }>(
      `SELECT COALESCE((SELECT message_policy FROM auth_account_preferences WHERE user_id=$1),'everyone') AS policy,
        (SELECT count(*)::integer FROM message_permission WHERE owner_id=$1 AND status='allowed') AS "allowedCount",
        (SELECT count(*)::integer FROM message_permission p JOIN auth_user u ON u.id=p.sender_id
          WHERE p.owner_id=$1 AND p.status='requested' AND ${reachable}) AS "requestCount",
        (SELECT count(*)::integer FROM people_block WHERE actor_id=$1 AND blocked) AS "blockedCount"`,
      [user],
    )
  ).rows[0];
  if (!head) fail(503, "ACCOUNT_UNAVAILABLE");
  const people = (status: "allowed" | "requested") =>
    client.query<PersonRow>(
      `SELECT p.sender_id AS id,u.name,${status === "allowed" ? "p.updated_at" : "p.requested_at"} AS since
       FROM message_permission p JOIN auth_user u ON u.id=p.sender_id
       WHERE p.owner_id=$1 AND p.status='${status}'${status === "requested" ? ` AND ${reachable}` : ""}
       ORDER BY since DESC,p.sender_id LIMIT ${messagePolicyListLimit}`,
      [user],
    );
  const allowed = await people("allowed"),
    requests = await people("requested"),
    friends = await client.query<PersonRow>(
      `SELECT u.id,u.name FROM people_connection c
       JOIN auth_user u ON u.id=CASE WHEN c.left_user_id=$1 THEN c.right_user_id ELSE c.left_user_id END
       WHERE $1 IN (c.left_user_id,c.right_user_id) AND c.status='accepted' AND ${reachable}
         AND NOT EXISTS (SELECT 1 FROM message_permission p WHERE p.owner_id=$1 AND p.sender_id=u.id)
       ORDER BY u.name,u.id LIMIT ${messagePolicyListLimit}`,
      [user],
    );
  const dated = (row: PersonRow) => ({
    id: row.id,
    name: shortPersonName(row.name),
    since: new Date(row.since as Date | string).toISOString(),
  });
  const view: MessagePolicyView = {
    policy: head.policy,
    allowed: allowed.rows.map(dated),
    allowedCount: head.allowedCount,
    requests: requests.rows.map(dated),
    requestCount: head.requestCount,
    friends: friends.rows.map((row) => ({ id: row.id, name: shortPersonName(row.name) })),
    blockedCount: head.blockedCount,
  };
  return view;
}

export function createMessagePolicyService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  async function writer(headers: Headers) {
    const current = await access.session(headers);
    if (current.expectedAccountId === null) fail(401, "ACCOUNT_IDENTITY_CHANGED");
    return current;
  }
  return {
    async read(headers: Headers): Promise<MessagePolicyView> {
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, current, false, "read");
        return readMessagePolicyView(client, actor.id);
      });
    },
    /** Her own account row is locked as messaging locks it, so a send and a change cannot cross. */
    async change(headers: Headers, input: unknown): Promise<MessagePolicyView> {
      const policy = readPolicyChange(input),
        current = await writer(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await access.authority(client, current);
        // Leaving "Svi", everyone she wrote to first in an earlier conversation joins the list,
        // as writing first does from now on; the list stays the whole truth, so "Ukloni" holds.
        if (policy !== "everyone")
          await client.query(
            `INSERT INTO message_permission(owner_id,sender_id,status)
             SELECT $1::text,CASE WHEN t.left_user_id=$1 THEN t.right_user_id ELSE t.left_user_id END,'allowed'
             FROM message_thread t
             WHERE t.kind='person' AND $1 IN (t.left_user_id,t.right_user_id)
               AND (SELECT m.sender_user_id FROM message_message m WHERE m.thread_id=t.id
                    ORDER BY m.sequence LIMIT 1)=$1
               AND COALESCE((SELECT message_policy FROM auth_account_preferences WHERE user_id=$1),'everyone')='everyone'
             ON CONFLICT (owner_id,sender_id) DO UPDATE SET status='allowed',updated_at=clock_timestamp()
             WHERE message_permission.status<>'allowed'`,
            [actor.id],
          );
        await client.query(
          `INSERT INTO auth_account_preferences(user_id,appearance,message_policy) VALUES ($1,'dark',$2)
           ON CONFLICT (user_id) DO UPDATE SET message_policy=excluded.message_policy,updated_at=clock_timestamp()`,
          [actor.id, policy],
        );
        return readMessagePolicyView(client, actor.id);
      });
    },
    /**
     * Answers a request, removes a person, or adds one of her friends. Declining and removing
     * delete the row: the list is the whole truth. A declined person may ask again after a pause
     * of a week, kept as a marker apart from the rows.
     */
    async person(headers: Headers, target: string, input: unknown): Promise<MessagePolicyView> {
      const action = readPolicyAction(input),
        current = await writer(headers);
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(target) || current.userId === target)
        fail(400, "INVALID_REQUEST");
      return accountTransaction(pool, async (client) => {
        // Both account rows, in the order messaging, blocks and connections take them.
        await client.query(
          "SELECT id FROM auth_user WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE",
          [[current.userId, target]],
        );
        const actor = await access.authority(client, current);
        if (action === "decline" || action === "remove") {
          const deleted = await client.query(
            "DELETE FROM message_permission WHERE owner_id=$1 AND sender_id=$2 AND status=$3",
            [actor.id, target, action === "decline" ? "requested" : "allowed"],
          );
          if (action === "decline" && deleted.rowCount)
            await markDeclinedRequest(client, actor.id, target);
        } else if (action === "allow") {
          const answered = await client.query(
            `UPDATE message_permission SET status='allowed',updated_at=clock_timestamp()
             WHERE owner_id=$1 AND sender_id=$2 AND status='requested'`,
            [actor.id, target],
          );
          const present = answered.rowCount
            ? answered
            : await client.query(
                "SELECT 1 FROM message_permission WHERE owner_id=$1 AND sender_id=$2 AND status='allowed'",
                [actor.id, target],
              );
          // The request was withdrawn by an erasure or answered elsewhere; nobody is added unasked.
          if (!present.rowCount) fail(409, "MESSAGE_REQUEST_GONE");
        } else {
          const friend = await client.query(
            `SELECT 1 FROM people_connection c JOIN auth_user u ON u.id=$2
             WHERE c.status='accepted' AND ((c.left_user_id=$1 AND c.right_user_id=$2)
               OR (c.left_user_id=$2 AND c.right_user_id=$1)) AND ${reachable}`,
            [actor.id, target],
          );
          if (!friend.rowCount) fail(409, "FRIENDSHIP_REQUIRED");
          await client.query(
            `INSERT INTO message_permission(owner_id,sender_id,status) VALUES ($1,$2,'allowed')
             ON CONFLICT (owner_id,sender_id) DO UPDATE SET status='allowed',updated_at=clock_timestamp()
             WHERE message_permission.status<>'allowed'`,
            [actor.id, target],
          );
        }
        return readMessagePolicyView(client, actor.id);
      });
    },
  };
}
export type MessagePolicyService = ReturnType<typeof createMessagePolicyService>;

const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const base = "/api/account/message-policy";

export function createMessagePolicyHttpHandler({
  service,
  baseURL,
}: {
  service: MessagePolicyService;
  baseURL: string;
}) {
  const origin = new URL(baseURL).origin;
  return async (request: Request): Promise<Response> => {
    try {
      const url = new URL(request.url);
      const target = /^\/api\/account\/message-policy\/people\/([A-Za-z0-9_-]{1,128})$/.exec(
        url.pathname,
      )?.[1];
      if (!target && url.pathname !== base) return reply({ code: "NOT_FOUND" }, 404);
      if (url.search) return reply({ code: "INVALID_ACCOUNT_QUERY" }, 400);
      if (request.method === "GET") {
        if (target) return reply({ code: "NOT_FOUND" }, 404);
        return reply(await service.read(request.headers));
      }
      if (request.method !== (target ? "POST" : "PATCH")) return reply({ code: "NOT_FOUND" }, 404);
      if (request.headers.get("origin") !== origin) return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const payload = await readFlatJson(
        request,
        () => fail(400, "INVALID_REQUEST"),
        () => fail(413, "REQUEST_TOO_LARGE"),
      );
      return reply(
        target
          ? await service.person(request.headers, target, payload)
          : await service.change(request.headers, payload),
      );
    } catch (error) {
      if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
    }
  };
}

export async function handleMessagePolicyRequest(request: Request) {
  try {
    const configuration = readAuthConfiguration(),
      auth = getAuthService(),
      pool = getAuthDatabasePool();
    if (!configuration || !auth || !pool) return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
    return createMessagePolicyHttpHandler({
      service: createMessagePolicyService(auth, pool),
      baseURL: configuration.baseURL,
    })(request);
  } catch {
    return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
  }
}
