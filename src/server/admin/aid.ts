import type { PoolClient } from "pg";
import { type AdminAid, type Aid, aidLimits } from "../../lib/association-aid";
import { dateKey } from "../../lib/booking-time";
import {
  membershipStanding,
  type StandingRow,
  standingColumns,
  standingJoins,
} from "../billing/admin";
import { billingMode } from "../billing/config";
import { liveSubscriptionStatuses } from "../billing/free-term";
import { refuse } from "./http";
import { calendarDay, fields, givenId } from "./notes";

/** The books of "Pomoć udruženja" (0143): what was given, what came back. No money moves here. */
type Query = Pick<PoolClient, "query">;
type Given = { params: Record<string, string>; actorId: string; body: unknown };
const today = () => dateKey(new Date(), "Europe/Sarajevo");

const aidColumns = `
  a.id, a.amount_minor AS "amountMinor", a.given_on::text AS "givenOn", a.instalments,
  a.first_due::text AS "firstDue",
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'amountMinor',p.amount_minor,
                     'paidOn',p.paid_on::text) ORDER BY p.paid_on, p.created_at)
              FROM association_aid_payment p WHERE p.aid_id=a.id AND p.voided_at IS NULL),
           '[]'::jsonb) AS payments`;

/** What one member received, the newest first; voided entries are nobody's. */
export async function readMemberAids(client: Query, userId: string): Promise<Aid[]> {
  const { rows } = await client.query<Aid>(
    `SELECT ${aidColumns} FROM association_aid a
      WHERE a.user_id=$1 AND a.voided_at IS NULL ORDER BY a.given_on DESC, a.created_at DESC`,
    [userId],
  );
  return rows;
}

/** Whether a member has any, for the way to it. */
export const hasAid = async (client: Query, userId: string): Promise<boolean> =>
  Boolean(
    (
      await client.query(
        "SELECT 1 FROM association_aid WHERE user_id=$1 AND voided_at IS NULL LIMIT 1",
        [userId],
      )
    ).rowCount,
  );

/** Everybody's, beside how each membership stands. */
// shortcut: the whole list at once, page it when the association keeps more than a few hundred.
export async function readAdminAids(client: Query): Promise<{ today: string; rows: AdminAid[] }> {
  const { rows } = await client.query<
    Omit<AdminAid, "billing" | "userId"> & StandingRow & { owner: string; erased: boolean }
  >(
    `SELECT ${aidColumns}, a.note, a.user_id AS owner, u.erased_at IS NOT NULL AS erased,
            CASE WHEN u.erased_at IS NULL THEN u.name ELSE a.member_name END AS name,
            ${standingColumns}
       FROM association_aid a JOIN auth_user u ON u.id=a.user_id ${standingJoins}
      WHERE a.voided_at IS NULL ORDER BY a.created_at DESC, a.id`,
    [billingMode(), liveSubscriptionStatuses],
  );
  const now = new Date();
  return {
    today: today(),
    rows: rows.map((row) => ({
      id: row.id,
      amountMinor: row.amountMinor,
      givenOn: row.givenOn,
      instalments: row.instalments,
      firstDue: row.firstDue,
      payments: row.payments,
      note: row.note,
      name: row.name,
      userId: row.erased ? null : row.owner,
      billing: membershipStanding(row, now),
    })),
  };
}

const whole = (value: unknown, least: number, most: number) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most
    ? value
    : refuse(400, "INVALID_INPUT");

/** `id` comes from the screen, so a request repeated after a lost answer writes one entry. */
export async function addAid(client: PoolClient, { actorId, body }: Given) {
  const input = fields(body, [
    "id",
    "member",
    "amountMinor",
    "givenOn",
    "instalments",
    "firstDue",
    "note",
  ]);
  const id = givenId(input.id);
  const amount = whole(input.amountMinor, 100, aidLimits.amountMinor);
  const instalments = whole(input.instalments, 1, aidLimits.instalments);
  const givenOn = calendarDay(input.givenOn);
  const firstDue = calendarDay(input.firstDue);
  const note = typeof input.note === "string" ? input.note.trim() : null;
  if (note === null || note.length > aidLimits.note || note.includes("\0"))
    refuse(400, "INVALID_INPUT");
  if (givenOn > today() || firstDue < givenOn) refuse(400, "INVALID_DAY");
  // The lock waits out an erasure of the account.
  const member = (
    await client.query<{ name: string }>(
      "SELECT name FROM auth_user WHERE id=$1 AND erased_at IS NULL FOR SHARE",
      [typeof input.member === "string" ? input.member : ""],
    )
  ).rows[0];
  if (!member) refuse(404, "NOT_FOUND");
  await client.query(
    `INSERT INTO association_aid
       (id, user_id, member_name, amount_minor, given_on, instalments, first_due, note, recorded_by)
     VALUES ($1,$2,left($3,200),$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
    [id, input.member, member.name, amount, givenOn, instalments, firstDue, note, actorId],
  );
  return { id };
}

/** One payment that reached the association; never more than is still to come back. */
export async function addAidPayment(client: PoolClient, { params, actorId, body }: Given) {
  const input = fields(body, ["id", "amountMinor", "paidOn"]);
  const id = givenId(input.id);
  const amount = whole(input.amountMinor, 1, aidLimits.amountMinor);
  const paidOn = calendarDay(input.paidOn);
  const aid = (
    await client.query<{ amount: number; givenOn: string }>(
      `SELECT amount_minor AS amount, given_on::text AS "givenOn" FROM association_aid
        WHERE id=$1 AND voided_at IS NULL FOR UPDATE`,
      [givenId(params.id)],
    )
  ).rows[0];
  if (!aid) refuse(404, "NOT_FOUND");
  if (paidOn > today() || paidOn < aid.givenOn) refuse(400, "INVALID_DAY");
  const known = await client.query("SELECT 1 FROM association_aid_payment WHERE id=$1", [id]);
  if (known.rowCount) return { id };
  const { rows } = await client.query<{ paid: number }>(
    `SELECT COALESCE(sum(amount_minor),0)::int AS paid FROM association_aid_payment
      WHERE aid_id=$1 AND voided_at IS NULL`,
    [params.id],
  );
  if (amount > aid.amount - (rows[0]?.paid ?? 0)) refuse(409, "MORE_THAN_LEFT");
  await client.query(
    `INSERT INTO association_aid_payment (id, aid_id, amount_minor, paid_on, recorded_by)
     VALUES ($1,$2,$3,$4,$5)`,
    [id, params.id, amount, paidOn, actorId],
  );
  return { id };
}

/** An entry written by mistake: `{ payment: id }` one payment, `{ payment: null }` the help itself. */
export async function voidAid(client: PoolClient, { params, actorId, body }: Given) {
  const { payment } = fields(body, ["payment"]);
  const id = givenId(params.id);
  const { rowCount } =
    payment === null
      ? await client.query(
          `UPDATE association_aid SET voided_at=now(), voided_by=$2
            WHERE id=$1 AND voided_at IS NULL`,
          [id, actorId],
        )
      : await client.query(
          `UPDATE association_aid_payment SET voided_at=now(), voided_by=$3
            WHERE id=$2 AND aid_id=$1 AND voided_at IS NULL`,
          [id, givenId(payment), actorId],
        );
  if (!rowCount) refuse(404, "NOT_FOUND");
  return { id };
}
