import { createHash } from "node:crypto";

type Queryable = {
  query(text: string, values?: unknown[]): Promise<{ rowCount?: number | null }>;
};

/** A declined person may ask the same person again only after this long. */
export const messageRequestCooldownSeconds = 7 * 24 * 60 * 60;

/**
 * Declining deletes the request row, so the pause is kept as a marker in auth_attempt_limit, keyed
 * by the pair. Hashed: two account ids could outgrow the key's 200 characters.
 */
export function messageRequestCooldownKey(ownerId: string, senderId: string): string {
  const pair = createHash("sha256").update(`${ownerId}\u0000${senderId}`).digest("hex");
  return `message-request-declined:${pair}`;
}

/** Starts (or restarts) the pause after she declines a request from this sender. */
export async function markDeclinedRequest(
  db: Queryable,
  ownerId: string,
  senderId: string,
): Promise<void> {
  await db.query(
    `INSERT INTO auth_attempt_limit(key,count,window_started_at) VALUES($1,1,clock_timestamp())
     ON CONFLICT (key) DO UPDATE SET count=1,window_started_at=clock_timestamp()`,
    [messageRequestCooldownKey(ownerId, senderId)],
  );
}

/** Whether this sender's last request to her was declined less than the pause ago. */
export async function requestCoolingDown(
  db: Queryable,
  ownerId: string,
  senderId: string,
): Promise<boolean> {
  const result = await db.query(
    `SELECT 1 FROM auth_attempt_limit
     WHERE key=$1 AND window_started_at > clock_timestamp() - make_interval(secs => $2)`,
    [messageRequestCooldownKey(ownerId, senderId), messageRequestCooldownSeconds],
  );
  return Boolean(result.rowCount);
}
