import type { PoolClient } from "pg";
import { memberNoteLimit } from "../../lib/admin-member-card";
import { dateKey } from "../../lib/booking-time";
import { refuse } from "./http";

/** Notes about a member (0134): written once, never changed; only a reminder is moved or done. */
type Given = { params: Record<string, string>; actorId: string; body: unknown };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A body with exactly these fields. */
export function fields(value: unknown, names: readonly string[]): Record<string, unknown> {
  const row = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  if (Object.keys(row).length !== names.length || names.some((name) => !Object.hasOwn(row, name)))
    refuse(400, "INVALID_INPUT");
  return row as Record<string, unknown>;
}
/** The id a screen gives to what it writes, so a repeated request writes it once. */
export const givenId = (value: unknown) =>
  typeof value === "string" && uuid.test(value) ? value : refuse(400, "INVALID_INPUT");
/** A day of the calendar, as "2026-12-25". */
export function calendarDay(value: unknown): string {
  const day = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
  const date = new Date(`${day}T12:00:00Z`);
  if (!day || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day)
    refuse(400, "INVALID_INPUT");
  return day;
}
/** Today or a later day within two years. */
function reminder(value: unknown): string {
  const day = calendarDay(value);
  const now = new Date();
  if (
    day < dateKey(now, "Europe/Sarajevo") ||
    Date.parse(`${day}T12:00:00Z`) - now.getTime() > 730 * 86_400_000
  )
    refuse(400, "INVALID_DAY");
  return day;
}

/** `id` comes from the screen, so a request repeated after a lost answer writes one note. */
export async function addNote(client: PoolClient, { params, actorId, body }: Given) {
  const input = fields(body, ["id", "body", "on"]);
  const id = givenId(input.id);
  const text = typeof input.body === "string" ? input.body.trim() : "";
  if (!text || text.length > memberNoteLimit || text.includes("\0")) refuse(400, "INVALID_INPUT");
  const on = input.on === null ? null : reminder(input.on);
  // The lock waits out an erasure of the account, which takes its notes away.
  const member = await client.query(
    "SELECT 1 FROM auth_user WHERE id=$1 AND erased_at IS NULL FOR SHARE",
    [params.id],
  );
  if (!member.rowCount) refuse(404, "NOT_FOUND");
  await client.query(
    `INSERT INTO admin_member_note (id, user_id, author_id, body, remind_on)
     VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
    [id, params.id, actorId, text, on],
  );
  return { id };
}

/** `{ id, on: day }` moves the reminder of a note, `{ id, on: null }` says that it is done. */
export async function changeReminder(client: PoolClient, { params, body }: Given) {
  const input = fields(body, ["id", "on"]);
  const on = input.on === null ? null : reminder(input.on);
  const { rowCount } = await client.query(
    `UPDATE admin_member_note
        SET remind_on=COALESCE($3::date, remind_on),
            done_at=CASE WHEN $3::date IS NULL THEN COALESCE(done_at, now()) END
      WHERE id=$1 AND user_id=$2 AND remind_on IS NOT NULL`,
    [givenId(input.id), params.id, on],
  );
  if (!rowCount) refuse(404, "NOT_FOUND");
  return { id: input.id };
}
