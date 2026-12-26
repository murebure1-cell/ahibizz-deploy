import type { PoolClient } from "pg";
import { counted } from "../../lib/admin-overview";
import { accountDate } from "../../lib/display-date";
import {
  type Contact,
  isEmail,
  isLetterId,
  isUuid,
  type MailDraft,
  type MailTemplate,
  mailLimits,
  openFields,
} from "../../lib/mailbox";
import { memberCardTier } from "../../lib/member-card";
import { packageName } from "../../lib/packages";
import { refuse } from "../admin/http";

type Query = Pick<PoolClient, "query">;
type Given = { actorId: string; body: unknown };

function fields<Name extends string>(
  value: unknown,
  names: readonly Name[],
): Record<Name, unknown> {
  const row = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  if (Object.keys(row).length !== names.length || names.some((name) => !Object.hasOwn(row, name)))
    refuse(400, "INVALID_INPUT");
  return row as Record<Name, unknown>;
}
function words(value: unknown, limit: number, line: boolean): string {
  if (typeof value !== "string" || value.includes("\0")) refuse(400, "INVALID_INPUT");
  const text = value.replace(/\r\n?/g, "\n").trim();
  if ([...text].length > limit) refuse(400, "TOO_LONG");
  return line ? text.replace(/\s+/g, " ") : text;
}
const id = (value: unknown) => (isUuid(value) ? value : refuse(400, "INVALID_INPUT"));

const draftColumns = `id, recipient AS "to", subject, body, answers, updated_at AS "updatedAt"`;
// A server that stopped while sending leaves the mark behind; after a while the draft is back.
const free =
  "(admin_mail_draft.sending_at IS NULL OR admin_mail_draft.sending_at < now() - interval '10 minutes')";

export async function readDrafts(client: Query): Promise<MailDraft[]> {
  const { rows } = await client.query<Omit<MailDraft, "updatedAt"> & { updatedAt: Date }>(
    `SELECT ${draftColumns} FROM admin_mail_draft WHERE ${free} ORDER BY updated_at DESC LIMIT 100`,
  );
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
}

/** The whole draft each time; the id comes from the screen, so a repeated save is one draft. */
export async function saveDraft(client: Query, { actorId, body }: Given) {
  const input = fields(body, ["id", "to", "subject", "body", "answers"]);
  const to = words(input.to, 254, true);
  if (input.answers !== null && !(isLetterId(input.answers) && input.answers.startsWith("i")))
    refuse(400, "INVALID_INPUT");
  const { rowCount } = await client.query(
    `INSERT INTO admin_mail_draft (id, author_id, recipient, subject, body, answers)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (id) DO UPDATE SET recipient=$3, subject=$4, body=$5, answers=$6, updated_at=now(), sending_at=NULL
      WHERE ${free}`,
    [
      id(input.id),
      actorId,
      to,
      words(input.subject, mailLimits.subject, true),
      words(input.body, mailLimits.body, false),
      input.answers,
    ],
  );
  if (!rowCount) refuse(409, "SENDING");
  return { id: input.id };
}
export async function deleteDraft(client: Query, { body }: Given) {
  const input = fields(body, ["id"]);
  await client.query(`DELETE FROM admin_mail_draft WHERE id=$1 AND ${free}`, [id(input.id)]);
  return { id: input.id };
}

/** Takes the draft for sending: whoever comes second, or with one already sent, is refused. */
export async function takeDraft(client: Query, draftId: string): Promise<MailDraft> {
  const { rows } = await client.query<MailDraft>(
    `UPDATE admin_mail_draft SET sending_at=now() WHERE id=$1 AND ${free} RETURNING ${draftColumns}`,
    [draftId],
  );
  const draft = rows[0] ?? refuse(409, "ALREADY_SENT");
  if (!isEmail(draft.to)) refuse(400, "INVALID_RECIPIENT");
  if (!draft.subject || !draft.body) refuse(400, "EMPTY_LETTER");
  if (openFields(draft).length) refuse(400, "EMPTY_FIELD");
  return draft;
}
export async function settleDraft(client: Query, draftId: string, sent: boolean) {
  await client.query(
    sent
      ? "DELETE FROM admin_mail_draft WHERE id=$1"
      : "UPDATE admin_mail_draft SET sending_at=NULL WHERE id=$1",
    [draftId],
  );
}

export async function readTemplates(client: Query): Promise<MailTemplate[]> {
  return (
    await client.query<MailTemplate>(
      "SELECT id, category, name, subject, body FROM admin_mail_template ORDER BY position, name, id",
    )
  ).rows;
}
/** `id: null` makes a new one, at the end of its group. */
export async function saveTemplate(client: Query, { actorId, body }: Given) {
  const input = fields(body, ["id", "category", "name", "subject", "body"]);
  const values = [
    words(input.category, mailLimits.name, true),
    words(input.name, mailLimits.name, true),
    words(input.subject, mailLimits.subject, true),
    words(input.body, mailLimits.body, false),
  ];
  if (values.some((value) => !value)) refuse(400, "EMPTY_TEMPLATE");
  const { rows } = await client.query<{ id: string }>(
    input.id === null
      ? `INSERT INTO admin_mail_template (category, name, subject, body, updated_by, position)
         VALUES ($1,$2,$3,$4,$5, (SELECT COALESCE(max(position),0)+1 FROM admin_mail_template))
         RETURNING id`
      : `UPDATE admin_mail_template SET category=$1, name=$2, subject=$3, body=$4, updated_by=$5,
                updated_at=now() WHERE id=$6 RETURNING id`,
    input.id === null ? [...values, actorId] : [...values, actorId, id(input.id)],
  );
  return rows[0] ?? refuse(404, "NOT_FOUND");
}
export async function deleteTemplate(client: Query, { body }: Given) {
  const input = fields(body, ["id"]);
  await client.query("DELETE FROM admin_mail_template WHERE id=$1", [id(input.id)]);
  return { id: input.id };
}

/**
 * Which of these addresses are accounts of ours. The address in a letter can be forged, so this
 * says whose address it is and proves nothing about who wrote.
 */
export async function readContacts(client: Query, emails: readonly string[]) {
  const { rows } = await client.query<{
    id: string;
    name: string;
    email: string;
    role: string;
    founder: boolean;
    joined: Date;
    confirmed: boolean;
    package: string | null;
    businesses: number;
  }>(
    `SELECT u.id, u.name, lower(u.email) AS email, u.role, u.founder, u."createdAt" AS joined,
            u."emailVerified" AS confirmed,
            (SELECT package FROM account_package p WHERE p.user_id=u.id) AS package,
            (SELECT count(*)::int FROM directory_business b WHERE b.owner_user_id=u.id
              AND b.deleted_at IS NULL AND b.status<>'archived') AS businesses
       FROM auth_user u WHERE lower(u.email)=ANY($1) AND u.erased_at IS NULL`,
    [[...new Set(emails.map((email) => email.toLowerCase()))]],
  );
  const contacts: Record<string, Contact> = {};
  for (const row of rows) {
    const tier = memberCardTier(row);
    contacts[row.email] = {
      id: row.id,
      name: row.name,
      about: row.confirmed
        ? [
            `Član od ${accountDate(row.joined)}`,
            tier && packageName(tier),
            row.businesses
              ? counted(row.businesses, ["djelatnost", "djelatnosti", "djelatnosti"])
              : "Bez djelatnosti",
          ]
            .filter(Boolean)
            .join(" · ")
        : "Email nije potvrđen",
    };
  }
  return contacts;
}
export async function readRecipient(client: Query, memberId: string) {
  const { rows } = await client.query<{ name: string; email: string }>(
    "SELECT name, email FROM auth_user WHERE id=$1 AND erased_at IS NULL",
    [memberId],
  );
  return rows[0] ?? refuse(404, "NOT_FOUND");
}
